import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { createApp } from "../src/server.js";
import { restoreBackup } from "../scripts/restore-from-backup.js";
import { BarkalmoEngine } from "../src/engine.js";
import { startMockProvider } from "./helpers/mock-oauth.js";

const ADMIN = { email: "admin@barkalmo.test", password: "AdminPassword-12345" };
const PW = "correct-horse-battery";

async function boot(extra = {}, { dir = fs.mkdtempSync(path.join(os.tmpdir(), "bdb-hard-")), mock = null } = {}) {
  const app = createApp({ dataDir: dir, jwtSecret: "j".repeat(40), adminEmail: ADMIN.email, adminPassword: ADMIN.password, silent: true, minFreeBytes: 0,
    mail: { transport: "memory", from: "Barkalmo DB <no-reply@barkalmo.test>" }, requireEmailConfirmation: true,
    ...(mock ? { oauth: mock.credentials, oauthEndpoints: mock.endpoints, allowInsecureOauthEndpoints: true } : {}), ...extra });
  const port = await app.listen(0);
  const base = `http://127.0.0.1:${port}`; app.config.publicUrl = base;
  async function req(method, url, { token, body, headers = {}, raw } = {}) {
    const h = { ...headers }; if (token) h.Authorization = `Bearer ${token}`; if (body !== undefined) h["Content-Type"] = "application/json";
    const res = await fetch(base + url, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, body: json, headers: res.headers, text };
  }
  const adminToken = async () => (await req("POST", "/admin/login", { body: ADMIN })).body.token;
  const tokenFromMail = (m, kind) => new RegExp(`#/${kind}/([A-Za-z0-9_-]+)`).exec(m.text)[1];
  return { app, req, base, dir, adminToken, tokenFromMail, outbox: () => app.mailer.outbox, stop: async () => { await app.stop(); } };
}
const cleanup = async t => { await t.stop(); fs.rmSync(t.dir, { recursive: true, force: true }); };

test("sign-up cannot be used to discover which emails have accounts (when confirmation is required)", async () => {
  const t = await boot({ registrationMode: "open" });
  try {
    const fresh = await t.req("POST", "/auth/register", { body: { email: "new@example.com", password: PW, orgName: "New Co" } });
    const again = await t.req("POST", "/auth/register", { body: { email: "NEW@example.com", password: "another-long-password-1", orgName: "Other Co" } });
    assert.equal(again.status, 201);
    assert.deepEqual(Object.keys(again.body).sort(), Object.keys(fresh.body).sort());                     // same response shape
    assert.equal(again.body.message, fresh.body.message); assert.equal(again.body.emailSent, true);
    assert.equal(t.app.control.listOrgs().length, 1, "no second account or organization may be created");
    const mail = t.outbox().at(-1);
    assert.equal(mail.to, "new@example.com"); assert.match(mail.subject, /already have/); assert.ok(mail.text.includes("/portal#/forgot"));
    // repeated attempts do not let an attacker spam the owner
    await t.req("POST", "/auth/register", { body: { email: "new@example.com", password: PW, orgName: "Again" } });
    assert.equal(t.outbox().length, 2);
    // the original password still works only after confirmation, and the attacker's password never does
    await t.req("POST", "/auth/confirm", { body: { token: t.tokenFromMail(t.outbox()[0], "confirm") } });
    assert.equal((await t.req("POST", "/auth/login", { body: { email: "new@example.com", password: "another-long-password-1" } })).status, 401);
    assert.equal((await t.req("POST", "/auth/login", { body: { email: "new@example.com", password: PW } })).status, 200);
  } finally { await cleanup(t); }
  const dev = await boot({ requireEmailConfirmation: false });
  try {
    await dev.req("POST", "/auth/register", { body: { email: "x@example.com", password: PW, orgName: "X Co" } });
    assert.equal((await dev.req("POST", "/auth/register", { body: { email: "x@example.com", password: PW, orgName: "X Co" } })).status, 409);   // developer-friendly error when confirmation is off
  } finally { await cleanup(dev); }
});

