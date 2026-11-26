import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BarkalmoEngine, ENGINE_VERSION } from "./engine.js";
import { ControlPlane, LEGACY_ORG, ROLES } from "./control.js";
import { EngineError } from "./errors.js";
import { executeSql, executeScript } from "./sql.js";
import { safeEqual, signToken, verifyToken } from "./auth.js";
import { createMailer } from "./mailer.js";
import { OAuth, OAuthFailure } from "./oauth.js";
import { containerMemoryLimit } from "./sysinfo.js";
import { AIAssistant } from "./ai.js";
import { sharedAI } from "./ai-engine-client.js";
import { Readable } from "node:stream";
import { SupabaseBackupStore, restoreLatestBackup } from "./supabase-backups.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "../public");
const RESERVED = new Set(["collections", "transactions", "query"]);
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".json": "application/json", ".txt": "text/plain; charset=utf-8" };

export function loadConfig(env = process.env) {
  const int = (name, def) => { const v = env[name]; if (v === undefined || v === "") return def; const n = Number(v); if (!Number.isInteger(n) || n < 0) throw new Error(`${name} must be a non-negative integer`); return n; };
  const bool = (name, def) => (env[name] === undefined || env[name] === "" ? def : ["1", "true", "yes"].includes(String(env[name]).toLowerCase()));
  const cfg = {
    port: int("PORT", 3000),
    dataDir: env.DATA_DIR || path.resolve("data"),
    jwtSecret: env.JWT_SECRET,
    adminEmail: (env.ADMIN_EMAIL || "").trim().toLowerCase(),
    adminPassword: env.ADMIN_PASSWORD,
    corsOrigins: (env.CORS_ORIGINS || "").split(",").map(x => x.trim()).filter(Boolean),
    maxBodyBytes: int("MAX_BODY_BYTES", 1_048_576),
    registrationMode: env.REGISTRATION_MODE || "approval",
    walSegmentBytes: int("WAL_SEGMENT_BYTES", 16 * 1024 * 1024),
    minFreeBytes: int("MIN_FREE_BYTES", 64 * 1024 * 1024),
    trustProxyHops: int("TRUST_PROXY_HOPS", 0),
    autoSnapshotMinutes: int("AUTO_SNAPSHOT_MINUTES", 0),
    autoPrune: bool("AUTO_PRUNE", false),
    snapshotRetention: int("SNAPSHOT_RETENTION", 7),
    metricsToken: env.METRICS_TOKEN || "",
    allowCorruptSkip: bool("WAL_ALLOW_CORRUPT_SKIP", false),
    production: env.NODE_ENV === "production",
    defaultLimits: env.DEFAULT_LIMITS_JSON ? JSON.parse(env.DEFAULT_LIMITS_JSON) : {},
    // PUBLIC_URL wins; otherwise Render's automatic RENDER_EXTERNAL_URL (so a first deploy works before the custom domain is attached)
    publicUrl: (env.PUBLIC_URL || env.RENDER_EXTERNAL_URL || "").trim().replace(/\/+$/, ""),
    maxMemoryMb: int("MAX_MEMORY_MB", 0),
    memoryGuard: (env.MEMORY_GUARD || "auto").toLowerCase(),
    auditRetentionDays: int("AUDIT_RETENTION_DAYS", 365),
    usageRetentionDays: int("USAGE_RETENTION_DAYS", 400),
    aiChatRetentionDays: int("AI_CHAT_RETENTION_DAYS", 30),
    requireEmailConfirmation: bool("REQUIRE_EMAIL_CONFIRMATION", true),
    confirmTtlHours: int("EMAIL_TOKEN_TTL_HOURS", 24),
    mail: {
      transport: env.MAIL_TRANSPORT || (env.SMTP_HOST ? "smtp" : env.RESEND_API_KEY ? "resend" : "console"),
      from: env.MAIL_FROM || "Barkalmo DB <no-reply@localhost.localdomain>",
      smtp: { host: env.SMTP_HOST, port: int("SMTP_PORT", 587), user: env.SMTP_USER, pass: env.SMTP_PASS, secure: bool("SMTP_SECURE", int("SMTP_PORT", 587) === 465), starttls: bool("SMTP_STARTTLS", true) },
      resend: { apiKey: env.RESEND_API_KEY }
    },
    oauth: {
      google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET },
      github: { clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET },
      // Barkalmo Digital Platform (barkalmo.co.ke) as an OpenID Connect provider. See docs/BARKALMO-SSO.md for what the platform must expose.
      barkalmo: { clientId: env.BARKALMO_SSO_CLIENT_ID, clientSecret: env.BARKALMO_SSO_CLIENT_SECRET, issuer: (env.BARKALMO_SSO_ISSUER || "").replace(/\/+$/, ""), authUrl: env.BARKALMO_SSO_AUTH_URL, tokenUrl: env.BARKALMO_SSO_TOKEN_URL, userinfoUrl: env.BARKALMO_SSO_USERINFO_URL, scope: env.BARKALMO_SSO_SCOPE, trustEmail: bool("BARKALMO_SSO_TRUST_EMAIL", false) }
    },
    member: {
      platformUrl: (env.BARKALMO_PLATFORM_URL || "https://barkalmo.co.ke").replace(/\/+$/, ""),
      coursesUrl: env.BARKALMO_COURSES_URL || "",
      limits: env.MEMBER_LIMITS_JSON ? JSON.parse(env.MEMBER_LIMITS_JSON) : {},
      courseBonusBytes: int("MEMBER_COURSE_BONUS_MB", 50) * 1048576,
      courseBonusMaxBytes: int("MEMBER_COURSE_BONUS_MAX_MB", 250) * 1048576
    },
    ai: { apiKey: env.ANTHROPIC_API_KEY || "", model: env.AI_MODEL || "claude-sonnet-5-5", baseUrl: env.ANTHROPIC_BASE_URL || "https://api.anthropic.com", maxTokens: int("AI_MAX_TOKENS", 2048) },
    supabaseBackup: {
      url: (env.SUPABASE_URL || "").trim().replace(/\/+$/, ""),
      serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY || "",
      bucket: env.SUPABASE_BACKUP_BUCKET || "barkalmo-db-backups",
      intervalMinutes: int("SUPABASE_BACKUP_INTERVAL_MINUTES", 5)
    },
    oauthEndpoints: {},            // test/self-hosted override of provider URLs (not read from the environment)
    allowInsecureOauthEndpoints: false,
    silent: false
  };
  return cfg;
}

