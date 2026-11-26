import crypto from "node:crypto";
import { EngineError } from "./errors.js";
import { StateStore } from "./engine.js";
import { DUMMY_HASH, hashApiKey, hashPassword, newApiKey, randomId, verifyPassword } from "./auth.js";
import { accountExistsMessage, confirmEmailMessage, resetPasswordMessage } from "./emails.js";

/**
 * Control plane. All tenant metadata lives in the reserved engine project "_sys", so it gets the same
 * WAL durability, snapshots, compaction and point-in-time recovery as customer data. Customer API keys
 * can never address "_sys" because a key always resolves to exactly one customer project.
 */
export const SYS = "_sys";
export const LEGACY_ORG = "org_legacy";
export const ROLES = ["owner", "admin", "developer", "viewer"];
export const SCOPES = ["read", "write"];

export const DEFAULT_LIMITS = {
  maxProjects: 5,
  maxKeysPerProject: 10,
  maxDocuments: 50_000,
  maxStorageBytes: 100 * 1024 * 1024,
  maxRequestsPerDay: 50_000,
  requestsPerMinute: 300,
  aiMessagesPerDay: 100
};
const LIMIT_KEYS = Object.keys(DEFAULT_LIMITS);

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const now = () => new Date().toISOString();
const sha = v => crypto.createHash("sha256").update(v).digest("hex");
const dayOf = (d = new Date()) => d.toISOString().slice(0, 10);

export function validateLimits(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new EngineError("limits must be an object", "INVALID");
  const out = {};
  for (const [k, v] of Object.entries(input)) {
    if (!LIMIT_KEYS.includes(k)) throw new EngineError(`Unknown limit ${k}`, "INVALID");
    if (!Number.isInteger(v) || v < 0 || v > Number.MAX_SAFE_INTEGER) throw new EngineError(`${k} must be a non-negative integer`, "INVALID");
    out[k] = v;
  }
  return out;
}

/** Perk for organizations whose owner has linked a Barkalmo Digital Platform account (admin overrides still win). */
export const DEFAULT_MEMBER_LIMITS = { maxProjects: 10, maxKeysPerProject: 20, maxDocuments: 250_000, maxStorageBytes: 500 * 1024 * 1024, maxRequestsPerDay: 100_000, requestsPerMinute: 600, aiMessagesPerDay: 300 };

export class ControlPlane {
  constructor(engine, { registrationMode = "approval", defaultLimits = {}, mailer = null, publicUrl = () => "http://localhost", requireEmailConfirmation = true, confirmTtlHours = 24, resetTtlMinutes = 60, auditRetentionDays = 365, usageRetentionDays = 400, aiChatRetentionDays = 30, member = {}, log = () => {} } = {}) {
    if (!["open", "approval", "closed"].includes(registrationMode)) throw new Error("REGISTRATION_MODE must be open, approval or closed");
    this.engine = engine;
    this.mailer = mailer;
    this.publicUrl = typeof publicUrl === "function" ? publicUrl : () => publicUrl;
    this.requireEmailConfirmation = requireEmailConfirmation;
    this.confirmTtlHours = confirmTtlHours;
    this.resetTtlMinutes = resetTtlMinutes;
    this.auditRetentionDays = auditRetentionDays;
    this.usageRetentionDays = usageRetentionDays;
    this.aiChatRetentionDays = aiChatRetentionDays;
    this.existsCooldown = new Map();
    this.apiErrors = new Map();     // projectId -> recent API errors (in memory, bounded; lost on restart by design)
    this.clientSeen = new Map();    // keyId -> { sdk, ua, at }
    this.member = { limits: { ...DEFAULT_MEMBER_LIMITS, ...validateLimits(member.limits ?? {}) }, courseBonusBytes: member.courseBonusBytes ?? 50 * 1024 * 1024, courseBonusMaxBytes: member.courseBonusMaxBytes ?? 250 * 1024 * 1024, platformUrl: member.platformUrl ?? "https://barkalmo.co.ke", coursesUrl: member.coursesUrl ?? member.platformUrl ?? "https://barkalmo.co.ke" };
    this.log = log;
    this.registrationMode = registrationMode;
    this.defaultLimits = { ...DEFAULT_LIMITS, ...validateLimits(defaultLimits) };
    this.counters = new Map();   // projectId -> {day, requests, reads, writes, queries, errors, rejected, dirty}
    this.rate = new Map();       // keyId -> {start, count}
    this.keyTouched = new Map(); // keyId -> last persisted lastUsedAt (ms)
    for (const [col, field, unique] of [
      ["users", "email", true], ["users", "googleSub", true], ["users", "githubId", true], ["users", "barkalmoId", true], ["users", "orgId", false], ["tokens", "userId", false], ["tokens", "expiresAt", false], ["mailq", "nextAt", false], ["sqlhistory", "scope", false], ["aichats", "scope", false], ["aichats", "updatedAt", false], ["aiusage", "day", false], ["sqlsaved", "scope", false], ["mailq", "userId", false], ["usage", "day", false], ["keys", "hash", true], ["keys", "projectId", false],
      ["keys", "orgId", false], ["projects", "orgId", false], ["usage", "projectId", false], ["audit", "ts", false]
    ]) engine.createIndex(SYS, col, field, { unique });
  }

  // ---- low-level helpers ----
  #get(col, id) { return this.engine.get(SYS, col, id); }
  #put(col, id, doc) { return this.engine.put(SYS, col, id, doc); }
  #byField(col, field, value, limit = 500) { return this.engine.find(SYS, col, { where: { [field]: value }, limit }); }
  #op(col, id, doc) { return { op: "put", project: SYS, collection: col, id, document: doc }; }

  static publicUser(u) {
    if (!u) return null;
    const { passwordHash, googleSub, githubId, barkalmoId, sessionVersion, ...rest } = u;
    return { ...rest, emailVerified: u.emailVerified !== false, hasPassword: !!passwordHash, google: !!googleSub, github: !!githubId, barkalmo: !!barkalmoId };
  }
  static publicKey(k) { const { hash, ...rest } = k; return rest; }

  audit(actor, action, target = null, detail = null, ip = null) {
    try {
      const ts = now();
      this.#put("audit", `${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`, { ts, actor, action, target, detail, ip });
    } catch { /* auditing must never break the request */ }
  }

  listAudit(limit = 100) {
    const ids = this.engine.indexScan(SYS, "audit", "ts", { gte: "" }, { reverse: true, limit: Math.min(limit, 500) }) ?? [];
    return ids.map(id => ({ _id: id, ...this.engine.get(SYS, "audit", id) }));
  }