test("undelivered emails are retried automatically with backoff, and abandoned after repeated failure", async () => {
  const t = await boot({ registrationMode: "open" });
  const control = t.app.control, engine = t.app.engine;
  try {
    const realSend = t.app.mailer.send;
    t.app.mailer.send = async () => { throw new Error("provider down"); };
    const r = await t.req("POST", "/auth/register", { body: { email: "retry@example.com", password: PW, orgName: "Retry Co" } });
    assert.equal(r.body.emailSent, false);
    assert.equal(engine.collectionSize("_sys", "mailq"), 1);
    assert.equal(engine.collectionSize("_sys", "tokens"), 0, "a token that was never delivered must not be kept");
    const makeDue = () => { for (const [id, q] of engine.iterate("_sys", "mailq")) engine.put("_sys", "mailq", id, { ...q, nextAt: new Date(Date.now() - 1000).toISOString() }); };
    assert.deepEqual(await control.processMailQueue(), { retried: 0, delivered: 0, gaveUp: 0, dropped: 0 });   // not due yet
    makeDue(); const failed = await control.processMailQueue();
    assert.equal(failed.retried, 1); assert.equal(failed.delivered, 0);
    const q = [...engine.iterate("_sys", "mailq")][0][1];
    assert.equal(q.attempts, 2); assert.ok(Date.parse(q.nextAt) > Date.now() + 4 * 60_000, "second retry waits about 5 minutes");
    // provider recovers
    t.app.mailer.send = realSend; makeDue();
    const ok = await control.processMailQueue();
    assert.equal(ok.delivered, 1); assert.equal(engine.collectionSize("_sys", "mailq"), 0);
    assert.equal(t.outbox().length, 1);
    assert.equal((await t.req("POST", "/auth/confirm", { body: { token: t.tokenFromMail(t.outbox()[0], "confirm") } })).status, 200);   // the retried link works
  } finally { await cleanup(t); }
  const g = await boot({ registrationMode: "open" });
  try {
    g.app.mailer.send = async () => { throw new Error("down"); };
    await g.req("POST", "/auth/register", { body: { email: "gone@example.com", password: PW, orgName: "Gone Co" } });
    const sweep = async () => { for (const [id, q] of g.app.engine.iterate("_sys", "mailq")) g.app.engine.put("_sys", "mailq", id, { ...q, nextAt: new Date(Date.now() - 1000).toISOString() }); return g.app.control.processMailQueue(); };
    let last; for (let i = 0; i < 6; i++) last = await sweep();
    assert.equal(g.app.engine.collectionSize("_sys", "mailq"), 0);
    const a = await g.adminToken();
    assert.ok((await g.req("GET", "/admin/audit", { token: a })).body.events.some(e => e.action === "email.gave_up"));
    // a queued email for someone who has since confirmed is simply dropped
    g.app.mailer.send = async () => { throw new Error("down"); };
    await g.req("POST", "/auth/register", { body: { email: "late@example.com", password: PW, orgName: "Late Co" } });
    const u = g.app.engine.find("_sys", "users", { where: { email: "late@example.com" } })[0];
    g.app.control.adminMarkEmailVerified(u._id, { type: "test" });
    assert.equal((await sweep()).dropped, 1);
  } finally { await cleanup(g); }
});

test("audit log and usage history are pruned after their retention windows", async () => {
  const t = await boot({ auditRetentionDays: 30, usageRetentionDays: 40 });
  try {
    const e = t.app.engine, old = new Date(Date.now() - 400 * 86_400_000), recent = new Date(Date.now() - 2 * 86_400_000);
    e.put("_sys", "audit", "old_1", { ts: old.toISOString(), action: "x" }); e.put("_sys", "audit", "new_1", { ts: recent.toISOString(), action: "x" });
    e.put("_sys", "usage", "p_old", { projectId: "p", day: old.toISOString().slice(0, 10), requests: 1 }); e.put("_sys", "usage", "p_new", { projectId: "p", day: recent.toISOString().slice(0, 10), requests: 1 });
    // the control plane was constructed with the default windows; apply the shorter ones for this check
    e.put("_sys", "aichats", "old_chat", { scope: "u:p", userId: "u", projectId: "p", updatedAt: old.toISOString(), messages: [], display: [] });
    e.put("_sys", "aichats", "new_chat", { scope: "u:q", userId: "u", projectId: "q", updatedAt: recent.toISOString(), messages: [], display: [] });
    e.put("_sys", "aiusage", "o_old", { orgId: "o", day: old.toISOString().slice(0, 10), messages: 3 });
    t.app.control.auditRetentionDays = 30; t.app.control.usageRetentionDays = 40; t.app.control.aiChatRetentionDays = 30;
    assert.equal(t.app.control.sweepRetention(), 4);
    assert.equal(e.get("_sys", "aichats", "old_chat"), null); assert.ok(e.get("_sys", "aichats", "new_chat")); assert.equal(e.get("_sys", "aiusage", "o_old"), null);
    assert.equal(e.get("_sys", "audit", "old_1"), null); assert.ok(e.get("_sys", "audit", "new_1"));
    assert.equal(e.get("_sys", "usage", "p_old"), null); assert.ok(e.get("_sys", "usage", "p_new"));
  } finally { await cleanup(t); }
});

