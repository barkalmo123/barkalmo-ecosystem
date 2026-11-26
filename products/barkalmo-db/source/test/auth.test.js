import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { createApp } from "../src/server.js";
import { startMockProvider, browserOAuth } from "./helpers/mock-oauth.js";

const ADMIN = { email: "admin@barkalmo.test", password: "AdminPassword-12345" };
const PW = "correct-horse-battery";
const sha = v => crypto.createHash("sha256").update(v).digest("hex");

async function boot(extra = {}, { withProvider = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bdb-auth-"));
  const mock = withProvider ? await startMockProvider() : null;
  const app = createApp({
    dataDir: dir, jwtSecret: "j".repeat(40), adminEmail: ADMIN.email, adminPassword: ADMIN.password, silent: true, minFreeBytes: 0,
    mail: { transport: "memory", from: "Barkalmo DB <no-reply@barkalmo.test>" }, requireEmailConfirmation: true,
    ...(mock ? { oauth: mock.credentials, oauthEndpoints: mock.endpoints, allowInsecureOauthEndpoints: true } : {}), ...extra
  });
  const port = await app.listen(0);
  const base = `http://127.0.0.1:${port}`;
  app.config.publicUrl = base;
  async function req(method, url, { token, body, headers = {} } = {}) {
    const h = { ...headers }; if (token) h.Authorization = `Bearer ${token}`; if (body !== undefined) h["Content-Type"] = "application/json";
    const res = await fetch(base + url, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, body: json, headers: res.headers };
  }
  const outbox = () => app.mailer.outbox;
  const tokenFromMail = (m, kind) => new RegExp(`#/${kind}/([A-Za-z0-9_-]+)`).exec(m.text)[1];
  const adminToken = async () => (await req("POST", "/admin/login", { body: ADMIN })).body.token;
  const exchange = async loc => { const code = /#\/oauth\/(.+)$/.exec(loc)?.[1]; return req("POST", "/auth/exchange", { body: { code } }); };
  return { app, mock, req, base, dir, outbox, tokenFromMail, adminToken, exchange, stop: async () => { await app.stop(); await mock?.close(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test("email signup: confirmation is required before the first sign-in; link is single-use", async () => {
  const t = await boot();
  try {
    const r = await t.req("POST", "/auth/register", { body: { email: "Amina@Example.com", password: PW, orgName: "Amina Ltd" } });
    assert.equal(r.status, 201);
    assert.equal(r.body.emailConfirmationRequired, true); assert.equal(r.body.emailSent, true); assert.equal(r.body.token, undefined);   // no auto sign-in
    assert.match(r.body.message, /confirmation email/);
    assert.equal(t.outbox().length, 1);
    const mail = t.outbox()[0];
    assert.equal(mail.to, "amina@example.com"); assert.match(mail.subject, /Confirm/);
    assert.ok(mail.text.includes(`${t.base}/portal#/confirm/`)); assert.ok(mail.html.includes("Confirm email address"));
    // sign-in is refused until confirmed, but only after the password was proven (no account enumeration)
    const blocked = await t.req("POST", "/auth/login", { body: { email: "amina@example.com", password: PW } });
    assert.equal(blocked.status, 403); assert.equal(blocked.body.code, "EMAIL_NOT_VERIFIED");
    assert.equal((await t.req("POST", "/auth/login", { body: { email: "amina@example.com", password: "wrong-wrong-wrong" } })).status, 401);
    assert.equal((await t.req("POST", "/auth/login", { body: { email: "nobody@example.com", password: PW } })).status, 401);
    // confirm
    const token = t.tokenFromMail(mail, "confirm");
    assert.equal((await t.req("POST", "/auth/confirm", { body: { token: "garbage-garbage-garbage-1" } })).status, 400);
    const ok = await t.req("POST", "/auth/confirm", { body: { token } });
    assert.equal(ok.status, 200); assert.equal(ok.body.confirmed, true);
    const login = await t.req("POST", "/auth/login", { body: { email: "amina@example.com", password: PW } });
    assert.equal(login.status, 200);
    assert.equal(login.body.user.emailVerified, true); assert.equal(login.body.user.passwordHash, undefined);
    assert.equal((await t.req("POST", "/auth/confirm", { body: { token } })).body.alreadyConfirmed, true);          // clicking twice is harmless
    // the token is stored only as a hash
    assert.equal(t.app.engine.get("_sys", "tokens", token), null);
    assert.ok(t.app.engine.get("_sys", "tokens", sha(token)));
  } finally { await t.stop(); }
});

test("expired confirmation links are rejected and a new one can be requested; resend never reveals which addresses exist", async () => {
  const t = await boot();
  try {
    await t.req("POST", "/auth/register", { body: { email: "late@example.com", password: PW, orgName: "Late Co" } });
    const token = t.tokenFromMail(t.outbox()[0], "confirm");
    const rec = t.app.engine.get("_sys", "tokens", sha(token));
    t.app.engine.put("_sys", "tokens", sha(token), { ...rec, expiresAt: new Date(Date.now() - 1000).toISOString() });
    const expired = await t.req("POST", "/auth/confirm", { body: { token } });
    assert.equal(expired.status, 400); assert.match(expired.body.error, /expired/);
    // resend: unknown address -> same generic answer, no email
    const generic = (await t.req("POST", "/auth/resend-confirmation", { body: { email: "ghost@example.com" } })).body.message;
    assert.equal(t.outbox().length, 1);
    const real = await t.req("POST", "/auth/resend-confirmation", { body: { email: "late@example.com" } });
    assert.equal(real.body.message, generic); assert.equal(t.outbox().length, 2);
    assert.equal((await t.req("POST", "/auth/confirm", { body: { token: t.tokenFromMail(t.outbox()[1], "confirm") } })).status, 200);
    // an already-confirmed address gets no further email
    await t.req("POST", "/auth/resend-confirmation", { body: { email: "late@example.com" } });
    assert.equal(t.outbox().length, 2);
  } finally { await t.stop(); }
});

test("email requests are throttled per account and per IP", async () => {
  const t = await boot();
  try {
    await t.req("POST", "/auth/register", { body: { email: "spam@example.com", password: PW, orgName: "Spam Co" } });      // 1 mail
    for (let i = 0; i < 4; i++) assert.equal((await t.req("POST", "/auth/resend-confirmation", { body: { email: "spam@example.com" } })).status, 200);
    assert.equal(t.outbox().length, 5);
    // 5th request: the per-account cap (5 emails / hour) silently stops further mail but the answer stays generic
    assert.equal((await t.req("POST", "/auth/resend-confirmation", { body: { email: "spam@example.com" } })).status, 200);
    assert.equal(t.outbox().length, 5);
    // 6th request from the same IP is refused outright
    assert.equal((await t.req("POST", "/auth/resend-confirmation", { body: { email: "spam@example.com" } })).status, 429);
  } finally { await t.stop(); }
});

test("a mail outage does not lose the account: registration succeeds, the user is told, and can resend later", async () => {
  const t = await boot();
  try {
    const real = t.app.mailer.send;
    t.app.mailer.send = async () => { throw new Error("smtp down"); };
    const r = await t.req("POST", "/auth/register", { body: { email: "outage@example.com", password: PW, orgName: "Outage Co" } });
    assert.equal(r.status, 201); assert.equal(r.body.emailSent, false); assert.match(r.body.message, /could not send/);
    t.app.mailer.send = real;
    await t.req("POST", "/auth/resend-confirmation", { body: { email: "outage@example.com" } });
    assert.equal(t.outbox().length, 1);
    assert.equal((await t.req("POST", "/auth/confirm", { body: { token: t.tokenFromMail(t.outbox()[0], "confirm") } })).status, 200);
    const a = await t.adminToken();
    assert.ok((await t.req("GET", "/admin/audit", { token: a })).body.events.some(e => e.action === "email.send_failed"));
  } finally { await t.stop(); }
});

test("forgot / reset password: single-use, invalidates old password and sessions, confirms the mailbox", async () => {
  const t = await boot({ registrationMode: "open" });
  try {
    await t.req("POST", "/auth/register", { body: { email: "reset@example.com", password: PW, orgName: "Reset Co" } });
    await t.req("POST", "/auth/confirm", { body: { token: t.tokenFromMail(t.outbox()[0], "confirm") } });
    const session = (await t.req("POST", "/auth/login", { body: { email: "reset@example.com", password: PW } })).body.token;
    assert.equal((await t.req("GET", "/account/me", { token: session })).status, 200);
    const before = t.outbox().length;
    assert.equal((await t.req("POST", "/auth/forgot", { body: { email: "ghost@example.com" } })).status, 200);
    assert.equal(t.outbox().length, before);                                                   // no mail, same answer
    await t.req("POST", "/auth/forgot", { body: { email: "reset@example.com" } });
    const mail = t.outbox().at(-1); assert.match(mail.subject, /Reset/);
    const token = t.tokenFromMail(mail, "reset");
    assert.equal((await t.req("POST", "/auth/reset", { body: { token, newPassword: "short" } })).status, 400);        // weak password does not burn the token
    assert.equal((await t.req("POST", "/auth/reset", { body: { token: t.tokenFromMail(t.outbox()[0], "confirm"), newPassword: "another-long-password" } })).status, 400); // a confirm token is not a reset token
    assert.equal((await t.req("POST", "/auth/reset", { body: { token, newPassword: "another-long-password" } })).status, 200);
    assert.equal((await t.req("POST", "/auth/reset", { body: { token, newPassword: "yet-another-password-1" } })).status, 400);   // single use
    assert.equal((await t.req("POST", "/auth/login", { body: { email: "reset@example.com", password: PW } })).status, 401);
    assert.equal((await t.req("POST", "/auth/login", { body: { email: "reset@example.com", password: "another-long-password" } })).status, 200);
    assert.equal((await t.req("GET", "/account/me", { token: session })).status, 401);          // the old session died with the old password
  } finally { await t.stop(); }
});

test("reset on an unconfirmed account also confirms it (the user proved the mailbox)", async () => {
  const t = await boot();
  try {
    await t.req("POST", "/auth/register", { body: { email: "r2@example.com", password: PW, orgName: "R2 Co" } });
    await t.req("POST", "/auth/forgot", { body: { email: "r2@example.com" } });
    const tok = t.tokenFromMail(t.outbox().at(-1), "reset");
    await t.req("POST", "/auth/reset", { body: { token: tok, newPassword: "fresh-password-123" } });
    assert.equal((await t.req("POST", "/auth/login", { body: { email: "r2@example.com", password: "fresh-password-123" } })).status, 200);
  } finally { await t.stop(); }
});

test("team members must confirm their email too; an admin can mark an address confirmed when email cannot be delivered", async () => {
  const t = await boot({ registrationMode: "open" });
  try {
    await t.req("POST", "/auth/register", { body: { email: "owner@org.test", password: PW, orgName: "Org" } });
    await t.req("POST", "/auth/confirm", { body: { token: t.tokenFromMail(t.outbox()[0], "confirm") } });
    const owner = (await t.req("POST", "/auth/login", { body: { email: "owner@org.test", password: PW } })).body.token;
    const m = await t.req("POST", "/account/members", { token: owner, body: { email: "dev@org.test", password: PW, role: "developer" } });
    assert.equal(m.status, 201); assert.equal(m.body.member.emailSent, true);
    assert.equal(t.outbox().at(-1).to, "dev@org.test");
    assert.equal((await t.req("POST", "/auth/login", { body: { email: "dev@org.test", password: PW } })).body.code, "EMAIL_NOT_VERIFIED");
    const a = await t.adminToken();
    assert.equal((await t.req("POST", `/admin/users/${m.body.member.id}/verify-email`, { token: owner })).status, 403);
    assert.equal((await t.req("POST", `/admin/users/${m.body.member.id}/verify-email`, { token: a })).status, 200);
    assert.equal((await t.req("POST", "/auth/login", { body: { email: "dev@org.test", password: PW } })).status, 200);
  } finally { await t.stop(); }
});

test("REQUIRE_EMAIL_CONFIRMATION=false keeps the old behaviour (accounts usable immediately, no mail)", async () => {
  const t = await boot({ requireEmailConfirmation: false });
  try {
    const r = await t.req("POST", "/auth/register", { body: { email: "now@example.com", password: PW, orgName: "Now Co" } });
    assert.equal(r.body.emailConfirmationRequired, false); assert.equal(t.outbox().length, 0);
    assert.equal((await t.req("POST", "/auth/login", { body: { email: "now@example.com", password: PW } })).status, 200);
  } finally { await t.stop(); }
});

// ----------------------------------------------------------------------------------------------- OAuth
test("Google sign-up: PKCE/state/nonce flow creates a confirmed, password-less account and a working session", async () => {
  const t = await boot({ registrationMode: "approval" }, { withProvider: true });
  try {
    assert.deepEqual((await t.req("GET", "/auth/providers")).body.providers.map(p => p.id).sort(), ["github", "google"]);
    assert.ok(!JSON.stringify((await t.req("GET", "/auth/providers")).body).includes("g-secret"));
    const r = await browserOAuth(t.base, "google", { org: "My Shop" });
    assert.match(r.setCookie, /bdb_oauth=.+HttpOnly.+SameSite=Lax/);
    assert.match(r.clearedCookie, /Max-Age=0/);
    const u = new URL(r.startLocation);
    assert.equal(u.searchParams.get("code_challenge_method"), "S256"); assert.equal(u.searchParams.get("scope"), "openid email profile");
    assert.equal(u.searchParams.get("redirect_uri"), `${t.base}/auth/google/callback`);
    assert.match(r.location, /^\/portal#\/oauth\/[A-Za-z0-9_-]+$/);
    assert.ok(!r.location.includes("eyJ"), "the redirect must not carry a session token");
    const ex = await t.exchange(r.location);
    assert.equal(ex.status, 200);
    const me = await t.req("GET", "/account/me", { token: ex.body.token });
    assert.equal(me.body.user.email, "amina@example.com"); assert.equal(me.body.user.emailVerified, true);
    assert.equal(me.body.user.google, true); assert.equal(me.body.user.hasPassword, false); assert.equal(me.body.user.googleSub, undefined);
    assert.equal(me.body.org.name, "My Shop"); assert.equal(me.body.org.status, "pending");                         // still subject to admin approval
    assert.equal((await t.exchange(r.location)).status, 401);                                                        // one-time code
    // the provider saw a real code_verifier and client secret (the mock rejects the exchange otherwise)
    assert.ok(t.mock.seen.tokenRequests[0].code_verifier.length >= 43); assert.equal(t.mock.seen.tokenRequests[0].client_secret, "g-secret");
    // signing in again finds the same account (matched by the Google subject, not by creating another org)
    const again = await browserOAuth(t.base, "google");
    assert.equal((await t.req("GET", "/account/me", { token: (await t.exchange(again.location)).body.token })).body.user.id, me.body.user.id);
    assert.equal(t.app.control.listOrgs().length, 1);
    // a Google-only account cannot use password sign-in
    assert.equal((await t.req("POST", "/auth/login", { body: { email: "amina@example.com", password: PW } })).status, 401);
  } finally { await t.stop(); }
});

test("Google sign-in links to an existing confirmed password account (same user, password keeps working)", async () => {
  const t = await boot({ registrationMode: "open" }, { withProvider: true });
  try {
    await t.req("POST", "/auth/register", { body: { email: "amina@example.com", password: PW, orgName: "Amina Co" } });
    await t.req("POST", "/auth/confirm", { body: { token: t.tokenFromMail(t.outbox()[0], "confirm") } });
    const id = (await t.req("POST", "/auth/login", { body: { email: "amina@example.com", password: PW } })).body.user.id;
    const ex = await t.exchange((await browserOAuth(t.base, "google")).location);
    const me = (await t.req("GET", "/account/me", { token: ex.body.token })).body;
    assert.equal(me.user.id, id); assert.equal(me.user.google, true); assert.equal(me.user.hasPassword, true);
    assert.equal((await t.req("POST", "/auth/login", { body: { email: "amina@example.com", password: PW } })).status, 200);
    assert.equal(t.app.control.listOrgs().length, 1);
  } finally { await t.stop(); }
});

test("account-takeover defence: a pre-registered UNCONFIRMED password account loses its password when the real owner signs in with Google", async () => {
  const t = await boot({ registrationMode: "open" }, { withProvider: true });
  try {
    // attacker registers the victim's address with a password they know, but can never confirm it
    await t.req("POST", "/auth/register", { body: { email: "amina@example.com", password: "attackers-password-1", orgName: "Evil Co" } });
    assert.equal((await t.req("POST", "/auth/login", { body: { email: "amina@example.com", password: "attackers-password-1" } })).body.code, "EMAIL_NOT_VERIFIED");
    // the victim later signs in with Google using that address
    const ex = await t.exchange((await browserOAuth(t.base, "google")).location);
    assert.equal(ex.status, 200);
    assert.equal((await t.req("POST", "/auth/login", { body: { email: "amina@example.com", password: "attackers-password-1" } })).status, 401);   // attacker locked out
    const me = (await t.req("GET", "/account/me", { token: ex.body.token })).body;
    assert.equal(me.user.emailVerified, true); assert.equal(me.user.hasPassword, false);
    const a = await t.adminToken();
    assert.ok((await t.req("GET", "/admin/audit", { token: a })).body.events.some(e => e.action === "account.provider_linked" && e.detail?.passwordDiscarded === true));
    // the victim can set their own password through the reset flow
    await t.req("POST", "/auth/forgot", { body: { email: "amina@example.com" } });
    assert.equal((await t.req("POST", "/auth/reset", { body: { token: t.tokenFromMail(t.outbox().at(-1), "reset"), newPassword: "victims-new-password-1" } })).status, 200);
    assert.equal((await t.req("POST", "/auth/login", { body: { email: "amina@example.com", password: "victims-new-password-1" } })).status, 200);
  } finally { await t.stop(); }
});

test("OAuth security: missing/forged/replayed state, denial, unverified email, nonce/audience/issuer/expiry problems are all rejected", async () => {
  const t = await boot({ registrationMode: "open" }, { withProvider: true });
  const errorOf = r => /oauth-error\/(\w+)/.exec(r.location ?? "")?.[1];
  try {
    assert.equal(errorOf(await browserOAuth(t.base, "google", { skipCookie: true })), "state");                       // callback without the browser cookie (login CSRF)
    assert.equal(errorOf(await browserOAuth(t.base, "google", { cookie: "bdb_oauth=forged" })), "state");
    const replay = await browserOAuth(t.base, "google", { replay: true });
    assert.match(replay.location, /#\/oauth\//); assert.equal(/oauth-error\/(\w+)/.exec(replay.replayLocation)[1], "state");      // state is single-use
    const orgsBefore = t.app.control.listOrgs().length;                                                                // the legitimate first call above created the account
    t.mock.breakState = true; assert.equal(errorOf(await browserOAuth(t.base, "google")), "state"); t.mock.breakState = false;
    t.mock.deny = true; assert.equal(errorOf(await browserOAuth(t.base, "google")), "denied"); t.mock.deny = false;
    t.mock.google.email_verified = false; assert.equal(errorOf(await browserOAuth(t.base, "google")), "email_unverified"); t.mock.google.email_verified = true;
    t.mock.badNonce = true; assert.equal(errorOf(await browserOAuth(t.base, "google")), "state"); t.mock.badNonce = false;
    t.mock.badAud = true; assert.equal(errorOf(await browserOAuth(t.base, "google")), "provider"); t.mock.badAud = false;
    t.mock.badIssuer = true; assert.equal(errorOf(await browserOAuth(t.base, "google")), "provider"); t.mock.badIssuer = false;
    t.mock.expired = true; assert.equal(errorOf(await browserOAuth(t.base, "google")), "provider"); t.mock.expired = false;
    assert.equal(t.app.control.listOrgs().length, orgsBefore, "no account may be created by any failed attempt");
    assert.match((await browserOAuth(t.base, "google")).location, /#\/oauth\//);                                       // and the happy path still works
    // exchange codes: unknown and expired
    assert.equal((await t.req("POST", "/auth/exchange", { body: { code: "nope" } })).status, 401);
    const r = await browserOAuth(t.base, "google");
    for (const rec of t.app.oauth.exchanges.values()) rec.exp = Date.now() - 1;
    assert.equal((await t.exchange(r.location)).status, 401);
    // unknown / unconfigured providers
    assert.equal((await fetch(`${t.base}/auth/facebook/start`, { redirect: "manual" })).status, 404);
  } finally { await t.stop(); }
});

test("OAuth respects registration mode and organization suspension", async () => {
  const t = await boot({ registrationMode: "closed" }, { withProvider: true });
  try {
    const denied = await browserOAuth(t.base, "google");
    assert.match(denied.location, /oauth-error\/closed/);
    assert.equal(t.app.control.listOrgs().length, 0);
  } finally { await t.stop(); }
  const t2 = await boot({ registrationMode: "open" }, { withProvider: true });
  try {
    const ex = await t2.exchange((await browserOAuth(t2.base, "google")).location);
    assert.equal(ex.status, 200);
    const a = await t2.adminToken();
    const org = t2.app.control.listOrgs()[0];
    await t2.req("POST", `/admin/orgs/${org.id}/status`, { token: a, body: { status: "suspended" } });
    assert.match((await browserOAuth(t2.base, "google")).location, /oauth-error\/suspended/);
  } finally { await t2.stop(); }
});

test("GitHub sign-in: uses the verified primary email; accounts without a verified email are refused", async () => {
  const t = await boot({ registrationMode: "open" }, { withProvider: true });
  try {
    t.mock.github.emails = [{ email: "old@example.com", primary: false, verified: true }, { email: "unverified@example.com", primary: true, verified: false }, { email: "gh@example.com", primary: false, verified: true }];
    const ex = await t.exchange((await browserOAuth(t.base, "github", { org: "GH Co" })).location);
    assert.equal(ex.status, 200);
    const me = (await t.req("GET", "/account/me", { token: ex.body.token })).body;
    assert.equal(me.user.email, "old@example.com"); assert.equal(me.user.github, true); assert.equal(me.user.emailVerified, true); assert.equal(me.org.name, "GH Co");
    t.mock.github.user = { id: 777, login: "noemail" }; t.mock.github.emails = [{ email: "x@example.com", primary: true, verified: false }];
    assert.match((await browserOAuth(t.base, "github")).location, /oauth-error\/email_unverified/);
    assert.equal(t.mock.seen.tokenRequests.at(-1).code_verifier.length >= 43, true);
  } finally { await t.stop(); }
});

test("unconfigured providers are hidden and refuse to start; startup refuses unsafe production mail/OAuth configuration", async () => {
  const t = await boot();
  try {
    assert.deepEqual((await t.req("GET", "/auth/providers")).body.providers, []);
    assert.match((await fetch(`${t.base}/auth/google/start`, { redirect: "manual" })).headers.get("location"), /oauth-error\/unavailable/);
  } finally { await t.stop(); }
  const base = { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), "bdb-cfg-")), jwtSecret: "j".repeat(40), adminEmail: ADMIN.email, adminPassword: ADMIN.password, silent: true };
  try {
    assert.throws(() => createApp({ ...base, production: true, publicUrl: "https://db.example.com", mail: { transport: "console", from: "x <a@b.co>" } }), /Email confirmation is required but MAIL_TRANSPORT is 'console'/);
    assert.throws(() => createApp({ ...base, production: true, publicUrl: "", mail: { transport: "smtp", from: "x <a@b.co>", smtp: { host: "h" } } }), /PUBLIC_URL/);
    assert.throws(() => createApp({ ...base, production: true, publicUrl: "https://db.example.com", mail: { transport: "smtp", from: "Barkalmo DB <no-reply@localhost.localdomain>", smtp: { host: "h" } } }), /MAIL_FROM/);
    assert.throws(() => createApp({ ...base, mail: { transport: "smtp", from: "x <a@b.co>", smtp: {} } }), /SMTP_HOST/);
    assert.throws(() => createApp({ ...base, oauth: { google: { clientId: "only-id" } }, mail: { transport: "memory" } }), /CLIENT_ID and GOOGLE_CLIENT_SECRET must be set together/);
    // a safe production configuration is accepted
    const ok = createApp({ ...base, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), "bdb-cfg-")), production: true, publicUrl: "https://db.example.com", mail: { transport: "resend", from: "Barkalmo DB <no-reply@db.example.com>", resend: { apiKey: "re_x" } } });
    await ok.stop();
  } finally { /* temp dirs are tiny and OS-cleaned */ }
});