  // ---- organizations & users ----
  async register({ email, password, orgName }, ip) {
    if (this.registrationMode === "closed") throw new EngineError("Registration is closed", "FORBIDDEN");
    const e = this.#validEmail(email);
    this.#validPassword(password);
    const name = this.#validOrgName(orgName);
    const existing = this.#byField("users", "email", e, 1)[0];
    if (existing) {
      if (!this.requireEmailConfirmation) throw new EngineError("Email is already registered", "CONFLICT");
      return this.#concealExisting(existing, password, ip);
    }
    const passwordHash = await hashPassword(password);
    const verified = !this.requireEmailConfirmation;
    const org = { id: randomId("org"), name, status: this.registrationMode === "open" ? "active" : "pending", limits: {}, createdAt: now() };
    const user = { id: randomId("usr"), email: e, passwordHash, orgId: org.id, role: "owner", status: "active", emailVerified: verified, emailVerifiedAt: verified ? now() : null, createdAt: now(), lastLoginAt: null };
    try { this.engine.transact([this.#op("orgs", org.id, org), this.#op("users", user.id, user)]); }
    catch (err) {
      if (err.code === "UNIQUE_VIOLATION") { if (this.requireEmailConfirmation) return this.#concealExisting(this.#byField("users", "email", e, 1)[0], password, ip); throw new EngineError("Email is already registered", "CONFLICT"); }
      throw err;
    }
    this.audit({ type: "user", id: user.id, email: e }, "account.register", org.id, { status: org.status, emailConfirmationRequired: !verified }, ip);
    const emailSent = verified ? null : await this.#sendConfirmation(user);
    return { user: ControlPlane.publicUser(user), org, emailConfirmationRequired: !verified, emailSent };
  }

  /**
   * When confirmation is required, signing up with an address that already has an account looks IDENTICAL to a normal sign-up
   * (same response, similar timing); the real owner receives an "you already have an account" email instead. Prevents email enumeration.
   */
  async #concealExisting(existing, password, ip) {
    await hashPassword(password);                                    // equalize timing with the new-account path
    const key = existing?.email, last = this.existsCooldown.get(key) ?? 0;
    if (existing && existing.status === "active" && Date.now() - last > 600_000) {
      this.existsCooldown.set(key, Date.now());
      if (this.existsCooldown.size > 5000) this.existsCooldown.delete(this.existsCooldown.keys().next().value);
      await this.#deliver({ ...existing, id: existing._id }, accountExistsMessage({ signInLink: `${this.publicUrl()}/portal`, resetLink: `${this.publicUrl()}/portal#/forgot` }));
    }
    this.audit({ type: "anonymous", email: key }, "account.register_existing_email", null, null, ip);
    return { user: null, org: null, emailConfirmationRequired: true, emailSent: true, concealed: true };
  }

  #validOrgName(orgName) {
    const name = String(orgName ?? "").trim();
    if (name.length < 2 || name.length > 80) throw new EngineError("Organization name must be 2-80 characters", "INVALID");
    return name;
  }

  async login(email, password, ip) {
    const e = String(email ?? "").trim().toLowerCase();
    const user = typeof password === "string" && password.length <= 256 ? this.#byField("users", "email", e, 1)[0] : null;
    const ok = await verifyPassword(typeof password === "string" ? password.slice(0, 256) : "", user?.passwordHash || DUMMY_HASH);
    if (!user || !user.passwordHash || !ok || user.status !== "active") {
      this.audit({ type: "anonymous", email: e }, "account.login_failed", null, null, ip);
      throw new EngineError("Invalid email or password", "UNAUTHENTICATED");
    }
    // Only after the password is proven do we reveal that the address is still unconfirmed (no account enumeration).
    if (user.emailVerified === false) throw new EngineError("Please confirm your email address before signing in. Check your inbox for the confirmation link, or request a new one.", "EMAIL_NOT_VERIFIED");
    const { _id, ...doc } = user;
    this.#put("users", _id, { ...doc, lastLoginAt: now() });
    return ControlPlane.publicUser(user);
  }

  // ---- email confirmation, password reset (single-use hashed tokens stored in the engine) ----
  #issueToken(purpose, user, ttlMs) {
    const recent = this.#byField("tokens", "userId", user.id ?? user._id, 100).filter(t => t.purpose === purpose && Date.now() - Date.parse(t.createdAt) < 3_600_000);
    if (recent.length >= 5) throw new EngineError("Too many emails requested for this account; try again later", "RATE_LIMITED");
    const raw = crypto.randomBytes(32).toString("base64url");
    this.#put("tokens", sha(raw), { purpose, userId: user.id ?? user._id, email: user.email, createdAt: now(), expiresAt: new Date(Date.now() + ttlMs).toISOString(), usedAt: null });
    return raw;
  }

  async #deliver(user, message) {
    try {
      if (!this.mailer) throw new Error("no mailer configured");
      await this.mailer.send({ to: user.email, ...message });
      return true;
    } catch (err) {
      this.log(`[mail] could not send to ${user.email}: ${err.message}`);
      this.audit({ type: "system" }, "email.send_failed", user.id ?? user._id, { error: String(err.message).slice(0, 200) });
      return false;
    }
  }

  /** Issue a token and email it. If delivery fails the token is deleted (it was never received) so retries do not eat the throttle. */
  async #sendWithToken(kind, user) {
    let raw;
    try { raw = this.#issueToken(kind, user, kind === "confirm" ? this.confirmTtlHours * 3_600_000 : this.resetTtlMinutes * 60_000); }
    catch (err) { if (err.code === "RATE_LIMITED") return { sent: false, throttled: true }; throw err; }
    const message = kind === "confirm"
      ? confirmEmailMessage({ link: `${this.publicUrl()}/portal#/confirm/${raw}`, ttlHours: this.confirmTtlHours })
      : resetPasswordMessage({ link: `${this.publicUrl()}/portal#/reset/${raw}`, ttlMinutes: this.resetTtlMinutes });
    const sent = await this.#deliver(user, message);
    if (!sent) { try { this.engine.delete(SYS, "tokens", sha(raw)); } catch { /* ignore */ } }
    return { sent };
  }

