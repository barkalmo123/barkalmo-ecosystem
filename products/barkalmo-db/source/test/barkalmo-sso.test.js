import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createApp } from "../src/server.js";
import { startMockProvider, browserOAuth } from "./helpers/mock-oauth.js";

const PW = "correct-horse-battery";
const MB = 1048576;
const ADMIN = { email: "admin@barkalmo.test", password: "AdminPassword-12345" };

async function boot(mock, { barkalmo = "explicit", extra = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bdb-sso-"));
  const creds = barkalmo === "explicit" ? { ...mock.barkalmoCredentials, ...mock.barkalmoExplicit } : { ...mock.barkalmoCredentials, issuer: mock.barkalmoIssuer };
  const app = createApp({ dataDir: dir, jwtSecret: "j".repeat(40), adminEmail: ADMIN.email, adminPassword: ADMIN.password, silent: true, minFreeBytes: 0, registrationMode: "open",
    requireEmailConfirmation: true, mail: { transport: "memory" }, oauth: { ...mock.credentials, barkalmo: creds }, oauthEndpoints: { ...mock.endpoints }, allowInsecureOauthEndpoints: true, ...extra });
  const port = await app.listen(0); const base = `http://127.0.0.1:${port}`; app.config.publicUrl = base;
  const req = async (method, url, { token, body } = {}) => { const r = await fetch(base + url, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => null), headers: r.headers }; };
  const exchange = async loc => (await req("POST", "/auth/exchange", { body: { code: /#\/oauth\/(.+)$/.exec(loc)?.[1] } }));
  return { app, req, base, dir, exchange, stop: async () => { await app.stop(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test("Barkalmo Digital Platform sign-up: creates a confirmed account whose organization gets the member perk (free storage)", async () => {
  const mock = await startMockProvider(); const t = await boot(mock);
  try {
    const providers = (await t.req("GET", "/auth/providers")).body;
    assert.deepEqual(providers.providers.map(p => p.id).sort(), ["barkalmo", "github", "google"]);
    assert.equal(providers.providers.find(p => p.id === "barkalmo").label, "Barkalmo Digital Platform");
    assert.equal(providers.member.offer.maxStorageBytes, 500 * MB);
    const r = await browserOAuth(t.base, "barkalmo", { org: "Amina Studio" });
    assert.match(r.startLocation, /code_challenge_method=S256/); assert.match(r.startLocation, /nonce=/);
    assert.match(r.location, /#\/oauth\//);
    const ex = await t.exchange(r.location); assert.equal(ex.status, 200);
    const me = (await t.req("GET", "/account/me", { token: ex.body.token })).body;
    assert.equal(me.user.barkalmo, true); assert.equal(me.user.emailVerified, true); assert.equal(me.user.hasPassword, false);
    assert.equal(me.member.isMember, true); assert.equal(me.member.courses, 0);
    assert.equal(me.limits.maxStorageBytes, 500 * MB);                                  // free tier for everyone else is 100 MB
    assert.equal(me.limits.maxDocuments, 250_000); assert.equal(me.org.name, "Amina Studio");
    assert.equal(me.member.coursesUrl, "https://barkalmo.co.ke");
    // signing in again finds the same account
    const again = await t.exchange((await browserOAuth(t.base, "barkalmo")).location);
    assert.equal((await t.req("GET", "/account/me", { token: again.body.token })).body.user.id, me.user.id);
    assert.equal(t.app.control.listOrgs().length, 1);
    // everyone else keeps the standard free tier
    await t.req("POST", "/auth/register", { body: { email: "plain@example.com", password: PW, orgName: "Plain Co" } });
    await t.req("POST", "/auth/confirm", { body: { token: /#\/confirm\/([\w-]+)/.exec(t.app.mailer.outbox.at(-1).text)[1] } });
    const plain = (await t.req("POST", "/auth/login", { body: { email: "plain@example.com", password: PW } })).body.token;
    const plainMe = (await t.req("GET", "/account/me", { token: plain })).body;
    assert.equal(plainMe.limits.maxStorageBytes, 100 * MB); assert.equal(plainMe.member.isMember, false);
  } finally { await t.stop(); await mock.close(); }
});

test("enrolled courses add bonus storage (capped); the count refreshes on every sign-in; admin overrides still win", async () => {
  const mock = await startMockProvider(); const t = await boot(mock);
  try {
    const login = async () => (await t.exchange((await browserOAuth(t.base, "barkalmo")).location)).body.token;
    mock.barkalmo.courses = 3;
    let me = (await t.req("GET", "/account/me", { token: await login() })).body;
    assert.equal(me.member.courses, 3); assert.equal(me.limits.maxStorageBytes, 500 * MB + 150 * MB);
    mock.barkalmo.courses = ["a", "b"];                                                 // an array of enrollments also works
    me = (await t.req("GET", "/account/me", { token: await login() })).body; assert.equal(me.member.courses, 2);
    mock.barkalmo.courses = 40;                                                         // capped at +250 MB
    me = (await t.req("GET", "/account/me", { token: await login() })).body; assert.equal(me.limits.maxStorageBytes, 750 * MB);
    // an admin-set limit overrides the perk
    t.app.control.setOrgLimits(me.org.id, { maxStorageBytes: 10 * MB }, { type: "test" });
    assert.equal((await t.req("GET", "/account/me", { token: await login() })).body.limits.maxStorageBytes, 10 * MB);
  } finally { await t.stop(); await mock.close(); }
});

test("an existing email/password user can connect their Barkalmo account and unlock the perk; conflicts are refused", async () => {
  const mock = await startMockProvider(); const t = await boot(mock);
  try {
    const user = async email => { await t.req("POST", "/auth/register", { body: { email, password: PW, orgName: "Org " + email } }); await t.req("POST", "/auth/confirm", { body: { token: /#\/confirm\/([\w-]+)/.exec(t.app.mailer.outbox.at(-1).text)[1] } }); return (await t.req("POST", "/auth/login", { body: { email, password: PW } })).body.token; };
    const a = await user("alice@example.com");
    assert.equal((await t.req("POST", "/account/providers/barkalmo/link")).status, 401);
    const linkStart = await t.req("POST", "/account/providers/barkalmo/link", { token: a });
    assert.equal(linkStart.status, 200); assert.match(linkStart.body.url, /\/barkalmo\/authorize/);
    const cookie = linkStart.headers.getSetCookie()[0].split(";")[0];
    const done = async (startUrl, cookieHeader) => { const authz = await fetch(startUrl, { redirect: "manual" }); const cb = await fetch(authz.headers.get("location"), { redirect: "manual", headers: { Cookie: cookieHeader } }); return cb.headers.get("location"); };
    mock.barkalmo.email = "someone-else@example.com"; mock.barkalmo.courses = 1;           // a different email is fine when linking while signed in
    assert.equal(await done(linkStart.body.url, cookie), "/portal#/linked/barkalmo");
    const me = (await t.req("GET", "/account/me", { token: a })).body;
    assert.equal(me.user.barkalmo, true); assert.equal(me.member.isMember, true); assert.equal(me.limits.maxStorageBytes, 550 * MB);
    assert.equal(me.user.email, "alice@example.com");
    // a second user cannot connect the same platform account
    const b = await user("bob@example.com");
    const l2 = await t.req("POST", "/account/providers/barkalmo/link", { token: b });
    assert.match(await done(l2.body.url, l2.headers.getSetCookie()[0].split(";")[0]), /oauth-error\/conflict/);
    assert.equal((await t.req("GET", "/account/me", { token: b })).body.member.isMember, false);
    // team members do not grant their organization the perk (only the owner's link does)
    await t.req("POST", "/account/members", { token: b, body: { email: "dev@example.com", password: PW, role: "developer" } });
    t.app.control.adminMarkEmailVerified(t.app.engine.find("_sys", "users", { where: { email: "dev@example.com" } })[0]._id, { type: "test" });
    const dev = (await t.req("POST", "/auth/login", { body: { email: "dev@example.com", password: PW } })).body.token;
    mock.barkalmo.sub = "b-sub-dev";
    const l3 = await t.req("POST", "/account/providers/barkalmo/link", { token: dev });
    assert.equal(await done(l3.body.url, l3.headers.getSetCookie()[0].split(";")[0]), "/portal#/linked/barkalmo");
    assert.equal((await t.req("GET", "/account/me", { token: b })).body.member.isMember, false);
    // Google/GitHub can be connected the same way
    const g = await t.req("POST", "/account/providers/google/link", { token: a });
    assert.equal(g.status, 200); assert.match(g.body.url, /\/google\/authorize/);
  } finally { await t.stop(); await mock.close(); }
});

test("platform emails must be verified (unless explicitly trusted); OIDC discovery works; bad tokens are refused", async () => {
  const mock = await startMockProvider(); let t = await boot(mock);
  const err = r => /oauth-error\/(\w+)/.exec(r.location ?? "")?.[1];
  try {
    mock.barkalmo.email_verified = false;
    assert.equal(err(await browserOAuth(t.base, "barkalmo")), "email_unverified");
    mock.barkalmo.email_verified = true; mock.badNonce = true;
    assert.equal(err(await browserOAuth(t.base, "barkalmo")), "state"); mock.badNonce = false;
    mock.noUserinfo = true; assert.equal(err(await browserOAuth(t.base, "barkalmo")), "provider"); mock.noUserinfo = false;
    assert.equal(t.app.control.listOrgs().length, 0);
    await t.stop();
    // trustEmail: the platform already verifies emails at sign-up
    t = await boot(mock, { extra: { oauth: { barkalmo: { ...mock.barkalmoCredentials, ...mock.barkalmoExplicit, trustEmail: true } } } });
    mock.barkalmo.email_verified = false;
    assert.match((await browserOAuth(t.base, "barkalmo")).location, /#\/oauth\//);
    await t.stop(); mock.barkalmo.email_verified = true;
    // only the issuer is configured: endpoints come from /.well-known/openid-configuration
    t = await boot(mock, { barkalmo: "discovery" });
    assert.match((await browserOAuth(t.base, "barkalmo")).location, /#\/oauth\//);
    // without an id_token the userinfo endpoint alone is enough
    mock.noIdToken = true;
    assert.match((await browserOAuth(t.base, "barkalmo")).location, /#\/oauth\//);
  } finally { await t.stop(); await mock.close(); }
});

test("configuration errors for the Barkalmo provider are explicit", () => {
  const base = { dataDir: fs.mkdtempSync(path.join(os.tmpdir(), "bdb-sso-")), jwtSecret: "j".repeat(40), adminEmail: ADMIN.email, adminPassword: ADMIN.password, silent: true, mail: { transport: "memory" } };
  assert.throws(() => createApp({ ...base, oauth: { barkalmo: { clientId: "id", clientSecret: "s" } } }), /BARKALMO_SSO_ISSUER/);
  assert.throws(() => createApp({ ...base, oauth: { barkalmo: { clientId: "id" } } }), /CLIENT_ID and BARKALMO_CLIENT_SECRET|must be set together/);
  assert.throws(() => createApp({ ...base, oauth: { barkalmo: { clientId: "id", clientSecret: "s", issuer: "http://insecure.example" } } }), /must be https/);
});