function validateConfig(cfg) {
  if (!cfg.jwtSecret || cfg.jwtSecret.length < 32) throw new Error("JWT_SECRET must be at least 32 characters");
  if (!cfg.adminEmail || !cfg.adminPassword || cfg.adminPassword.length < 14) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD (at least 14 characters)");
  if (cfg.metricsToken && cfg.metricsToken.length < 24) throw new Error("METRICS_TOKEN must be at least 24 characters");
  const t = cfg.mail?.transport;
  if (!["console", "smtp", "resend", "memory"].includes(t)) throw new Error("MAIL_TRANSPORT must be smtp, resend or console");
  if (t === "smtp" && !cfg.mail.smtp?.host) throw new Error("MAIL_TRANSPORT=smtp requires SMTP_HOST");
  if (t === "resend" && !cfg.mail.resend?.apiKey) throw new Error("MAIL_TRANSPORT=resend requires RESEND_API_KEY");
  if (cfg.production) {
    if (!/^https:\/\//.test(cfg.publicUrl || "")) throw new Error("PUBLIC_URL (https://...) is required in production: it is used in emails and OAuth redirect URIs");
    if (cfg.requireEmailConfirmation && ["console", "memory"].includes(t)) throw new Error("Email confirmation is required but MAIL_TRANSPORT is 'console'. Configure SMTP or Resend (see docs/AUTH.md), or set REQUIRE_EMAIL_CONFIRMATION=false.");
    if (["smtp", "resend"].includes(t) && /localhost\.localdomain/.test(cfg.mail.from)) throw new Error("Set MAIL_FROM to an address on a domain you have verified with your email provider");
  }
  if (cfg.ai?.apiKey && cfg.production && !/^https:\/\//.test(cfg.ai.baseUrl)) throw new Error("ANTHROPIC_BASE_URL must be https in production");
  const backup = cfg.supabaseBackup || {};
  if (!!backup.url !== !!backup.serviceRoleKey) throw new Error("Set both SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to enable cloud backups");
  if (backup.url && !/^https:\/\//.test(backup.url)) throw new Error("SUPABASE_URL must use HTTPS");
  if (backup.bucket && !/^[a-z0-9][a-z0-9_-]{1,61}[a-z0-9]$/.test(backup.bucket)) throw new Error("SUPABASE_BACKUP_BUCKET is invalid");
  if (backup.intervalMinutes > 0 && backup.intervalMinutes < 5) throw new Error("SUPABASE_BACKUP_INTERVAL_MINUTES must be 0 or at least 5");
  if (cfg.member && !cfg.member.coursesUrl) cfg.member.coursesUrl = cfg.member.platformUrl;
  for (const [id, c] of Object.entries(cfg.oauth ?? {})) {
    if (!!c?.clientId !== !!c?.clientSecret) throw new Error(`${id.toUpperCase()}_CLIENT_ID and ${id.toUpperCase()}_CLIENT_SECRET must be set together`);
  }
}

export function createApp(userConfig = {}) {
  const config = { ...loadConfig({}), ...userConfig };
  validateConfig(config);
  const log = (...a) => { if (!config.silent) console.log(...a); };
  // Memory guard: writes are refused (instead of an OOM kill / restart loop) above 85% of the container limit, or MAX_MEMORY_MB.
  const containerLimit = containerMemoryLimit();
  const maxRssBytes = config.maxMemoryMb ? config.maxMemoryMb * 1048576 : config.memoryGuard !== "off" && containerLimit ? Math.floor(containerLimit * 0.85) : 0;
  const engine = new BarkalmoEngine(config.dataDir, { walSegmentBytes: config.walSegmentBytes, minFreeBytes: config.minFreeBytes, allowCorruptSkip: config.allowCorruptSkip, maxRssBytes });
  const backupStore = config.supabaseBackup?.url && config.supabaseBackup?.serviceRoleKey ? new SupabaseBackupStore(config.supabaseBackup) : null;
  // public base URL used in emails and OAuth redirect URIs (never derived from request headers)
  const publicUrl = () => (config.publicUrl || `http://localhost:${server.address()?.port ?? config.port}`).replace(/\/+$/, "");
  const mailer = createMailer({ ...config.mail, production: config.production }, { log });
  const control = new ControlPlane(engine, { registrationMode: config.registrationMode, defaultLimits: config.defaultLimits, mailer, publicUrl, requireEmailConfirmation: config.requireEmailConfirmation, confirmTtlHours: config.confirmTtlHours, member: config.member, auditRetentionDays: config.auditRetentionDays, usageRetentionDays: config.usageRetentionDays, aiChatRetentionDays: config.aiChatRetentionDays, log });
  const ai = new AIAssistant({ ...config.ai, control, engine, log });
  const oauth = new OAuth({ publicUrl, credentials: config.oauth, control, endpoints: config.oauthEndpoints, allowInsecureEndpoints: config.allowInsecureOauthEndpoints, log });
  const startedAt = Date.now();
  if (config.production && !config.trustProxyHops) log("WARNING: TRUST_PROXY_HOPS=0 in production. Behind a reverse proxy (e.g. Render) every client appears to share the proxy address, so per-IP login throttling becomes global. Set TRUST_PROXY_HOPS=1 after confirming how your proxy sets X-Forwarded-For.");
  const ipWindows = new Map();

  // ---------------------------------------------------------------- helpers
  const clientIp = req => {
    const remote = req.socket.remoteAddress || "unknown";
    if (!config.trustProxyHops) return remote;
    const parts = String(req.headers["x-forwarded-for"] || "").split(",").map(s => s.trim()).filter(Boolean);
    return parts[parts.length - config.trustProxyHops] || remote;
  };

  function ipLimit(ip, bucket, limit, windowMs) {
    const k = `${bucket}|${ip}`, t = Date.now();
    let w = ipWindows.get(k);
    if (!w || t - w.start >= windowMs) { w = { start: t, count: 0, windowMs }; ipWindows.set(k, w); }
    if (++w.count > limit) {
      const err = new EngineError("Too many requests from this address; slow down", "RATE_LIMITED");
      err.retryAfter = Math.max(1, Math.ceil((w.start + windowMs - t) / 1000));
      throw err;
    }
  }

  const secHeaders = {
    "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "Cross-Origin-Resource-Policy": "same-origin",
    "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    ...(config.production ? { "Strict-Transport-Security": "max-age=15552000" } : {})
  };

  function send(res, status, body, headers = {}) {
    const data = typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...secHeaders, ...headers });
    res.end(data);
  }

  function redirect(res, location, headers = {}) {
    res.writeHead(302, { Location: location, "Cache-Control": "no-store", ...secHeaders, ...headers });
    res.end();
  }
  const cookieOf = (req, name) => { for (const part of String(req.headers.cookie || "").split(";")) { const i = part.indexOf("="); if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim(); } return ""; };
  const oauthStates = req => cookieOf(req, "bdb_oauth").split(".").filter(Boolean).slice(-5);
  const oauthCookie = (value, maxAge) => `bdb_oauth=${value}; HttpOnly; SameSite=Lax; Path=/auth; Max-Age=${maxAge}${publicUrl().startsWith("https://") ? "; Secure" : ""}`;

  function readBody(req) {
    return new Promise((resolve, reject) => {
      if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return resolve(undefined);
      const declared = Number(req.headers["content-length"] || 0);
      if (declared > config.maxBodyBytes) { req.resume(); return reject(Object.assign(new EngineError("Request body too large", "INVALID"), { status: 413 })); }
      const chunks = []; let size = 0, done = false;
      req.on("data", c => {
        if (done) return;
        size += c.length;
        if (size > config.maxBodyBytes) { done = true; req.resume(); reject(Object.assign(new EngineError("Request body too large", "INVALID"), { status: 413 })); } else chunks.push(c);
      });
      req.on("end", () => {
        if (done) return;
        if (!size) return resolve(undefined);
        try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); } catch { reject(new EngineError("Request body must be valid JSON", "INVALID")); }
      });
      req.on("error", reject);
    });
  }

  // ---------------------------------------------------------------- auth
  const userToken = userId => signToken({ typ: "user", sub: userId, sv: control.getUser(userId)?.sessionVersion ?? 0 }, config.jwtSecret);
  // admin sessions die when ADMIN_PASSWORD (or JWT_SECRET) changes
  const adminPv = crypto.createHmac("sha256", config.jwtSecret).update(`admin-pw|${config.adminPassword}`).digest("hex").slice(0, 16);
  const adminActor = () => ({ type: "admin", id: config.adminEmail, email: config.adminEmail });

  function requireAdmin(ctx) {
    let claims;
    try { claims = verifyToken((ctx.req.headers.authorization || "").replace(/^Bearer\s+/i, ""), config.jwtSecret); }
    catch { throw new EngineError("Authentication required", "UNAUTHENTICATED"); }
    if (claims.typ !== "admin" || claims.sub !== config.adminEmail) throw new EngineError("Forbidden", "FORBIDDEN");
    if (claims.pv !== adminPv) throw new EngineError("Authentication required", "UNAUTHENTICATED");
  }

  function requireUser(ctx, minRole = "viewer", { allowPending = false } = {}) {
    let claims;
    try { claims = verifyToken((ctx.req.headers.authorization || "").replace(/^Bearer\s+/i, ""), config.jwtSecret); }
    catch { throw new EngineError("Authentication required", "UNAUTHENTICATED"); }
    if (claims.typ !== "user") throw new EngineError("Authentication required", "UNAUTHENTICATED");
    const user = control.getUser(claims.sub);
    if (!user || user.status !== "active") throw new EngineError("Authentication required", "UNAUTHENTICATED");
    // a password change/reset bumps the user's session version, which invalidates every token issued before it
    if ((claims.sv ?? 0) !== (user.sessionVersion ?? 0)) throw new EngineError("Authentication required", "UNAUTHENTICATED");
    const org = control.getOrg(user.orgId);
    if (!org) throw new EngineError("Authentication required", "UNAUTHENTICATED");
    if (org.status === "suspended") throw new EngineError("This organization is suspended", "FORBIDDEN");
    if (org.status !== "active" && !allowPending) throw new EngineError("This organization is pending approval", "FORBIDDEN");
    if (ROLES.indexOf(user.role) > ROLES.indexOf(minRole)) throw new EngineError(`This action requires the ${minRole} role or higher`, "FORBIDDEN");
    ctx.user = user; ctx.org = { ...org, id: user.orgId };
    ctx.actor = { type: "user", id: user.id, email: user.email };
  }

  function ownProject(ctx, id) {
    const p = control.getProject(id);
    if (!p || p.orgId !== ctx.org.id) throw new EngineError("Project not found", "NOT_FOUND");
    return { ...p, id };
  }

  function dataAuth(ctx, scope, kind) {
    let auth;
    try { auth = control.authenticateKey(ctx.req.headers["x-api-key"], { sdk: String(ctx.req.headers["x-barkalmo-sdk"] ?? "").slice(0, 40) || null, ua: String(ctx.req.headers["user-agent"] ?? "").slice(0, 100) || null }); }
    catch (e) { if (e.code === "UNAUTHENTICATED") ipLimit(ctx.ip, "keyfail", 30, 60_000); throw e; }
    if (!auth.key.scopes.includes(scope)) throw new EngineError(`This API key does not have the '${scope}' scope`, "FORBIDDEN");
    const rate = control.checkRate(auth.key.id, auth.limits);
    ctx.res.setHeader("X-RateLimit-Limit", rate.limit);
    ctx.res.setHeader("X-RateLimit-Remaining", rate.remaining);
    ctx.res.setHeader("X-RateLimit-Reset", rate.reset);
    control.checkDaily(auth.project.id, auth.limits);
    control.meter(auth.project.id, kind);
    ctx.res.on("finish", () => { if (ctx.res.statusCode >= 400) control.meterError(auth.project.id); });
    ctx.auth = { ...auth, sdk: String(ctx.req.headers["x-barkalmo-sdk"] ?? "").slice(0, 40) || null };
    return auth;
  }

  // ---------------------------------------------------------------- routing
  const routes = [];
  const route = (method, pattern, handler) => {
    const keys = [];
    const re = new RegExp("^" + pattern.replace(/:([a-zA-Z]+)/g, (_, k) => { keys.push(k); return "([^/]+)"; }) + "$");
    routes.push({ method, re, keys, handler });
  };

  const stripId = ({ _id, ...rest }) => ({ id: _id, ...rest });
  const strongPage = n => Math.min(Math.max(Number.isInteger(n) ? n : 100, 1), 500);

  // ---- public
  route("GET", "/health", ctx => send(ctx.res, 200, { status: engine.readOnlyReason ? "degraded" : "ok", service: "Barkalmo DB", engine: "BDB-0.3", version: ENGINE_VERSION, uptimeSeconds: Math.floor(process.uptime()), lsn: engine.lsn, readOnly: engine.readOnlyReason, memoryLow: engine.mem.low }));
  route("GET", "/api/info", ctx => send(ctx.res, 200, { name: "Barkalmo DB", version: ENGINE_VERSION, engine: "Barkalmo document engine", apiVersion: "v1", registration: config.registrationMode }));
  route("GET", "/auth/providers", ctx => send(ctx.res, 200, { providers: oauth.enabled(), emailConfirmationRequired: config.requireEmailConfirmation, registration: config.registrationMode, member: { offer: control.memberInfo(null).offer, platformUrl: config.member.platformUrl } }));

  route("POST", "/auth/register", async ctx => {
    ipLimit(ctx.ip, "register", 5, 3_600_000);
    const out = await control.register(ctx.body ?? {}, ctx.ip);
    const parts = [];
    if (out.emailConfirmationRequired) parts.push(out.emailSent ? "We sent you a confirmation email. Open the link in it to finish creating your account." : "Account created, but we could not send the confirmation email right now. Use \"Resend confirmation\" in a few minutes.");
    else parts.push("Account created.");
    if (config.registrationMode === "approval") parts.push("An administrator must also approve your organization before you can create projects.");
    const { concealed, ...publicOut } = out;
    send(ctx.res, 201, { ...publicOut, message: parts.join(" ") });
  });

  route("POST", "/auth/login", async ctx => {
    ipLimit(ctx.ip, "login", 10, 60_000);
    const user = await control.login(ctx.body?.email, ctx.body?.password, ctx.ip);
    send(ctx.res, 200, { token: userToken(user.id), expiresIn: "8h", user });
  });

  route("POST", "/auth/confirm", ctx => { ipLimit(ctx.ip, "confirm", 30, 600_000); send(ctx.res, 200, control.confirmEmail(ctx.body?.token, ctx.ip)); });
  route("POST", "/auth/resend-confirmation", async ctx => { ipLimit(ctx.ip, "resend", 5, 3_600_000); await control.resendConfirmation(ctx.body?.email, ctx.ip); send(ctx.res, 200, { message: "If that address has an unconfirmed account, we sent a new confirmation email." }); });
  route("POST", "/auth/forgot", async ctx => { ipLimit(ctx.ip, "forgot", 5, 3_600_000); await control.forgotPassword(ctx.body?.email, ctx.ip); send(ctx.res, 200, { message: "If that address has an account, we sent a password reset email." }); });
  route("POST", "/auth/reset", async ctx => { ipLimit(ctx.ip, "reset", 10, 3_600_000); send(ctx.res, 200, await control.resetPassword(ctx.body?.token, ctx.body?.newPassword, ctx.ip)); });

  // ---- Google / GitHub sign-in
  const providerParam = ctx => { if (!["google", "github", "barkalmo"].includes(ctx.params.provider)) throw new EngineError("Not found", "NOT_FOUND"); return ctx.params.provider; };
  route("GET", "/auth/:provider/start", async ctx => {
    const provider = providerParam(ctx);
    ipLimit(ctx.ip, "oauth", 60, 600_000);
    try {
      const { url, state } = await oauth.start(provider, { orgName: ctx.query.get("org") });
      redirect(ctx.res, url, { "Set-Cookie": oauthCookie([...oauthStates(ctx.req).slice(-4), state].join("."), 600) });
    } catch (e) { if (e instanceof OAuthFailure) redirect(ctx.res, `/portal#/oauth-error/${e.oauthCode}`); else throw e; }
  });
  route("GET", "/auth/:provider/callback", async ctx => {
    const provider = providerParam(ctx);
    ipLimit(ctx.ip, "oauth", 60, 600_000);
    const states = oauthStates(ctx.req);
    const remaining = states.filter(x => x !== ctx.query.get("state"));       // keep other in-flight sign-ins (other tabs) alive
    const clear = { "Set-Cookie": remaining.length ? oauthCookie(remaining.join("."), 600) : oauthCookie("", 0) };
    try {
      const r = await oauth.callback(provider, Object.fromEntries(ctx.query), states, { ip: ctx.ip });
      redirect(ctx.res, r.connected ? `/portal#/linked/${provider}` : `/portal#/oauth/${r.code}`, clear);   // connected = account-connect flow; (r.linked just means an existing account was matched by email)
    } catch (e) {
      if (!(e instanceof OAuthFailure)) throw e;
      log(`[oauth] ${provider} sign-in rejected: ${e.oauthCode} (${e.message})`);
      redirect(ctx.res, `/portal#/oauth-error/${e.oauthCode}`, clear);
    }
  });
  // Connect Google / GitHub / Barkalmo to the signed-in account (the browser then leaves for the provider and returns to /portal#/linked/<provider>)
  route("POST", "/account/providers/:provider/link", async ctx => {
    requireUser(ctx, "viewer", { allowPending: true });
    const provider = providerParam(ctx);
    ipLimit(ctx.ip, "oauth", 60, 600_000);
    try {
      const { url, state } = await oauth.start(provider, { linkUserId: ctx.user.id });
      send(ctx.res, 200, { url }, { "Set-Cookie": oauthCookie([...oauthStates(ctx.req).slice(-4), state].join("."), 600) });
    } catch (e) { if (e instanceof OAuthFailure) throw new EngineError("That sign-in method is not configured", "NOT_FOUND"); throw e; }
  });
  route("POST", "/auth/exchange", ctx => {
    ipLimit(ctx.ip, "exchange", 30, 600_000);
    const userId = oauth.exchange(ctx.body?.code);
    const user = userId && control.getUser(userId);
    const org = user && control.getOrg(user.orgId);
    if (!user || user.status !== "active" || !org || org.status === "suspended") throw new EngineError("Sign-in link expired. Please try again.", "UNAUTHENTICATED");
    send(ctx.res, 200, { token: userToken(user.id), expiresIn: "8h", user: ControlPlane.publicUser(user) });
  });

  // ---- admin session & overview
  route("POST", "/admin/login", ctx => {
    ipLimit(ctx.ip, "admin-login", 10, 60_000);
    const { email, password } = ctx.body ?? {};
    if (typeof email !== "string" || typeof password !== "string" || password.length > 1024 || !safeEqual(String(email).toLowerCase(), config.adminEmail) || !safeEqual(password, config.adminPassword)) {
      control.audit({ type: "anonymous" }, "admin.login_failed", null, null, ctx.ip);
      throw new EngineError("Invalid credentials", "UNAUTHENTICATED");
    }
    send(ctx.res, 200, { token: signToken({ typ: "admin", sub: config.adminEmail, pv: adminPv }, config.jwtSecret), expiresIn: "8h" });
  });

  route("GET", "/admin/backups/status", async ctx => {
    requireAdmin(ctx);
    send(ctx.res, 200, backupStore ? await backupStore.status() : { configured: false, provider: "Supabase Storage" });
  });
  route("POST", "/admin/backups/run", async ctx => {
    requireAdmin(ctx);
    if (!backupStore) throw new EngineError("Cloud backups are not configured", "NOT_FOUND");
    try { send(ctx.res, 200, { success: true, backup: await runCloudBackup() }); }
    catch (error) { throw new EngineError(`Cloud backup failed: ${error.message}`, "INTERNAL"); }
  });

  route("GET", "/admin/overview", ctx => {
    requireAdmin(ctx);
    const orgCounts = control.orgStatusCounts();
    const projects = control.listProjects(null, { limit: 100 });
    let requestsToday = 0;
    for (const [id] of engine.iterate("_sys", "projects")) requestsToday += control.todayUsage(id).requests;
    send(ctx.res, 200, {
      stats: engine.stats(),
      organizations: orgCounts, projectTotal: control.countProjects(),
      projects: projects.map(p => ({ id: p.id, name: p.name, status: p.status, orgId: p.orgId, createdAt: p.createdAt, usage: engine.projectUsage(p.id) })),
      requestsToday
    });
  });

  const pageOf = ctx => ({ limit: Math.min(Math.max(Number(ctx.query.get("limit")) || 100, 1), 500), offset: Math.max(Number(ctx.query.get("offset")) || 0, 0) });
  route("GET", "/admin/orgs", ctx => {
    requireAdmin(ctx);
    const page = pageOf(ctx);
    send(ctx.res, 200, { organizations: control.listOrgs(page).map(o => ({ ...o, members: control.listMembers(o.id).length, defaults: control.defaultLimits })), total: control.countOrgs(), ...page });
  });
  route("POST", "/admin/orgs/:id/status", ctx => { requireAdmin(ctx); send(ctx.res, 200, control.setOrgStatus(ctx.params.id, ctx.body?.status, adminActor())); });
  route("PUT", "/admin/orgs/:id/limits", ctx => { requireAdmin(ctx); send(ctx.res, 200, { limits: control.setOrgLimits(ctx.params.id, ctx.body?.limits, adminActor()) }); });
  route("POST", "/admin/users/:id/reset-password", async ctx => { requireAdmin(ctx); await control.adminSetPassword(ctx.params.id, ctx.body?.newPassword, adminActor()); send(ctx.res, 200, { success: true }); });
  route("POST", "/admin/users/:id/verify-email", ctx => { requireAdmin(ctx); control.adminMarkEmailVerified(ctx.params.id, adminActor()); send(ctx.res, 200, { success: true }); });
  route("GET", "/admin/orgs/:id/members", ctx => { requireAdmin(ctx); send(ctx.res, 200, { members: control.listMembers(ctx.params.id) }); });

  route("GET", "/admin/projects", ctx => { requireAdmin(ctx); const page = pageOf(ctx); send(ctx.res, 200, { projects: control.listProjects(null, page), total: control.countProjects(), ...page }); });
  route("POST", "/admin/projects", ctx => {
    requireAdmin(ctx);
    const org = ctx.body?.orgId ? control.getOrg(ctx.body.orgId) : control.ensureLegacyOrg();
    if (!org) throw new EngineError("Organization not found", "NOT_FOUND");
    const project = control.createProject({ ...org, id: ctx.body?.orgId ?? LEGACY_ORG }, ctx.body?.name, adminActor());
    const created = control.createKey(project, { name: "Initial key" }, adminActor());
    send(ctx.res, 201, { project, apiKey: created.apiKey, key: created.key, warning: "Copy this key now. It will not be shown again." });
  });
  route("POST", "/admin/projects/:id/disable", ctx => { requireAdmin(ctx); control.setProjectStatus(ctx.params.id, "disabled", adminActor()); send(ctx.res, 200, { success: true }); });
  route("POST", "/admin/projects/:id/enable", ctx => { requireAdmin(ctx); control.setProjectStatus(ctx.params.id, "active", adminActor()); send(ctx.res, 200, { success: true }); });
  route("GET", "/admin/projects/:id/keys", ctx => { requireAdmin(ctx); send(ctx.res, 200, { keys: control.listKeys(ctx.params.id) }); });
  route("GET", "/admin/projects/:id/usage", ctx => {
    requireAdmin(ctx);
    const p = control.getProject(ctx.params.id);
    if (!p) throw new EngineError("Project not found", "NOT_FOUND");
    send(ctx.res, 200, { ...control.projectSummary({ ...p, id: ctx.params.id }, control.getOrg(p.orgId)), history: control.usageHistory(ctx.params.id, Number(ctx.query.get("days") || 14)) });
  });
  route("POST", "/admin/keys/:projectId/rotate", ctx => {   // v0.2-compatible: issues an additional key
    requireAdmin(ctx);
    const p = control.getProject(ctx.params.projectId);
    if (!p) throw new EngineError("Project not found", "NOT_FOUND");
    const created = control.createKey({ ...p, id: ctx.params.projectId }, { name: ctx.body?.name ?? "Rotated key" }, adminActor());
    send(ctx.res, 200, { apiKey: created.apiKey, key: created.key, warning: "Copy this key now. Revoke older keys with POST /admin/keys/:keyId/revoke." });
  });
  route("POST", "/admin/keys/:keyId/revoke", ctx => { requireAdmin(ctx); send(ctx.res, 200, control.revokeKey(ctx.params.keyId, adminActor(), { graceMinutes: ctx.body?.graceMinutes ?? 0 })); });
  route("POST", "/admin/projects/:id/query", ctx => {
    requireAdmin(ctx);
    if (!control.getProject(ctx.params.id)) throw new EngineError("Project not found", "NOT_FOUND");
    const allowWrite = ctx.body?.allowWrite === true;
    const result = executeSql(engine, ctx.params.id, ctx.body?.sql, { allowWrite });
    if (allowWrite && result.affected !== undefined) control.audit(adminActor(), "console.write", ctx.params.id, { statement: result.statement, affected: result.affected });
    send(ctx.res, 200, result);
  });

  // ---- admin: storage, snapshots, compaction, PITR, verification
  route("GET", "/admin/storage", ctx => { requireAdmin(ctx); send(ctx.res, 200, { stats: engine.stats(), segments: engine.listSegments(), snapshots: engine.listSnapshots().map(({ path: _p, ...s }) => s), restores: listRestores() }); });
  route("GET", "/admin/storage/snapshots/:id/download", ctx => {
    requireAdmin(ctx);
    const a = engine.snapshotArchive(ctx.params.id);                      // verifies the snapshot first; throws if corrupt
    control.audit(adminActor(), "storage.backup_downloaded", ctx.params.id, { bytes: a.size, lsn: a.lsn }, ctx.ip);
    ctx.res.writeHead(200, { "Content-Type": "application/x-tar", "Content-Disposition": `attachment; filename="${a.filename}"`, "Content-Length": String(a.size), "Cache-Control": "no-store", ...secHeaders });
    const stream = Readable.from(a.chunks());
    stream.on("error", e => { log(`backup download failed: ${e.message}`); ctx.res.destroy(e); });
    stream.pipe(ctx.res);
  });
  route("GET", "/admin/diagnostics", ctx => {
    requireAdmin(ctx);
    const xff = ctx.req.headers["x-forwarded-for"], proto = ctx.req.headers["x-forwarded-proto"];
    const warnings = [];
    if (xff && !config.trustProxyHops) warnings.push("A proxy is forwarding this request (X-Forwarded-For is present) but TRUST_PROXY_HOPS is 0: every client appears to share the proxy's address, so per-IP throttling is shared by all users. Set TRUST_PROXY_HOPS=1 (Render) and redeploy.");
    if (config.trustProxyHops && !xff) warnings.push("TRUST_PROXY_HOPS is set but no X-Forwarded-For header arrived: you may be connecting directly. Per-IP limits use the socket address.");
    if (config.trustProxyHops && xff && ctx.ip === (ctx.req.socket.remoteAddress || "")) warnings.push("TRUST_PROXY_HOPS is set but the detected client address equals the proxy address; check the hop count.");
    if (proto && proto !== "https" && config.production) warnings.push("The request reached the app over plain HTTP; check that the platform terminates HTTPS in front of it.");
    if (!/^https:/.test(publicUrl()) && config.production) warnings.push("PUBLIC_URL is not https.");
    if (config.corsOrigins.length === 0) warnings.push("CORS_ORIGINS is empty: browsers on any website may call the API (API keys still apply).");
    if (engine.stats().disk.low) warnings.push("Disk space is below MIN_FREE_BYTES.");
    send(ctx.res, 200, {
      clientAddressSeenByApp: ctx.ip, socketAddress: ctx.req.socket.remoteAddress, xForwardedFor: xff ?? null, xForwardedProto: proto ?? null, trustProxyHops: config.trustProxyHops,
      publicUrl: publicUrl(), publicUrlSource: process.env.PUBLIC_URL ? "PUBLIC_URL" : process.env.RENDER_EXTERNAL_URL ? "RENDER_EXTERNAL_URL" : config.publicUrl ? "configuration" : "default (localhost)",
      registration: config.registrationMode, emailConfirmationRequired: config.requireEmailConfirmation, mailTransport: mailer.transport, mailFrom: config.mail.from,
      oauthProviders: oauth.enabled().map(p => p.id), node: process.version, production: config.production, memoryGuardBytes: maxRssBytes || null, containerMemoryLimitBytes: containerLimit, warnings
    });
  });
  route("POST", "/admin/storage/snapshot", ctx => { requireAdmin(ctx); const s = engine.snapshot(); control.audit(adminActor(), "storage.snapshot", s.id); send(ctx.res, 201, s); });
  route("POST", "/admin/storage/compact", ctx => {
    requireAdmin(ctx);
    const b = ctx.body ?? {};
    const report = engine.compact({ dryRun: b.dryRun !== false, prune: b.prune === true, retainSnapshots: b.retainSnapshots ?? (config.snapshotRetention || 3) });
    if (!report.dryRun) control.audit(adminActor(), "storage.compact", null, { prune: report.prune, deleted: report.segments.deleted.length, bytesReclaimed: report.bytesReclaimed });
    send(ctx.res, 200, report);
  });
  route("POST", "/admin/storage/verify", ctx => { requireAdmin(ctx); send(ctx.res, 200, engine.verify()); });
  route("POST", "/admin/storage/pitr", ctx => {
    requireAdmin(ctx);
    const b = ctx.body ?? {};
    const name = String(b.name ?? `pitr-${new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14)}`);
    if (!/^[a-zA-Z0-9_-]{1,60}$/.test(name)) throw new EngineError("name must be 1-60 letters, numbers, underscores or hyphens", "INVALID");
    const target = b.lsn !== undefined ? { lsn: b.lsn } : { timestamp: b.timestamp };
    const summary = engine.pointInTimeRestore(path.join(config.dataDir, "restores", name), target);
    control.audit(adminActor(), "storage.pitr", name, { target: summary.target, lsn: summary.lsn });
    send(ctx.res, 201, { ...summary, next: "The live database was not modified. To switch to this restore, stop the service, back up DATA_DIR, and point DATA_DIR at the restored directory (see docs/OPERATIONS.md)." });
  });
  const listRestores = () => {
    const dir = path.join(config.dataDir, "restores");
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).map(n => { try { return { name: n, ...JSON.parse(fs.readFileSync(path.join(dir, n, "RESTORE.json"), "utf8")) }; } catch { return { name: n, incomplete: true }; } });
  };

  route("GET", "/admin/audit", ctx => { requireAdmin(ctx); send(ctx.res, 200, { events: control.listAudit(Number(ctx.query.get("limit") || 100)) }); });
  route("GET", "/admin/metrics", ctx => { requireAdmin(ctx); send(ctx.res, 200, metricsJson()); });
  route("GET", "/metrics", ctx => {
    const bearer = (ctx.req.headers.authorization || "").replace(/^Bearer\s+/i, "");
    if (!(config.metricsToken && bearer && safeEqual(bearer, config.metricsToken))) requireAdmin(ctx);
    send(ctx.res, 200, prometheus(), { "Content-Type": "text/plain; version=0.0.4; charset=utf-8" });
  });

  function metricsJson() {
    const s = engine.stats(), m = process.memoryUsage();
    return { uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000), lsn: s.lsn, documents: s.documents, dataBytes: s.dataBytes, walBytes: s.wal.bytes, walSegments: s.wal.segments, snapshots: s.snapshots.count, snapshotBytes: s.snapshots.bytes, indexBytes: s.indexFiles.bytes, diskFreeBytes: s.disk.freeBytes, diskLow: s.disk.low, memoryLow: s.memory.low, readOnly: !!s.readOnly, rssBytes: m.rss, heapUsedBytes: m.heapUsed };
  }
  function prometheus() {
    const m = metricsJson();
    const g = (name, help, v) => `# HELP barkalmo_${name} ${help}\n# TYPE barkalmo_${name} gauge\nbarkalmo_${name} ${v ?? 0}\n`;
    return g("up", "Service is up", 1) + g("lsn", "Last committed log sequence number", m.lsn) + g("documents", "Documents stored", m.documents) + g("data_bytes", "Approximate document bytes", m.dataBytes) +
      g("wal_bytes", "WAL bytes on disk", m.walBytes) + g("wal_segments", "WAL segment files", m.walSegments) + g("snapshots", "Snapshots on disk", m.snapshots) + g("snapshot_bytes", "Snapshot bytes", m.snapshotBytes) +
      g("index_bytes", "Index file bytes", m.indexBytes) + g("disk_free_bytes", "Free bytes on the data volume", m.diskFreeBytes) + g("disk_low", "1 when free space is below MIN_FREE_BYTES", m.diskLow ? 1 : 0) +
      g("read_only", "1 when the engine refuses writes", m.readOnly ? 1 : 0) + g("memory_low", "1 when writes are refused because memory is nearly full", m.memoryLow ? 1 : 0) + g("process_rss_bytes", "Resident memory", m.rssBytes) + g("uptime_seconds", "Process uptime", m.uptimeSeconds);
  }

  // ---- customer account API
  const accountMe = ctx => {
    const projects = control.listProjects(ctx.org.id);
    send(ctx.res, 200, { user: ControlPlane.publicUser(ctx.user), org: ctx.org, limits: control.effectiveLimits(ctx.org), member: control.memberInfo(ctx.org), providers: oauth.enabled().map(p => p.id), projectCount: projects.length });
  };
  route("GET", "/account/me", ctx => { requireUser(ctx, "viewer", { allowPending: true }); accountMe(ctx); });
  route("POST", "/account/password", async ctx => { requireUser(ctx, "viewer", { allowPending: true }); await control.changePassword(ctx.user.id, ctx.body?.currentPassword, ctx.body?.newPassword); send(ctx.res, 200, { success: true }); });
  route("GET", "/account/members", ctx => { requireUser(ctx, "admin"); send(ctx.res, 200, { members: control.listMembers(ctx.org.id) }); });
  route("POST", "/account/members", async ctx => { requireUser(ctx, "admin"); send(ctx.res, 201, { member: await control.createMember(ctx.org, ctx.body ?? {}, ctx.actor) }); });
  route("DELETE", "/account/members/:id", ctx => { requireUser(ctx, "admin"); control.removeMember(ctx.org, ctx.params.id, ctx.actor); send(ctx.res, 200, { removed: true }); });

  route("GET", "/account/projects", ctx => {
    requireUser(ctx);
    send(ctx.res, 200, { projects: control.listProjects(ctx.org.id).map(p => ({ ...p, usage: engine.projectUsage(p.id) })) });
  });
  route("POST", "/account/projects", ctx => {
    requireUser(ctx, "developer");
    const project = control.createProject(ctx.org, ctx.body?.name, ctx.actor);
    send(ctx.res, 201, { project: { ...project } });
  });
  route("GET", "/account/projects/:id", ctx => {
    requireUser(ctx);
    const p = ownProject(ctx, ctx.params.id);
    send(ctx.res, 200, { project: p, ...control.projectSummary(p, ctx.org), collections: engine.listCollections(p.id) });
  });
  route("GET", "/account/projects/:id/health", ctx => { requireUser(ctx); const p = ownProject(ctx, ctx.params.id); send(ctx.res, 200, control.projectHealth(p, ctx.org)); });
  route("GET", "/account/projects/:id/usage", ctx => {
    requireUser(ctx);
    const p = ownProject(ctx, ctx.params.id);
    send(ctx.res, 200, { ...control.projectSummary(p, ctx.org), history: control.usageHistory(p.id, Number(ctx.query.get("days") || 14)) });
  });
  route("GET", "/account/projects/:id/keys", ctx => { requireUser(ctx); send(ctx.res, 200, { keys: control.listKeys(ownProject(ctx, ctx.params.id).id) }); });
  route("POST", "/account/projects/:id/keys", ctx => {
    requireUser(ctx, "developer");
    const p = ownProject(ctx, ctx.params.id);
    const created = control.createKey(p, ctx.body ?? {}, ctx.actor);
    send(ctx.res, 201, { ...created, warning: "Copy this key now. It will not be shown again." });
  });
  const ownKey = (ctx, id) => { const k = control.getKey(id); if (!k || k.orgId !== ctx.org.id) throw new EngineError("Key not found", "NOT_FOUND"); return k; };
  route("POST", "/account/keys/:id/revoke", ctx => { requireUser(ctx, "developer"); ownKey(ctx, ctx.params.id); send(ctx.res, 200, control.revokeKey(ctx.params.id, ctx.actor, { graceMinutes: ctx.body?.graceMinutes ?? 0 })); });
  route("POST", "/account/keys/:id/rotate", ctx => {
    requireUser(ctx, "developer"); ownKey(ctx, ctx.params.id);
    send(ctx.res, 201, { ...control.rotateKey(ctx.params.id, ctx.actor, { graceMinutes: ctx.body?.graceMinutes ?? 0 }), warning: "Copy the new key now. The old key is revoked (after the grace period, if any)." });
  });
  // Console helpers shared by the single-statement and script endpoints
  const consoleCtx = ctx => {
    requireUser(ctx);
    const p = ownProject(ctx, ctx.params.id);
    if (p.status !== "active") throw new EngineError("Project is disabled", "FORBIDDEN");
    const limits = control.effectiveLimits(ctx.org, p);
    return { p, options: { allowWrite: ROLES.indexOf(ctx.user.role) <= ROLES.indexOf("developer"), beforeTransact: ops => control.checkWriteQuota(p.id, limits, ops) } };
  };
  const summarize = r => (r.rows ? `${r.rowCount} row(s)` : r.affected !== undefined ? `${r.affected} affected` : r.statement);
  route("POST", "/account/projects/:id/query", ctx => {
    const { p, options } = consoleCtx(ctx);
    const sql = ctx.body?.sql;
    const started = Date.now();
    try {
      const result = executeSql(engine, p.id, sql, options);
      control.recordSql(ctx.user.id, p.id, sql, { ok: true, ms: Date.now() - started, summary: summarize(result) });
      if (result.affected !== undefined) control.audit(ctx.actor, "console.write", p.id, { statement: result.statement, affected: result.affected });
      send(ctx.res, 200, result);
    } catch (e) { control.recordSql(ctx.user.id, p.id, sql, { ok: false, ms: Date.now() - started, summary: e.message }); throw e; }
  });
  route("POST", "/account/projects/:id/script", ctx => {
    const { p, options } = consoleCtx(ctx);
    const sql = ctx.body?.sql;
    const started = Date.now();
    const out = executeScript(engine, p.id, sql, { ...options, continueOnError: ctx.body?.continueOnError === true });
    for (const r of out.results) if (!r.skipped) control.recordSql(ctx.user.id, p.id, r.sql, { ok: r.ok, ms: null, summary: r.ok ? summarize(r.result) : r.error.message });
    const writes = out.results.filter(r => r.ok && r.result.affected !== undefined);
    if (writes.length) control.audit(ctx.actor, "console.script", p.id, { statements: out.statements, writes: writes.length, affected: writes.reduce((a, r) => a + r.result.affected, 0) });
    send(ctx.res, 200, { ...out, elapsedMs: Date.now() - started });
  });
  route("GET", "/account/projects/:id/sql/history", ctx => { requireUser(ctx); const p = ownProject(ctx, ctx.params.id); send(ctx.res, 200, { history: control.listSqlHistory(ctx.user.id, p.id, Number(ctx.query.get("limit") || 50)) }); });
  route("GET", "/account/projects/:id/sql/saved", ctx => { requireUser(ctx); const p = ownProject(ctx, ctx.params.id); send(ctx.res, 200, { saved: control.listSaved(ctx.user.id, p.id) }); });
  route("POST", "/account/projects/:id/sql/saved", ctx => { requireUser(ctx); const p = ownProject(ctx, ctx.params.id); send(ctx.res, 201, control.saveQuery(ctx.user.id, p.id, ctx.body?.name, ctx.body?.sql)); });
  route("DELETE", "/account/projects/:id/sql/saved/:sid", ctx => { requireUser(ctx); const p = ownProject(ctx, ctx.params.id); control.deleteSaved(ctx.user.id, p.id, ctx.params.sid); send(ctx.res, 200, { deleted: true }); });

  // ---- AI assistant (SQL console). Every rule is enforced in src/ai.js on the server. ----
  const aiProject = ctx => { requireUser(ctx); const p = ownProject(ctx, ctx.params.id); if (p.status !== "active") throw new EngineError("Project is disabled", "FORBIDDEN"); return p; };
  route("GET", "/account/ai/status", ctx => {
    requireUser(ctx);
    const limits = control.effectiveLimits(ctx.org), used = control.aiUsageToday(ctx.org.id);
    send(ctx.res, 200, { enabled: ai.enabled(), model: ai.enabled() ? config.ai.model : null, orgEnabled: ctx.org.aiEnabled !== false, preferences: control.getAiPrefs(ctx.user.id), usage: { messages: used.messages, limit: limits.aiMessagesPerDay }, canChange: ["owner", "admin", "developer"].includes(ctx.user.role) });
  });
  route("POST", "/account/ai/consent", ctx => { requireUser(ctx); control.setAiConsent(ctx.user.id, ctx.body?.accept === true); send(ctx.res, 200, control.getAiPrefs(ctx.user.id)); });
  route("PUT", "/account/ai/preferences", ctx => { requireUser(ctx); send(ctx.res, 200, control.setAiPrefs(ctx.user.id, ctx.body ?? {})); });
  route("PUT", "/account/ai/organization", ctx => {
    requireUser(ctx, "admin");
    if (typeof ctx.body?.enabled !== "boolean") throw new EngineError("enabled must be true or false", "INVALID");
    control.setOrgFlag(ctx.org.id, "aiEnabled", ctx.body.enabled, ctx.actor);
    send(ctx.res, 200, { enabled: ctx.body.enabled });
  });
  route("GET", "/account/projects/:id/ai/chat", ctx => { const p = aiProject(ctx); send(ctx.res, 200, ai.history(ctx.user, p)); });
  route("POST", "/account/projects/:id/ai/chat", async ctx => { const p = aiProject(ctx); send(ctx.res, 200, await ai.send({ user: ctx.user, org: ctx.org, project: p, message: ctx.body?.message, attachments: ctx.body?.attachments, permission: ctx.body?.permission })); });
  route("POST", "/account/projects/:id/ai/shared-chat", async ctx => { const p = aiProject(ctx); const prefs = control.getAiPrefs(ctx.user.id); if (!prefs.consentAt) throw new EngineError("Please review and accept the AI assistant notice first", "AI_CONSENT_REQUIRED"); if (ctx.org.aiEnabled === false) throw new EngineError("Your organization has switched the AI assistant off", "AI_DISABLED"); const result = await sharedAI({ userId: ctx.user.id, message: ctx.body?.message, history: ctx.body?.history }); send(ctx.res, 200, { ...result, projectId: p.id }); });
  route("POST", "/account/projects/:id/ai/decide", async ctx => { const p = aiProject(ctx); send(ctx.res, 200, await ai.decide({ user: ctx.user, org: ctx.org, project: p, decisions: ctx.body?.decisions })); });
  route("DELETE", "/account/projects/:id/ai/chat", ctx => { const p = aiProject(ctx); ai.clear(ctx.user, p); send(ctx.res, 200, { cleared: true }); });

  // ---- developer data API (x-api-key)
  const bodyObject = ctx => { if (!ctx.body || typeof ctx.body !== "object" || Array.isArray(ctx.body)) throw new EngineError("Request body must be a JSON object", "INVALID"); return ctx.body; };
  const reserved = name => { if (RESERVED.has(name)) throw new EngineError(`"${name}" is a reserved name and cannot be used as a collection via the REST routes`, "INVALID"); };

  route("GET", "/v1/collections", ctx => { const a = dataAuth(ctx, "read", "reads"); send(ctx.res, 200, { collections: engine.listCollections(a.project.id) }); });

  route("POST", "/v1/transactions", ctx => {
    const a = dataAuth(ctx, "write", "writes");
    const input = ctx.body?.operations;
    if (!Array.isArray(input) || !input.length || input.length > 100) throw new EngineError("operations must contain 1-100 items", "INVALID");
    const ops = input.map(item => {
      if (!item || typeof item !== "object") throw new EngineError("Each operation must be an object", "INVALID");
      const collection = String(item.collection ?? "");
      const id = String(item.id ?? crypto.randomUUID());
      if (item.op === "put") return { op: "put", project: a.project.id, collection, id, document: item.document };
      if (item.op === "delete") return { op: "delete", project: a.project.id, collection, id };
      throw new EngineError("Each operation must be put or delete", "INVALID");
    });
    control.checkWriteQuota(a.project.id, a.limits, ops);
    send(ctx.res, 200, engine.transact(ops));
  });

  route("POST", "/v1/query", ctx => {
    const a = dataAuth(ctx, "read", "queries");
    const result = executeSql(engine, a.project.id, ctx.body?.sql, { allowWrite: a.key.scopes.includes("write"), beforeTransact: ops => control.checkWriteQuota(a.project.id, a.limits, ops) });
    send(ctx.res, 200, result);
  });

  route("GET", "/v1/:collection/indexes", ctx => { const a = dataAuth(ctx, "read", "reads"); reserved(ctx.params.collection); send(ctx.res, 200, { indexes: engine.listIndexes(a.project.id, ctx.params.collection) }); });
  route("POST", "/v1/:collection/indexes", ctx => {
    const a = dataAuth(ctx, "write", "writes"); reserved(ctx.params.collection);
    send(ctx.res, 201, engine.createIndex(a.project.id, ctx.params.collection, String(ctx.body?.field ?? ""), { unique: ctx.body?.unique === true }));
  });

  route("GET", "/v1/:collection", ctx => {
    const a = dataAuth(ctx, "read", "reads"); reserved(ctx.params.collection);
    const limit = strongPage(ctx.query.has("limit") ? Number(ctx.query.get("limit")) : 100);
    const offset = Math.max(ctx.query.has("offset") ? Number(ctx.query.get("offset")) : 0, 0);
    let where = {};
    if (ctx.query.get("where")) { try { where = JSON.parse(ctx.query.get("where")); } catch { throw new EngineError("Invalid where filter: not valid JSON", "INVALID"); } }
    send(ctx.res, 200, { data: engine.find(a.project.id, ctx.params.collection, { where, limit, offset: Number.isInteger(offset) ? offset : 0 }) });
  });
  route("POST", "/v1/:collection", ctx => {
    const a = dataAuth(ctx, "write", "writes"); reserved(ctx.params.collection);
    const { _id, ...document } = bodyObject(ctx);
    const id = String(_id ?? crypto.randomUUID());
    control.checkWriteQuota(a.project.id, a.limits, [{ op: "put", collection: ctx.params.collection, id, document }]);
    const saved = engine.put(a.project.id, ctx.params.collection, id, document);
    send(ctx.res, 201, { _id: id, ...saved });
  });
  route("GET", "/v1/:collection/:id", ctx => {
    const a = dataAuth(ctx, "read", "reads"); reserved(ctx.params.collection);
    const doc = engine.get(a.project.id, ctx.params.collection, ctx.params.id);
    if (!doc) throw new EngineError("Document not found", "NOT_FOUND");
    send(ctx.res, 200, { _id: ctx.params.id, ...doc });
  });
  route("PUT", "/v1/:collection/:id", ctx => {
    const a = dataAuth(ctx, "write", "writes"); reserved(ctx.params.collection);
    const { _id, ...document } = bodyObject(ctx);
    control.checkWriteQuota(a.project.id, a.limits, [{ op: "put", collection: ctx.params.collection, id: ctx.params.id, document }]);
    send(ctx.res, 200, { _id: ctx.params.id, ...engine.put(a.project.id, ctx.params.collection, ctx.params.id, document) });
  });
  route("DELETE", "/v1/:collection/:id", ctx => {
    const a = dataAuth(ctx, "write", "writes"); reserved(ctx.params.collection);
    if (!engine.delete(a.project.id, ctx.params.collection, ctx.params.id)) throw new EngineError("Document not found", "NOT_FOUND");
    send(ctx.res, 200, { deleted: true });
  });

  // ---------------------------------------------------------------- static files
  function serveStatic(ctx) {
    let rel = ctx.url.pathname;
    if (rel === "/") rel = "/index.html"; else if (rel === "/portal") rel = "/portal.html";
    let file;
    try { file = path.resolve(PUBLIC_DIR, "." + decodeURIComponent(rel)); } catch { return send(ctx.res, 400, { error: "Bad path" }); }
    if (!file.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(ctx.res, 404, { error: "Not found" });
    send(ctx.res, 200, fs.readFileSync(file), { "Content-Type": MIME[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache" });
  }

  // ---------------------------------------------------------------- dispatcher
  const allowedOrigin = origin => origin && (config.corsOrigins.length === 0 || config.corsOrigins.includes(origin));

  async function handle(req, res) {
    const ip = clientIp(req);
    const startedHr = process.hrtime.bigint();
    if (!config.silent) res.on("finish", () => {
      const path = (req.url || "").split("?")[0];                           // never log query strings (they can hold codes/filters)
      if (path === "/health" || path.startsWith("/assets/")) return;
      console.log(`${new Date().toISOString()} ${ip} ${req.method} ${path} ${res.statusCode} ${Math.round(Number(process.hrtime.bigint() - startedHr) / 1e6)}ms`);
    });
    const origin = req.headers.origin;
    if (allowedOrigin(origin)) { res.setHeader("Access-Control-Allow-Origin", origin); res.setHeader("Vary", "Origin"); }
    if (req.method === "OPTIONS") {
      if (!allowedOrigin(origin)) return send(res, 403, { error: "Origin not allowed" });
      return send(res, 204, "", { "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization, x-api-key, x-barkalmo-sdk", "Access-Control-Max-Age": "600" });
    }
    let ctx = null;
    try {
      let url;
      try { url = new URL(req.url, "http://localhost"); } catch { throw new EngineError("Malformed request URL", "INVALID"); }
      if (!url.pathname.startsWith("/v1/")) ipLimit(ip, "global", 600, 60_000); // /v1 traffic is governed per API key
      let matched = null;
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = r.re.exec(url.pathname);
        if (m) {
          let params;
          try { params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])); } catch { throw new EngineError("Malformed URL encoding", "INVALID"); }
          matched = { r, params };
          break;
        }
      }
      if (!matched) {
        if (req.method === "GET" && !url.pathname.startsWith("/v1/") && !url.pathname.startsWith("/admin/") && !url.pathname.startsWith("/account/") && !url.pathname.startsWith("/auth/")) return serveStatic({ res, url });
        return send(res, 404, { error: "Not found", code: "NOT_FOUND" });
      }
      const body = await readBody(req);
      ctx = { req, res, url, query: url.searchParams, params: matched.params, body, ip };
      await matched.r.handler(ctx);
    } catch (e) {
      if (res.headersSent) { res.end(); return; }
      if (e instanceof EngineError) {
        if (ctx?.auth) control.recordApiError(ctx.auth.project.id, { status: e.status, code: e.code, method: req.method, path: (req.url || "").split("?")[0].replace(/\/[A-Za-z0-9_-]{20,}/g, "/:id").slice(0, 120), message: e.message.slice(0, 200), keyId: ctx.auth.key.id, sdk: ctx.auth.sdk ?? null });
        const headers = e.retryAfter ? { "Retry-After": String(e.retryAfter) } : {};
        return send(res, e.status, { error: e.message, code: e.code, ...(e.details ? { details: e.details } : {}) }, headers);
      }
      if (e?.status === 413) return send(res, 413, { error: e.message, code: "INVALID" });
      console.error("Unhandled error:", e);
      send(res, 500, { error: "Internal server error", code: "INTERNAL" });
    }
  }

  // handle() catches its own errors; this last-resort catch guarantees a bug can never become an unhandled
  // rejection (which would terminate the process on Node >= 15).
  const server = http.createServer((req, res) => {
    handle(req, res).catch(err => {
      console.error("Fatal handler error:", err);
      try { if (!res.headersSent) send(res, 500, { error: "Internal server error", code: "INTERNAL" }); else res.end(); } catch { /* socket already gone */ }
    });
  });
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  // ---------------------------------------------------------------- background jobs
  const timers = [];
  const every = (ms, fn) => { const t = setInterval(() => { try { fn(); } catch (e) { console.error("background job failed:", e.message); } }, ms); t.unref(); timers.push(t); };
  let backupInFlight = null;
  const runCloudBackup = () => {
    if (!backupStore) return Promise.resolve(null);
    if (backupInFlight) return backupInFlight;
    backupInFlight = backupStore.uploadSnapshot(engine)
      .then(result => { log(`[cloud-backup] uploaded ${result.snapshotId} lsn=${result.lsn} bytes=${result.bytes}`); return result; })
      .catch(error => { backupStore.lastError = error.message; log(`[cloud-backup] failed: ${error.message}`); throw error; })
      .finally(() => { backupInFlight = null; });
    return backupInFlight;
  };
  every(30_000, () => control.flushUsage());
  every(600_000, () => { control.sweepTokens(); control.sweepRetention(); });
  every(60_000, () => { control.processMailQueue().catch(e => log(`[mail] queue run failed: ${e.message}`)); });
  every(60_000, () => { if (!engine.readOnlyReason) engine.checkpoint(); control.sweepRateWindows(); const t = Date.now(); for (const [k, w] of ipWindows) if (t - w.start > 2 * w.windowMs) ipWindows.delete(k); });
  if (backupStore && config.supabaseBackup.intervalMinutes > 0) {
    // Back up promptly after boot and then on a short cadence while the free instance is awake.
    runCloudBackup().catch(() => {});
    every(config.supabaseBackup.intervalMinutes * 60_000, () => { runCloudBackup().catch(() => {}); });
  }
  if (config.autoSnapshotMinutes > 0) {
    every(config.autoSnapshotMinutes * 60_000, () => {
      const r = engine.compact({ dryRun: false, prune: config.autoPrune, retainSnapshots: config.snapshotRetention || 3 });
      log(`[auto-snapshot] lsn=${r.snapshot.lsn} pruned_segments=${r.segments.deleted.length}`);
    });
  }

  return {
    server, engine, control, config, mailer, oauth, ai,
    listen: (port = config.port) => new Promise(resolve => server.listen(port, "0.0.0.0", () => { log(`Barkalmo DB ${ENGINE_VERSION} listening on 0.0.0.0:${server.address().port}`); log(`Data directory: ${config.dataDir}`); resolve(server.address().port); })),
    // graceful: stop accepting, let in-flight requests finish (up to 8 s), then close everything and flush state
    stop: () => new Promise(resolve => {
      timers.forEach(clearInterval);
      let done = false;
      const finish = async () => {
        if (done) return; done = true; clearTimeout(force);
        try {
          control.flushUsage();
          if (backupInFlight) await backupInFlight.catch(() => {});
          if (backupStore) await runCloudBackup().catch(() => {});
        } finally { engine.close(); resolve(); }
      };
      const force = setTimeout(() => { server.closeAllConnections?.(); }, 8000);
      server.close(finish);
      server.closeIdleConnections?.();
    })
  };
}

// ---------------------------------------------------------------- entry point
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.on("unhandledRejection", e => console.error("Unhandled rejection (continuing):", e));
  let app;
  try {
    const startupConfig = loadConfig(process.env);
    if (startupConfig.supabaseBackup?.url && startupConfig.supabaseBackup?.serviceRoleKey) {
      const restored = await restoreLatestBackup(startupConfig.supabaseBackup, startupConfig.dataDir);
      if (restored.restored) console.log(`[cloud-restore] restored ${restored.snapshotId} lsn=${restored.lsn} documents=${restored.result.documents}`);
      else console.log(`[cloud-restore] skipped: ${restored.reason}`);
    }
    app = createApp(startupConfig);
    await app.listen();
  } catch (e) {
    console.error(`Startup failed: ${e.message}`);
    if (e.code === "LEGACY_DATA_DIR") console.error("Hint: see MIGRATION-v0.2-to-v0.3.md (the v0.2 data was NOT modified).");
    process.exit(1);
  }
  let stopping = false;
  const shutdown = async signal => {
    if (stopping) return; stopping = true;
    console.log(`${signal} received: flushing usage, checkpointing indexes and closing the engine...`);
    await app.stop();
    process.exit(0);
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}