  async #sendConfirmation(user) {
    const r = await this.#sendWithToken("confirm", user);
    if (!r.sent && !r.throttled) this.#enqueueMail("confirm", user);
    return r.sent;
  }

  #enqueueMail(kind, user) {
    const userId = user.id ?? user._id;
    if (this.#byField("mailq", "userId", userId, 20).some(q => q.kind === kind)) return;
    this.#put("mailq", randomId("mq"), { kind, userId, attempts: 1, nextAt: new Date(Date.now() + 60_000).toISOString(), createdAt: now() });
  }

  /** Retry emails that could not be delivered (1, 5, 15, 60 min, then 4 h; gives up after 5 attempts or 24 h). Call about once a minute. */
  async processMailQueue() {
    const ids = this.engine.indexScan(SYS, "mailq", "nextAt", { lte: now() }, { limit: 20 }) ?? [];
    const out = { retried: 0, delivered: 0, gaveUp: 0, dropped: 0 };
    const backoffMin = [1, 5, 15, 60, 240];
    for (const id of ids) {
      const q = this.#get("mailq", id);
      if (!q) continue;
      const u = this.#get("users", q.userId);
      if (!u || u.status !== "active" || (q.kind === "confirm" && u.emailVerified !== false)) { this.engine.delete(SYS, "mailq", id); out.dropped++; continue; }
      out.retried++;
      const r = await this.#sendWithToken(q.kind, { ...u, id: q.userId });
      if (r.sent) { this.engine.delete(SYS, "mailq", id); out.delivered++; continue; }
      const attempts = q.attempts + 1;
      if (attempts > 5 || Date.now() - Date.parse(q.createdAt) > 86_400_000) {
        this.engine.delete(SYS, "mailq", id); out.gaveUp++;
        this.audit({ type: "system" }, "email.gave_up", q.userId, { kind: q.kind, attempts: q.attempts });
      } else this.#put("mailq", id, { ...q, attempts, nextAt: new Date(Date.now() + backoffMin[Math.min(attempts - 1, 4)] * 60_000).toISOString() });
    }
    return out;
  }

  /** Delete audit events and usage rows past their retention window (bounded work per call). */
  sweepRetention() {
    let removed = 0;
    const auditCut = new Date(Date.now() - this.auditRetentionDays * 86_400_000).toISOString();
    for (const id of this.engine.indexScan(SYS, "audit", "ts", { lt: auditCut }, { limit: 500 }) ?? []) { this.engine.delete(SYS, "audit", id); removed++; }
    const usageCut = new Date(Date.now() - this.usageRetentionDays * 86_400_000).toISOString().slice(0, 10);
    for (const id of this.engine.indexScan(SYS, "usage", "day", { lt: usageCut }, { limit: 500 }) ?? []) { this.engine.delete(SYS, "usage", id); removed++; }
    for (const id of this.engine.indexScan(SYS, "aiusage", "day", { lt: usageCut }, { limit: 500 }) ?? []) { this.engine.delete(SYS, "aiusage", id); removed++; }
    // AI conversations can contain project data: keep them only for a short window
    const chatCut = new Date(Date.now() - this.aiChatRetentionDays * 86_400_000).toISOString();
    for (const id of this.engine.indexScan(SYS, "aichats", "updatedAt", { lt: chatCut }, { limit: 500 }) ?? []) { this.engine.delete(SYS, "aichats", id); removed++; }
    return removed;
  }

  #useToken(raw, purpose) {
    if (typeof raw !== "string" || raw.length < 20 || raw.length > 200) throw new EngineError("This link is invalid or has expired", "INVALID");
    const id = sha(raw);
    const t = this.#get("tokens", id);
    if (!t || t.purpose !== purpose) throw new EngineError("This link is invalid or has expired", "INVALID");
    if (t.usedAt) { const err = new EngineError("This link has already been used", "INVALID"); err.alreadyUsed = true; err.userId = t.userId; throw err; }
    if (Date.parse(t.expiresAt) <= Date.now()) throw new EngineError("This link has expired. Request a new one.", "INVALID");
    return { id, t };
  }

  confirmEmail(raw, ip) {
    let used;
    try { used = this.#useToken(raw, "confirm"); }
    catch (err) {
      if (err.alreadyUsed) { const u = this.#get("users", err.userId); if (u && u.emailVerified !== false) return { confirmed: true, alreadyConfirmed: true }; }
      throw err;
    }
    const u = this.#get("users", used.t.userId);
    if (!u || u.status !== "active") throw new EngineError("This link is invalid or has expired", "INVALID");
    this.engine.transact([this.#op("users", used.t.userId, { ...u, emailVerified: true, emailVerifiedAt: now() }), this.#op("tokens", used.id, { ...used.t, usedAt: now() })]);
    this.audit({ type: "user", id: used.t.userId, email: u.email }, "account.email_confirmed", used.t.userId, null, ip);
    return { confirmed: true };
  }

  /** Always resolves; whether the address exists is never revealed. */
  async resendConfirmation(email, ip) {
    const e = String(email ?? "").trim().toLowerCase();
    const u = e.length <= 254 ? this.#byField("users", "email", e, 1)[0] : null;
    if (u && u.status === "active" && u.emailVerified === false) await this.#sendConfirmation({ ...u, id: u._id });
    this.audit({ type: "anonymous", email: e }, "account.confirmation_resent", null, null, ip);
    return { sent: true };
  }

  async forgotPassword(email, ip) {
    const e = String(email ?? "").trim().toLowerCase();
    const u = e.length <= 254 ? this.#byField("users", "email", e, 1)[0] : null;
    if (u && u.status === "active") {
      const r = await this.#sendWithToken("reset", { ...u, id: u._id });
      if (!r.sent && !r.throttled) this.#enqueueMail("reset", { ...u, id: u._id });
    }
    this.audit({ type: "anonymous", email: e }, "account.password_reset_requested", null, null, ip);
    return { sent: true };
  }

  async resetPassword(raw, newPassword, ip) {
    this.#validPassword(newPassword);
    const { id, t } = this.#useToken(raw, "reset");
    const u = this.#get("users", t.userId);
    if (!u || u.status !== "active") throw new EngineError("This link is invalid or has expired", "INVALID");
    const passwordHash = await hashPassword(newPassword);
    // Following a reset link proves control of the mailbox, so the address becomes confirmed; older sessions are invalidated.
    this.engine.transact([this.#op("users", t.userId, { ...u, passwordHash, emailVerified: true, emailVerifiedAt: u.emailVerifiedAt ?? now(), sessionVersion: (u.sessionVersion ?? 0) + 1 }), this.#op("tokens", id, { ...t, usedAt: now() })]);
    this.audit({ type: "user", id: t.userId, email: u.email }, "account.password_reset", t.userId, null, ip);
    return { success: true };
  }

  adminMarkEmailVerified(userId, actor) {
    const u = this.#get("users", userId);
    if (!u) throw new EngineError("User not found", "NOT_FOUND");
    this.#put("users", userId, { ...u, emailVerified: true, emailVerifiedAt: now() });
    this.audit(actor, "account.email_verified_by_admin", userId, { orgId: u.orgId });
  }

  /** Remove expired tokens (keeps the table small). */
  sweepTokens() {
    const ids = this.engine.indexScan(SYS, "tokens", "expiresAt", { lt: new Date(Date.now() - 86_400_000).toISOString() }, { limit: 200 }) ?? [];
    for (const id of ids) this.engine.delete(SYS, "tokens", id);
    return ids.length;
  }

  // ---- social sign-in (Google / GitHub) ----
  /**
   * profile = { id, email, name } where the provider has ALREADY asserted that the email is verified.
   * Returns { user, org, created, linked }. Failures carry err.oauthCode for the UI.
   */
  async socialLogin(provider, profile, { orgName, ip } = {}) {
    const field = { google: "googleSub", github: "githubId", barkalmo: "barkalmoId" }[provider] ?? null;
    if (!field) throw new EngineError("Unknown provider", "INVALID");
    const fail = (message, oauthCode, code = "FORBIDDEN") => Object.assign(new EngineError(message, code), { oauthCode });
    const email = String(profile.email ?? "").trim().toLowerCase();
    if (!EMAIL_RE.test(email) || email.length > 254) throw fail("The provider did not return a usable email address", "email");
    const check = u => {
      if (u.status !== "active") throw fail("This account is disabled", "suspended");
      const o = this.getOrg(u.orgId);
      if (!o || o.status === "suspended") throw fail("This organization is suspended", "suspended");
    };
    let user = this.#byField("users", field, String(profile.id), 1)[0];
    let created = false, linked = false;
    if (user) check(user);
    else {
      const existing = this.#byField("users", "email", email, 1)[0];
      if (existing) {
        check(existing);
        // The provider vouches for this address. If the existing password account was never confirmed, someone else may have
        // pre-registered it: drop that password so the real owner (just proven by the provider) is the only one with access.
        const neutralize = existing.emailVerified === false;
        user = { ...existing, [field]: String(profile.id), emailVerified: true, emailVerifiedAt: existing.emailVerifiedAt ?? now(), ...(neutralize ? { passwordHash: null, sessionVersion: (existing.sessionVersion ?? 0) + 1 } : {}) };
        linked = true;
        this.audit({ type: "user", id: existing._id, email }, "account.provider_linked", existing._id, { provider, passwordDiscarded: neutralize }, ip);
      } else {
        if (this.registrationMode === "closed") throw fail("Registration is closed", "closed");
        const name = orgName ? this.#validOrgName(orgName) : `${String(profile.name || email.split("@")[0]).slice(0, 60)}'s organization`;
        const org = { id: randomId("org"), name: name.length < 2 ? `${email.split("@")[0]}'s organization` : name, status: this.registrationMode === "open" ? "active" : "pending", limits: {}, createdAt: now() };
        if (provider === "barkalmo") org.member = { source: "barkalmo", linkedAt: now(), courses: profile.courses ?? 0, lastSeenAt: now() };
        user = { id: randomId("usr"), email, passwordHash: null, [field]: String(profile.id), name: profile.name ?? null, orgId: org.id, role: "owner", status: "active", emailVerified: true, emailVerifiedAt: now(), createdAt: now(), lastLoginAt: null };
        try { this.engine.transact([this.#op("orgs", org.id, org), this.#op("users", user.id, user)]); }
        catch (err) { if (err.code === "UNIQUE_VIOLATION") throw fail("Account conflict; please try again", "conflict", "CONFLICT"); throw err; }
        created = true;
        this.audit({ type: "user", id: user.id, email }, "account.register", org.id, { provider, status: org.status }, ip);
        return { user: ControlPlane.publicUser(user), org, created, linked };
      }
    }
    const { _id, ...doc } = user;
    const saved = { ...doc, lastLoginAt: now() };
    this.#put("users", _id ?? user.id, saved);
    const final = { ...saved, id: _id ?? user.id };
    if (provider === "barkalmo") this.#refreshMember(final, profile);
    this.audit({ type: "user", id: final.id, email }, "account.login_social", final.id, { provider }, ip);
    return { user: ControlPlane.publicUser(final), org: this.getOrg(final.orgId), created, linked };
  }

  #validEmail(email) {
    const e = String(email ?? "").trim().toLowerCase();
    if (e.length > 254 || !EMAIL_RE.test(e)) throw new EngineError("A valid email address is required", "INVALID");
    return e;
  }

  #validPassword(password) {
    if (typeof password !== "string" || password.length < 12 || password.length > 256) throw new EngineError("Password must be 12-256 characters", "INVALID");
  }

  getUser(id) { const u = this.#get("users", id); return u ? { _id: id, ...u } : null; }
  getOrg(id) { return this.#get("orgs", id) ?? null; }

  async changePassword(userId, current, next) {
    const u = this.#get("users", userId);
    if (u && !u.passwordHash) throw new EngineError("This account has no password yet. Use 'Forgot password' on the sign-in page to create one.", "INVALID");
    if (!u || !(await verifyPassword(String(current ?? ""), u.passwordHash))) throw new EngineError("Current password is incorrect", "UNAUTHENTICATED");
    this.#validPassword(next);
    this.#put("users", userId, { ...u, passwordHash: await hashPassword(next), sessionVersion: (u.sessionVersion ?? 0) + 1 });
    this.audit({ type: "user", id: userId }, "account.password_changed", userId);
  }

  /** Admin-initiated reset (no email infrastructure in v0.3). The user should change it after signing in. */
  async adminSetPassword(userId, newPassword, actor) {
    const u = this.#get("users", userId);
    if (!u || u.status !== "active") throw new EngineError("User not found", "NOT_FOUND");
    this.#validPassword(newPassword);
    this.#put("users", userId, { ...u, passwordHash: await hashPassword(newPassword), sessionVersion: (u.sessionVersion ?? 0) + 1 });
    this.audit(actor, "account.password_reset_by_admin", userId, { orgId: u.orgId });
  }

  listMembers(orgId) { return this.#byField("users", "orgId", orgId).map(u => ControlPlane.publicUser({ ...u, id: u._id })); }

  async createMember(org, { email, password, role }, actor) {
    if (!ROLES.includes(role) || role === "owner") throw new EngineError("role must be admin, developer or viewer", "INVALID");
    const e = this.#validEmail(email);
    this.#validPassword(password);
    if (this.#byField("users", "email", e, 1).length) throw new EngineError("Email is already registered", "CONFLICT");
    const verified = !this.requireEmailConfirmation;
    const user = { id: randomId("usr"), email: e, passwordHash: await hashPassword(password), orgId: org.id, role, status: "active", emailVerified: verified, emailVerifiedAt: verified ? now() : null, createdAt: now(), lastLoginAt: null };
    try { this.#put("users", user.id, user); }
    catch (err) { if (err.code === "UNIQUE_VIOLATION") throw new EngineError("Email is already registered", "CONFLICT"); throw err; }
    this.audit(actor, "member.create", user.id, { role, orgId: org.id });
    const emailSent = verified ? null : await this.#sendConfirmation(user);
    return { ...ControlPlane.publicUser(user), emailSent };
  }

  removeMember(org, userId, actor) {
    const u = this.#get("users", userId);
    if (!u || u.orgId !== org.id) throw new EngineError("Member not found", "NOT_FOUND");
    if (u.role === "owner") throw new EngineError("The owner cannot be removed", "FORBIDDEN");
    this.#put("users", userId, { ...u, status: "removed", email: `removed+${userId}@invalid.local` });
    this.audit(actor, "member.remove", userId, { orgId: org.id });
  }

  countOrgs() { return this.engine.collectionSize(SYS, "orgs"); }
  countProjects() { return this.engine.collectionSize(SYS, "projects"); }
  orgStatusCounts() { const c = { total: 0, active: 0, pending: 0, suspended: 0 }; for (const [, o] of this.engine.iterate(SYS, "orgs")) { c.total++; c[o.status] = (c[o.status] ?? 0) + 1; } return c; }

  listOrgs({ limit = 200, offset = 0 } = {}) { return this.engine.find(SYS, "orgs", { limit, offset }).map(o => ({ ...o, id: o._id })); }

  setOrgStatus(orgId, status, actor) {
    if (!["active", "pending", "suspended"].includes(status)) throw new EngineError("status must be active, pending or suspended", "INVALID");
    const o = this.#get("orgs", orgId);
    if (!o) throw new EngineError("Organization not found", "NOT_FOUND");
    this.#put("orgs", orgId, { ...o, status });
    this.audit(actor, "org.status", orgId, { from: o.status, to: status });
    return { ...o, status };
  }

  setOrgFlag(orgId, flag, value, actor) {
    if (!["aiEnabled"].includes(flag)) throw new EngineError("Unknown flag", "INVALID");
    const o = this.#get("orgs", orgId);
    if (!o) throw new EngineError("Organization not found", "NOT_FOUND");
    this.#put("orgs", orgId, { ...o, [flag]: value });
    this.audit(actor, `org.${flag}`, orgId, { value });
  }

  setOrgLimits(orgId, limits, actor) {
    const o = this.#get("orgs", orgId);
    if (!o) throw new EngineError("Organization not found", "NOT_FOUND");
    const merged = { ...o.limits, ...validateLimits(limits) };
    this.#put("orgs", orgId, { ...o, limits: merged });
    this.audit(actor, "org.limits", orgId, limits);
    return merged;
  }

  /** Member perk: never lower than the defaults; +bonus storage per enrolled course (capped). Admin-set org/project limits override it. */
  memberPerk(org) {
    if (!org?.member) return {};
    const perk = {};
    for (const [k, v] of Object.entries(this.member.limits)) perk[k] = Math.max(v, this.defaultLimits[k] ?? 0);
    perk.maxStorageBytes += Math.min((org.member.courses ?? 0) * this.member.courseBonusBytes, this.member.courseBonusMaxBytes);
    return perk;
  }

  memberInfo(org) {
    return { isMember: !!org?.member, courses: org?.member?.courses ?? 0, linkedAt: org?.member?.linkedAt ?? null, perk: org?.member ? this.memberPerk(org) : null, platformUrl: this.member.platformUrl, coursesUrl: this.member.coursesUrl,
      offer: { maxStorageBytes: this.memberPerk({ member: { courses: 0 } }).maxStorageBytes, maxDocuments: this.memberPerk({ member: { courses: 0 } }).maxDocuments, courseBonusBytes: this.member.courseBonusBytes, courseBonusMaxBytes: this.member.courseBonusMaxBytes } };
  }

  effectiveLimits(org, project) { return { ...this.defaultLimits, ...this.memberPerk(org), ...(org?.limits ?? {}), ...(project?.limits ?? {}) }; }

  // ---- projects ----
  createProject(org, name, actor) {
    if (org.status !== "active") throw new EngineError(`Organization is ${org.status}; it must be active to create projects`, "FORBIDDEN");
    const n = String(name ?? "").trim();
    if (n.length < 2 || n.length > 80) throw new EngineError("Project name must be 2-80 characters", "INVALID");
    const limits = this.effectiveLimits(org);
    if (this.#byField("projects", "orgId", org.id, 1000).length >= limits.maxProjects) throw new EngineError(`Project limit reached (${limits.maxProjects})`, "QUOTA_EXCEEDED");
    const project = { id: randomId("prj"), orgId: org.id, name: n, status: "active", limits: {}, createdAt: now() };
    this.#put("projects", project.id, project);
    this.audit(actor, "project.create", project.id, { name: n, orgId: org.id });
    return project;
  }

  getProject(id) { return this.#get("projects", id) ?? null; }
  listProjects(orgId, { limit = 500, offset = 0 } = {}) { return (orgId ? this.#byField("projects", "orgId", orgId, 1000) : this.engine.find(SYS, "projects", { limit, offset })).map(p => ({ ...p, id: p._id })); }

  setProjectStatus(projectId, status, actor) {
    if (!["active", "disabled"].includes(status)) throw new EngineError("status must be active or disabled", "INVALID");
    const p = this.#get("projects", projectId);
    if (!p) throw new EngineError("Project not found", "NOT_FOUND");
    this.#put("projects", projectId, { ...p, status });
    this.audit(actor, "project.status", projectId, { to: status });
    return { ...p, status };
  }

  // ---- API keys ----
  #activeKey(k, at = Date.now()) {
    if (k.revokedAt && Date.parse(k.revokedAt) <= at) return false;
    if (k.expiresAt && Date.parse(k.expiresAt) <= at) return false;
    return true;
  }

  createKey(project, { name, scopes = ["read", "write"], expiresInDays } = {}, actor) {
    const org = this.getOrg(project.orgId);
    if (!org || org.status !== "active") throw new EngineError("Organization is not active", "FORBIDDEN");
    if (!Array.isArray(scopes) || !scopes.length || !scopes.every(s => SCOPES.includes(s))) throw new EngineError("scopes must be a non-empty array of read/write", "INVALID");
    const label = String(name ?? "").trim() || "API key";
    if (label.length > 80) throw new EngineError("Key name must be at most 80 characters", "INVALID");
    if (expiresInDays !== undefined && (!Number.isInteger(expiresInDays) || expiresInDays < 1 || expiresInDays > 3650)) throw new EngineError("expiresInDays must be 1-3650", "INVALID");
    const limits = this.effectiveLimits(org, project);
    const live = this.#byField("keys", "projectId", project.id, 1000).filter(k => this.#activeKey(k));
    if (live.length >= limits.maxKeysPerProject) throw new EngineError(`Active key limit reached (${limits.maxKeysPerProject}); revoke an old key first`, "QUOTA_EXCEEDED");
    const raw = newApiKey();
    const key = {
      id: randomId("key"), projectId: project.id, orgId: project.orgId, name: label, prefix: raw.slice(0, 13), hash: hashApiKey(raw),
      scopes: [...new Set(scopes)], createdAt: now(), createdBy: actor?.id ?? null,
      expiresAt: expiresInDays ? new Date(Date.now() + expiresInDays * 86_400_000).toISOString() : null,
      revokedAt: null, revokedBy: null, lastUsedAt: null
    };
    this.#put("keys", key.id, key);
    this.audit(actor, "key.create", key.id, { projectId: project.id, scopes: key.scopes, name: label });
    return { key: ControlPlane.publicKey(key), apiKey: raw };
  }

  listKeys(projectId) {
    return this.#byField("keys", "projectId", projectId, 1000).map(k => ControlPlane.publicKey({ ...k, id: k._id, active: this.#activeKey(k) }));
  }

  getKey(id) { const k = this.#get("keys", id); return k ? { ...k, id } : null; }

  /** Revoke now, or after graceMinutes (useful for zero-downtime rotation). Idempotent. */
  revokeKey(keyId, actor, { graceMinutes = 0 } = {}) {
    if (!Number.isInteger(graceMinutes) || graceMinutes < 0 || graceMinutes > 7 * 24 * 60) throw new EngineError("graceMinutes must be 0-10080", "INVALID");
    const k = this.#get("keys", keyId);
    if (!k) throw new EngineError("Key not found", "NOT_FOUND");
    const when = new Date(Date.now() + graceMinutes * 60_000).toISOString();
    if (k.revokedAt && Date.parse(k.revokedAt) <= Date.parse(when)) return { id: keyId, revokedAt: k.revokedAt, alreadyRevoked: true };
    this.#put("keys", keyId, { ...k, revokedAt: when, revokedBy: actor?.id ?? null });
    this.audit(actor, "key.revoke", keyId, { projectId: k.projectId, effectiveAt: when });
    return { id: keyId, revokedAt: when };
  }

  rotateKey(keyId, actor, { graceMinutes = 0 } = {}) {
    const old = this.#get("keys", keyId);
    if (!old) throw new EngineError("Key not found", "NOT_FOUND");
    const project = this.getProject(old.projectId);
    if (!project) throw new EngineError("Project not found", "NOT_FOUND");
    const created = this.createKey(project, { name: old.name, scopes: old.scopes }, actor);
    const revoked = this.revokeKey(keyId, actor, { graceMinutes });
    return { ...created, revoked };
  }

  /** Resolve an x-api-key header to {key, project, org, limits}. Throws UNAUTHENTICATED/FORBIDDEN. */
  authenticateKey(raw, client = null) {
    if (typeof raw !== "string" || raw.length < 20 || raw.length > 200) throw new EngineError("Invalid API key", "UNAUTHENTICATED");
    const rec = this.#byField("keys", "hash", hashApiKey(raw), 1)[0];
    if (!rec) throw new EngineError("Invalid API key", "UNAUTHENTICATED");
    const key = { ...rec, id: rec._id };
    if (key.revokedAt && Date.parse(key.revokedAt) <= Date.now()) throw new EngineError("API key has been revoked", "UNAUTHENTICATED");
    if (key.expiresAt && Date.parse(key.expiresAt) <= Date.now()) throw new EngineError("API key has expired", "UNAUTHENTICATED");
    const project = this.getProject(key.projectId);
    if (!project || project.status !== "active") throw new EngineError("Project unavailable", "FORBIDDEN");
    const org = project.orgId ? this.getOrg(project.orgId) : null;
    if (!org || org.status !== "active") throw new EngineError("Organization is not active", "FORBIDDEN");
    if (client) this.clientSeen.set(key.id, { ...client, at: now() });
    this.#touchKey(key);
    return { key, project: { ...project, id: key.projectId }, org: { ...org, id: project.orgId }, limits: this.effectiveLimits(org, project) };
  }

  #touchKey(key) {
    const last = this.keyTouched.get(key.id) ?? 0;
    if (Date.now() - last < 300_000) return;
    this.keyTouched.set(key.id, Date.now());
    try { const { id, _id, ...doc } = key; const seen = this.clientSeen.get(key.id); this.#put("keys", key.id, { ...doc, lastUsedAt: now(), ...(seen ? { lastClient: { sdk: seen.sdk, ua: seen.ua } } : {}) }); } catch { /* non-critical */ }
  }

  // ---- limits & metering ----
  checkRate(keyId, limits) {
    const limit = limits.requestsPerMinute;
    const t = Date.now();
    let w = this.rate.get(keyId);
    if (!w || t - w.start >= 60_000) { w = { start: t, count: 0 }; this.rate.set(keyId, w); }
    w.count++;
    const remaining = Math.max(0, limit - w.count);
    if (w.count > limit) {
      const err = new EngineError(`Rate limit exceeded (${limit} requests/minute)`, "RATE_LIMITED");
      err.retryAfter = Math.max(1, Math.ceil((w.start + 60_000 - t) / 1000));
      throw err;
    }
    return { limit, remaining, reset: Math.ceil((w.start + 60_000) / 1000) };
  }

  #counter(projectId) {
    const day = dayOf();
    let c = this.counters.get(projectId);
    if (c && c.day === day) return c;
    if (c?.dirty) this.#flushOne(projectId, c);
    const saved = this.#get("usage", `${projectId}_${day.replaceAll("-", "")}`);
    c = { day, requests: saved?.requests ?? 0, reads: saved?.reads ?? 0, writes: saved?.writes ?? 0, queries: saved?.queries ?? 0, errors: saved?.errors ?? 0, rejected: saved?.rejected ?? 0, dirty: false };
    this.counters.set(projectId, c);
    return c;
  }

  checkDaily(projectId, limits) {
    const c = this.#counter(projectId);
    if (c.requests >= limits.maxRequestsPerDay) {
      c.rejected++; c.dirty = true;
      throw new EngineError(`Daily request limit reached (${limits.maxRequestsPerDay}); resets at 00:00 UTC`, "RATE_LIMITED");
    }
  }

  meter(projectId, kind) {
    const c = this.#counter(projectId);
    c.requests++; if (kind in c) c[kind]++;
    c.dirty = true;
  }

  meterError(projectId) { const c = this.#counter(projectId); c.errors++; c.dirty = true; }

  todayUsage(projectId) { const { day, requests, reads, writes, queries, errors, rejected } = this.#counter(projectId); return { day, requests, reads, writes, queries, errors, rejected }; }

  #flushOne(projectId, c) {
    this.#put("usage", `${projectId}_${c.day.replaceAll("-", "")}`, { projectId, day: c.day, requests: c.requests, reads: c.reads, writes: c.writes, queries: c.queries, errors: c.errors, rejected: c.rejected, updatedAt: now() });
    c.dirty = false;
  }

  flushUsage() {
    let n = 0;
    for (const [projectId, c] of this.counters) if (c.dirty) { try { this.#flushOne(projectId, c); n++; } catch { /* retry next tick */ } }
    return n;
  }

  usageHistory(projectId, days = 14) {
    this.flushUsage();
    const rows = this.#byField("usage", "projectId", projectId, 400).map(({ _id, ...r }) => r).sort((a, b) => (a.day < b.day ? 1 : -1));
    return rows.slice(0, Math.min(Math.max(days, 1), 365));
  }

  /** Storage/document growth the batch would cause (deletes and shrinking updates always allowed). */
  checkWriteQuota(projectId, limits, ops) {
    const overlay = new Map();
    let docs = 0, bytes = 0;
    for (const op of ops) {
      const k = `${op.collection}\u0000${op.id}`;
      const prev = overlay.has(k) ? overlay.get(k) : this.engine.store.get(projectId, op.collection, op.id) ?? null;
      const next = op.op === "put" ? op.document : null;
      if (prev) { docs--; bytes -= StateStore.docSize(prev); }
      if (next) { docs++; bytes += StateStore.docSize(next); }
      overlay.set(k, next);
    }
    const usage = this.engine.projectUsage(projectId);
    if (docs > 0 && usage.documents + docs > limits.maxDocuments) throw new EngineError(`Document limit reached (${limits.maxDocuments} documents)`, "QUOTA_EXCEEDED", { limit: "maxDocuments", used: usage.documents });
    if (bytes > 0 && usage.bytes + bytes > limits.maxStorageBytes) throw new EngineError(`Storage limit reached (${limits.maxStorageBytes} bytes)`, "QUOTA_EXCEEDED", { limit: "maxStorageBytes", used: usage.bytes });
    return { docs, bytes };
  }

  projectSummary(project, org) {
    const limits = this.effectiveLimits(org, project);
    return { usage: this.engine.projectUsage(project.id), today: this.todayUsage(project.id), limits };
  }

  sweepRateWindows() { const t = Date.now(); for (const [k, w] of this.rate) if (t - w.start > 120_000) this.rate.delete(k); }

  #legacyOrgOp() {
    return this.#op("orgs", LEGACY_ORG, { id: LEGACY_ORG, name: "Legacy (migrated from v0.2)", status: "active", limits: { maxProjects: 1000, maxKeysPerProject: 100, maxDocuments: Number.MAX_SAFE_INTEGER, maxStorageBytes: Number.MAX_SAFE_INTEGER, maxRequestsPerDay: Number.MAX_SAFE_INTEGER, requestsPerMinute: 6000 }, createdAt: now(), migratedFrom: "0.2" });
  }

  /** The organization that owns projects created through the v0.2-style admin endpoint. */
  ensureLegacyOrg() {
    if (!this.getOrg(LEGACY_ORG)) { const o = this.#legacyOrgOp(); this.#put("orgs", LEGACY_ORG, o.document); }
    return this.getOrg(LEGACY_ORG);
  }

  /** The perk belongs to the organization and is driven by its OWNER's linked Barkalmo account (team members do not grant it). */
  #refreshMember(user, profile) {
    if (user.role !== "owner") return;
    const org = this.getOrg(user.orgId);
    if (!org) return;
    const before = org.member?.courses;
    this.#put("orgs", user.orgId, { ...org, member: { source: "barkalmo", linkedAt: org.member?.linkedAt ?? now(), courses: profile.courses ?? 0, lastSeenAt: now() } });
    if (before !== (profile.courses ?? 0)) this.audit({ type: "system" }, "org.member_refreshed", user.orgId, { courses: profile.courses ?? 0 });
  }

  /** Connect a provider account to an already signed-in user (any provider). */
  linkProvider(userId, provider, profile, { ip } = {}) {
    const field = { google: "googleSub", github: "githubId", barkalmo: "barkalmoId" }[provider];
    const fail = (message, oauthCode) => Object.assign(new EngineError(message, "FORBIDDEN"), { oauthCode });
    const u = this.#get("users", userId);
    if (!field || !u || u.status !== "active") throw fail("Account not available", "failed");
    const other = this.#byField("users", field, String(profile.id), 1)[0];
    if (other && other._id !== userId) throw fail("That account is already connected to a different Barkalmo DB user", "conflict");
    this.#put("users", userId, { ...u, [field]: String(profile.id) });
    if (provider === "barkalmo") this.#refreshMember({ ...u, id: userId }, profile);
    this.audit({ type: "user", id: userId, email: u.email }, "account.provider_connected", userId, { provider }, ip);
    return { linked: true };
  }

  // ---- project debugging support (used by the portal and by the AI assistant) ----
  recordApiError(projectId, e) {
    let list = this.apiErrors.get(projectId);
    if (!list) { list = []; this.apiErrors.set(projectId, list); if (this.apiErrors.size > 2000) this.apiErrors.delete(this.apiErrors.keys().next().value); }
    list.push({ ts: now(), ...e });
    if (list.length > 200) list.splice(0, list.length - 200);
  }

  recentApiErrors(projectId, limit = 50) { return (this.apiErrors.get(projectId) ?? []).slice(-Math.min(limit, 200)).reverse(); }

  /** One report that answers "is my integration healthy?": limits, keys, who is calling, recent errors, schema/index hints. */
  projectHealth(project, org) {
    const limits = this.effectiveLimits(org, project);
    const usage = this.engine.projectUsage(project.id), today = this.todayUsage(project.id);
    const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
    const warnings = [];
    const checks = { documents: [usage.documents, limits.maxDocuments], storage: [usage.bytes, limits.maxStorageBytes], requestsToday: [today.requests, limits.maxRequestsPerDay] };
    for (const [k, [a, b]] of Object.entries(checks)) if (pct(a, b) >= 80) warnings.push(`${k} is at ${pct(a, b)}% of its limit (${a} of ${b})`);
    if (today.rejected > 0) warnings.push(`${today.rejected} request(s) were rejected today because the daily request limit was reached`);
    const keys = this.#byField("keys", "projectId", project.id, 200).map(k => ({ id: k._id, name: k.name, prefix: k.prefix, scopes: k.scopes, active: this.#activeKey(k), revokedAt: k.revokedAt, expiresAt: k.expiresAt, lastUsedAt: k.lastUsedAt, client: this.clientSeen.get(k._id) ?? k.lastClient ?? null }));
    if (!keys.some(k => k.active)) warnings.push("The project has no active API key");
    const errors = this.recentApiErrors(project.id, 200);
    const groups = new Map();
    for (const e of errors) {
      const key = `${e.status} ${e.code} ${e.method} ${e.path}`;
      const g = groups.get(key) ?? { status: e.status, code: e.code, method: e.method, path: e.path, count: 0, lastSeen: e.ts, example: e.message, sdk: e.sdk };
      g.count++; if (e.ts > g.lastSeen) g.lastSeen = e.ts; groups.set(key, g);
    }
    const errorGroups = [...groups.values()].sort((a, b) => b.count - a.count).slice(0, 10);
    const collections = [];
    for (const name of this.engine.listCollections(project.id)) {
      const docs = this.engine.collectionSize(project.id, name), indexes = this.engine.listIndexes(project.id, name);
      if (docs > 5000 && !indexes.length) warnings.push(`Collection "${name}" has ${docs} documents and no index: filtered queries scan every document`);
      collections.push({ name, documents: docs, indexes: indexes.map(i => ({ field: i.field, unique: i.unique, entries: i.entries })) });
    }
    const st = this.engine.stats();
    if (st.readOnly) warnings.push(`The database engine is read-only: ${st.readOnly}`);
    if (st.memory?.low) warnings.push("The server is low on memory and is refusing writes (503 MEMORY_LOW)");
    if (st.disk?.low) warnings.push("The server disk is almost full and is refusing writes (507)");
    const clients = [...new Set(keys.map(k => k.client?.sdk).filter(Boolean))];
    return { project: { id: project.id, name: project.name, status: project.status }, organization: { name: org.name, status: org.status, barkalmoMember: !!org.member },
      limits: { ...limits }, usage: { ...usage, today }, warnings, keys, integration: { sdkClients: clients, lastApiCallAt: keys.map(k => k.lastUsedAt).filter(Boolean).sort().at(-1) ?? null, note: "Errors listed are those seen since the server last started." },
      recentErrorGroups: errorGroups, recentErrorCount: errors.length, collections, engine: { readOnly: st.readOnly, memoryLow: !!st.memory?.low, diskLow: !!st.disk?.low } };
  }

  // ---- AI assistant: consent, preferences, usage ----
  getAiPrefs(userId) { const u = this.#get("users", userId) ?? {}; return { consentAt: u.aiConsentAt ?? null, language: u.aiLanguage ?? "", style: u.aiStyle ?? "balanced", notes: u.aiNotes ?? "", dataAccess: u.aiDataAccess ?? "rows", permission: u.aiPermission ?? "ask" }; }
  setAiConsent(userId, accepted) { const u = this.#get("users", userId); if (!u) throw new EngineError("User not found", "NOT_FOUND"); this.#put("users", userId, { ...u, aiConsentAt: accepted ? now() : null }); this.audit({ type: "user", id: userId }, accepted ? "ai.consent_given" : "ai.consent_withdrawn", userId); }
  setAiPrefs(userId, p) {
    const u = this.#get("users", userId); if (!u) throw new EngineError("User not found", "NOT_FOUND");
    const next = { ...u };
    if (p.language !== undefined) { const v = String(p.language).trim().slice(0, 40); next.aiLanguage = v; }
    if (p.style !== undefined) { if (!["beginner", "balanced", "expert"].includes(p.style)) throw new EngineError("style must be beginner, balanced or expert", "INVALID"); next.aiStyle = p.style; }
    if (p.notes !== undefined) next.aiNotes = String(p.notes).slice(0, 500);
    if (p.dataAccess !== undefined) { if (!["rows", "none"].includes(p.dataAccess)) throw new EngineError("dataAccess must be rows or none", "INVALID"); next.aiDataAccess = p.dataAccess; }
    if (p.permission !== undefined) { if (!["readonly", "ask", "auto"].includes(p.permission)) throw new EngineError("permission must be readonly, ask or auto", "INVALID"); next.aiPermission = p.permission; }
    this.#put("users", userId, next);
    return this.getAiPrefs(userId);
  }
  aiUsageToday(orgId) { const d = this.#get("aiusage", `${orgId}_${dayOf().replaceAll("-", "")}`); return { messages: d?.messages ?? 0, inputTokens: d?.inputTokens ?? 0, outputTokens: d?.outputTokens ?? 0 }; }
  aiRecordUsage(orgId, { messages = 0, inputTokens = 0, outputTokens = 0 }) { const cur = this.aiUsageToday(orgId); this.#put("aiusage", `${orgId}_${dayOf().replaceAll("-", "")}`, { orgId, day: dayOf(), messages: cur.messages + messages, inputTokens: cur.inputTokens + inputTokens, outputTokens: cur.outputTokens + outputTokens }); }

  // ---- SQL console: history and saved queries (per user and project) ----
  recordSql(userId, projectId, sql, { ok, ms = null, summary = "", source = "user" } = {}) {
    try {
      const scope = `${userId}:${projectId}`;
      this.#put("sqlhistory", `${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`, { scope, userId, projectId, sql: String(sql).slice(0, 4000), ok: !!ok, ms, summary: String(summary).slice(0, 200), source, ts: now() });
      const all = this.#byField("sqlhistory", "scope", scope, 300).sort((a, b) => (a.ts < b.ts ? 1 : -1));
      if (all.length > 120) for (const old of all.slice(100)) this.engine.delete(SYS, "sqlhistory", old._id);
    } catch { /* history must never break the console */ }
  }

  listSqlHistory(userId, projectId, limit = 50) {
    return this.#byField("sqlhistory", "scope", `${userId}:${projectId}`, 300).sort((a, b) => (a.ts < b.ts ? 1 : -1)).slice(0, Math.min(limit, 100)).map(({ _id, scope, userId: _u, projectId: _p, ...r }) => ({ id: _id, ...r }));
  }

  saveQuery(userId, projectId, name, sql) {
    const n = String(name ?? "").trim(), q = String(sql ?? "");
    if (n.length < 1 || n.length > 80) throw new EngineError("Name must be 1-80 characters", "INVALID");
    if (!q.trim() || q.length > 20000) throw new EngineError("SQL must be 1-20000 characters", "INVALID");
    const scope = `${userId}:${projectId}`;
    const existing = this.#byField("sqlsaved", "scope", scope, 200);
    const same = existing.find(x => x.name === n);
    if (!same && existing.length >= 100) throw new EngineError("You can save at most 100 queries per project", "QUOTA_EXCEEDED");
    const id = same?._id ?? randomId("sq");
    this.#put("sqlsaved", id, { scope, userId, projectId, name: n, sql: q, createdAt: same?.createdAt ?? now(), updatedAt: now() });
    return { id, name: n };
  }

  listSaved(userId, projectId) { return this.#byField("sqlsaved", "scope", `${userId}:${projectId}`, 200).sort((a, b) => (a.name < b.name ? -1 : 1)).map(({ _id, scope, userId: _u, projectId: _p, ...r }) => ({ id: _id, ...r })); }

  deleteSaved(userId, projectId, id) {
    const q = this.#get("sqlsaved", id);
    if (!q || q.scope !== `${userId}:${projectId}`) throw new EngineError("Saved query not found", "NOT_FOUND");
    this.engine.delete(SYS, "sqlsaved", id);
  }

  // ---- v0.2 migration support ----
  /** Import a v0.2 control-plane.json document ({projects, apiKeys}) into the v0.3 schema. */
  importLegacy(legacy) {
    const projects = Object.values(legacy?.projects ?? {});
    const keys = Object.entries(legacy?.apiKeys ?? {});
    if (!projects.length && !keys.length) return { organizations: 0, projects: 0, keys: 0 };
    const ops = [];
    if (!this.getOrg(LEGACY_ORG)) ops.push(this.#legacyOrgOp());
    for (const p of projects) ops.push(this.#op("projects", p.id, { id: p.id, orgId: LEGACY_ORG, name: p.name, status: p.status === "active" ? "active" : "disabled", limits: {}, createdAt: p.createdAt, migratedFrom: "0.2" }));
    for (const [hash, k] of keys) {
      const id = `key_${hash.slice(0, 16)}`;
      ops.push(this.#op("keys", id, { id, projectId: k.projectId, orgId: LEGACY_ORG, name: "Migrated v0.2 key", prefix: "bdb_live_…", hash, scopes: ["read", "write"], createdAt: k.createdAt, createdBy: null, expiresAt: null, revokedAt: k.revoked ? k.createdAt : null, revokedBy: null, lastUsedAt: null, legacy: true }));
    }
    for (let i = 0; i < ops.length; i += 100) this.engine.transact(ops.slice(i, i + 100));
    return { organizations: ops.some(o => o.collection === "orgs") ? 1 : 0, projects: projects.length, keys: keys.length };
  }
}