test("two sign-ins in flight (two tabs) both complete; each uses its own state", async () => {
  const mock = await startMockProvider();
  const t = await boot({ registrationMode: "open" }, { mock });
  try {
    const start = async cookie => { const r = await fetch(`${t.base}/auth/google/start`, { redirect: "manual", headers: cookie ? { Cookie: cookie } : {} }); return { location: r.headers.get("location"), cookie: r.headers.getSetCookie()[0].split(";")[0] }; };
    const s1 = await start(); const s2 = await start(s1.cookie);                          // second tab, same browser
    assert.equal(s2.cookie.split("=")[1].split(".").length, 2);
    const callback = async (s, cookie) => { const authz = await fetch(s.location, { redirect: "manual" }); const cb = await fetch(authz.headers.get("location"), { redirect: "manual", headers: { Cookie: cookie } }); return { location: cb.headers.get("location"), set: cb.headers.getSetCookie()[0] }; };
    const c1 = await callback(s1, s2.cookie);
    assert.match(c1.location, /#\/oauth\//);
    const remaining = c1.set.split(";")[0];                                                // the browser now holds only the second tab's state
    assert.equal(remaining.split("=")[1].split(".").length, 1);
    const c2 = await callback(s2, remaining);
    assert.match(c2.location, /#\/oauth\//);
    assert.match(c2.set, /Max-Age=0/);
  } finally { await cleanup(t); await mock.close(); }
});

test("admin lists are paginated with totals; overview counts are exact beyond 500", async () => {
  const t = await boot({ registrationMode: "open", requireEmailConfirmation: false });
  try {
    for (let i = 0; i < 7; i++) await t.app.control.register({ email: `o${i}@example.com`, password: PW, orgName: `Org ${i}` }, "test");
    const a = await t.adminToken();
    const page = await t.req("GET", "/admin/orgs?limit=3&offset=3", { token: a });
    assert.equal(page.body.organizations.length, 3); assert.equal(page.body.total, 7); assert.equal(page.body.offset, 3);
    assert.equal((await t.req("GET", "/admin/orgs?limit=3&offset=6", { token: a })).body.organizations.length, 1);
    assert.equal((await t.req("GET", "/admin/overview", { token: a })).body.organizations.total, 7);
    assert.equal((await t.req("GET", "/admin/projects", { token: a })).body.total, 0);
  } finally { await cleanup(t); }
});

test("admin sessions end when ADMIN_PASSWORD changes (no JWT_SECRET rotation needed)", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bdb-hard-"));
  let t = await boot({}, { dir });
  try {
    const old = await t.adminToken();
    assert.equal((await t.req("GET", "/admin/overview", { token: old })).status, 200);
    await t.stop();
    t = await boot({ adminPassword: "A-Different-Admin-Password-9" }, { dir });
    assert.equal((await t.req("GET", "/admin/overview", { token: old })).status, 401);
    const fresh = (await t.req("POST", "/admin/login", { body: { email: ADMIN.email, password: "A-Different-Admin-Password-9" } })).body.token;
    assert.equal((await t.req("GET", "/admin/overview", { token: fresh })).status, 200);
  } finally { await cleanup(t); }
});

test("diagnostics explain how the app sees clients behind a proxy, and require admin", async () => {
  const t = await boot();
  try {
    assert.equal((await t.req("GET", "/admin/diagnostics")).status, 401);
    const a = await t.adminToken();
    const direct = (await t.req("GET", "/admin/diagnostics", { token: a })).body;
    assert.equal(direct.mailTransport, "memory"); assert.equal(direct.warnings.some(w => /X-Forwarded-For/.test(w)), false);
    const proxied = (await t.req("GET", "/admin/diagnostics", { token: a, headers: { "X-Forwarded-For": "203.0.113.9" } })).body;
    assert.ok(proxied.warnings.some(w => /TRUST_PROXY_HOPS is 0/.test(w)), "must tell the operator to set TRUST_PROXY_HOPS");
  } finally { await cleanup(t); }
  const p = await boot({ trustProxyHops: 1 });
  try {
    const a = await p.adminToken();
    const d = (await p.req("GET", "/admin/diagnostics", { token: a, headers: { "X-Forwarded-For": "203.0.113.9" } })).body;
    assert.equal(d.clientAddressSeenByApp, "203.0.113.9"); assert.equal(d.warnings.some(w => /TRUST_PROXY_HOPS is 0/.test(w)), false);
  } finally { await cleanup(p); }
});

test("admin can download a verified backup over HTTP and restore it elsewhere (accounts included)", async () => {
  const t = await boot({ registrationMode: "open", requireEmailConfirmation: false });
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "bdb-hard-out-"));
  try {
    await t.req("POST", "/auth/register", { body: { email: "keep@example.com", password: PW, orgName: "Keep Co" } });
    const a = await t.adminToken();
    const snap = (await t.req("POST", "/admin/storage/snapshot", { token: a })).body;
    assert.equal((await t.req("GET", `/admin/storage/snapshots/${snap.id}/download`)).status, 401);
    const res = await fetch(`${t.base}/admin/storage/snapshots/${snap.id}/download`, { headers: { Authorization: `Bearer ${a}` } });
    assert.equal(res.status, 200); assert.equal(res.headers.get("content-type"), "application/x-tar");
    assert.match(res.headers.get("content-disposition"), new RegExp(`${snap.id}\\.tar`));
    const buf = Buffer.from(await res.arrayBuffer());
    assert.equal(buf.length, Number(res.headers.get("content-length")));
    const file = path.join(out, "b.tar"); fs.writeFileSync(file, buf);
    const r = restoreBackup({ backup: file, to: path.join(out, "restored") });
    assert.equal(r.verified, true);
    const copy = new BarkalmoEngine(path.join(out, "restored"));
    assert.equal(copy.find("_sys", "users", { where: { email: "keep@example.com" } }).length, 1);       // the control plane travels with the backup
    copy.close();
    assert.equal((await t.req("GET", "/admin/storage/snapshots/snap-000099999999/download", { token: a })).status, 404);
    assert.equal((await t.req("GET", "/admin/storage/snapshots/..%2f..%2fetc/download", { token: a })).status, 400);
    assert.ok((await t.req("GET", "/admin/audit", { token: a })).body.events.some(e => e.action === "storage.backup_downloaded"));
    // a damaged snapshot is refused rather than exported
    const body = path.join(t.dir, "snapshots", snap.id, "data.jsonl.gz"); const bytes = fs.readFileSync(body); bytes[bytes.length - 6] ^= 0xff; fs.writeFileSync(body, bytes);
    assert.equal((await t.req("GET", `/admin/storage/snapshots/${snap.id}/download`, { token: a })).status, 409);
  } finally { await cleanup(t); fs.rmSync(out, { recursive: true, force: true }); }
});

test("memory pressure makes writes return 503 MEMORY_LOW (reads and /health keep working) instead of crashing the process", async () => {
  const t = await boot({ requireEmailConfirmation: false });
  try {
    const a = await t.adminToken();
    const p = (await t.req("POST", "/admin/projects", { token: a, body: { name: "Mem" } }));
    const key = p.body.apiKey;
    assert.ok(key);
    t.app.engine.opts.memoryCheckMs = 0; t.app.engine.opts.maxRssBytes = 1;           // simulate the container running out of memory
    const first = await t.req("POST", "/v1/c", { headers: { "x-api-key": key }, body: { a: 1 } });
    const second = await t.req("POST", "/v1/c", { headers: { "x-api-key": key }, body: { a: 2 } });
    assert.ok([first.status, second.status].includes(503), "one of the writes must be refused once memory stays over the limit");
    const refused = [first, second].find(r => r.status === 503);
    assert.equal(refused.body.code, "MEMORY_LOW");
    assert.equal((await t.req("GET", "/v1/collections", { headers: { "x-api-key": key } })).status, 200);
    const h = await t.req("GET", "/health"); assert.equal(h.status, 200); assert.equal(h.body.memoryLow, true);
    assert.match((await t.req("GET", "/metrics", { token: a })).text, /barkalmo_memory_low 1/);
  } finally { await cleanup(t); }
});

test("shutdown is graceful: idle keep-alive connections do not delay it, and state is flushed", async () => {
  const t = await boot({ requireEmailConfirmation: false });
  const agent = new http.Agent({ keepAlive: true });
  try {
    await new Promise((resolve, reject) => http.get(`${t.base}/health`, { agent }, res => { res.resume(); res.on("end", resolve); }).on("error", reject));   // leaves an idle keep-alive socket
    const started = Date.now();
    await t.stop();
    assert.ok(Date.now() - started < 3000, `stop() took ${Date.now() - started} ms`);
  } finally { agent.destroy(); fs.rmSync(t.dir, { recursive: true, force: true }); }
});

test("access log records method, path, status and timing but never query strings", async () => {
  const lines = []; const orig = console.log; console.log = (...a) => lines.push(a.join(" "));
  const t = await boot({ silent: false, requireEmailConfirmation: false });
  try {
    console.log = orig;
    const capture = []; console.log = (...a) => capture.push(a.join(" "));
    await t.req("GET", "/api/info?secret=abc123&where=%7B%7D"); await t.req("GET", "/health");
    await new Promise(r => setTimeout(r, 30));
    console.log = orig;
    const line = capture.find(l => l.includes("/api/info"));
    assert.ok(line, "request must be logged"); assert.match(line, /GET \/api\/info 200 \d+ms/); assert.ok(!line.includes("secret") && !line.includes("abc123"));
    assert.ok(!capture.some(l => l.includes("/health")), "health checks are not logged");
  } finally { console.log = orig; await cleanup(t); }
});
