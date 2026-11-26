import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BarkalmoEngine } from "../src/engine.js";
import { splitStatements, executeScript } from "../src/sql.js";
import { createApp } from "../src/server.js";

const PW = "correct-horse-battery";
function withDb(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bdb-con-"));
  const db = new BarkalmoEngine(dir);
  try { return fn(db); } finally { db.close(); fs.rmSync(dir, { recursive: true, force: true }); }
}

test("splitStatements honours strings, JSON literals and comments", () => {
  assert.deepEqual(splitStatements("SELECT 1 FROM a; SELECT 2 FROM b;"), ["SELECT 1 FROM a", "SELECT 2 FROM b"]);
  assert.deepEqual(splitStatements("INSERT INTO t VALUES {\"a\":\"x;y\"}; SELECT * FROM t WHERE a = 'p;q'"), ['INSERT INTO t VALUES {"a":"x;y"}', "SELECT * FROM t WHERE a = 'p;q'"]);
  assert.deepEqual(splitStatements("-- first\nSELECT * FROM a;\n;;\n-- only a comment\n"), ["-- first\nSELECT * FROM a"]);
  assert.deepEqual(splitStatements("   "), []);
  assert.throws(() => splitStatements("SELECT * FROM t WHERE a = 'oops; SELECT 2"), /Unterminated string/);
});

test("scripts run in order, stop at the first error (or continue on request), and respect read-only users", () => withDb(db => {
  const W = { allowWrite: true };
  const ok = executeScript(db, "p", "INSERT INTO t VALUES {\"_id\":\"a\",\"n\":1}; INSERT INTO t VALUES {\"_id\":\"b\",\"n\":2}; UPDATE t SET n = 5 WHERE _id = 'a'; SELECT * FROM t ORDER BY _id", W);
  assert.equal(ok.statements, 4); assert.equal(ok.executed, 4); assert.equal(ok.failed, 0);
  assert.deepEqual(ok.results[3].result.rows.map(r => r.n), [5, 2]);
  const stop = executeScript(db, "p", "INSERT INTO t VALUES {\"_id\":\"c\"}; SELEKT nonsense; INSERT INTO t VALUES {\"_id\":\"d\"}", W);
  assert.equal(stop.failed, 1); assert.equal(stop.stopped, true); assert.equal(stop.results[2].skipped, true);
  assert.equal(db.get("p", "t", "c") !== null, true); assert.equal(db.get("p", "t", "d"), null);            // earlier statements stay applied: scripts are not atomic
  const cont = executeScript(db, "p", "SELEKT nonsense; INSERT INTO t VALUES {\"_id\":\"e\"}", { ...W, continueOnError: true });
  assert.equal(cont.executed, 1); assert.equal(cont.failed, 1); assert.ok(db.get("p", "t", "e"));
  const ro = executeScript(db, "p", "SELECT COUNT(*) FROM t; INSERT INTO t VALUES {\"_id\":\"f\"}; SELECT COUNT(*) FROM t", { allowWrite: false, continueOnError: true });
  assert.equal(ro.results[1].error.code, "FORBIDDEN"); assert.equal(ro.results[2].ok, true); assert.equal(db.get("p", "t", "f"), null);
  assert.throws(() => executeScript(db, "p", Array(51).fill("SELECT * FROM t").join(";"), W), /at most 50 statements/);
  assert.throws(() => executeScript(db, "p", " ; ; ", W), /empty/);
}));

async function boot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bdb-con-"));
  const app = createApp({ dataDir: dir, jwtSecret: "j".repeat(40), adminEmail: "admin@barkalmo.test", adminPassword: "AdminPassword-12345", silent: true, minFreeBytes: 0, registrationMode: "open", requireEmailConfirmation: false, mail: { transport: "memory" } });
  const port = await app.listen(0); const base = `http://127.0.0.1:${port}`;
  const req = async (method, url, { token, body } = {}) => { const r = await fetch(base + url, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => null) }; };
  const user = async (email, org = "Co") => { await req("POST", "/auth/register", { body: { email, password: PW, orgName: org } }); return (await req("POST", "/auth/login", { body: { email, password: PW } })).body.token; };
  return { app, req, user, dir, stop: async () => { await app.stop(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

test("console API: scripts, history (capped, private), saved queries (private), quotas and roles", async () => {
  const t = await boot();
  try {
    const owner = await t.user("owner@x.test");
    const project = (await t.req("POST", "/account/projects", { token: owner, body: { name: "Project One" } })).body.project;
    const base = `/account/projects/${project.id}`;
    const r = await t.req("POST", `${base}/script`, { token: owner, body: { sql: "INSERT INTO c VALUES {\"_id\":\"1\",\"v\":10}; INSERT INTO c VALUES {\"_id\":\"2\",\"v\":20}; SELEKT nonsense; SELECT * FROM c" } });
    assert.equal(r.status, 200); assert.equal(r.body.executed, 2); assert.equal(r.body.failed, 1); assert.equal(r.body.results[3].skipped, true);
    const r2 = await t.req("POST", `${base}/script`, { token: owner, body: { sql: "SELECT * FROM c ORDER BY _id", continueOnError: true } });
    assert.equal(r2.body.results[0].result.rowCount, 2);
    // history: newest first, includes failures, and is per user
    const hist = (await t.req("GET", `${base}/sql/history`, { token: owner })).body.history;
    assert.ok(hist.length >= 4); assert.equal(hist.some(h => h.ok === false), true); assert.match(hist[0].sql, /SELECT \* FROM c/);
    for (let i = 0; i < 130; i++) t.app.control.recordSql(t.app.control.listMembers(project.orgId)[0].id, project.id, `SELECT ${i} FROM c`, { ok: true });
    assert.ok((await t.req("GET", `${base}/sql/history?limit=100`, { token: owner })).body.history.length <= 100);
    // saved queries
    const saved = await t.req("POST", `${base}/sql/saved`, { token: owner, body: { name: "all rows", sql: "SELECT * FROM c" } });
    assert.equal(saved.status, 201);
    await t.req("POST", `${base}/sql/saved`, { token: owner, body: { name: "all rows", sql: "SELECT * FROM c LIMIT 1" } });      // same name updates in place
    const list = (await t.req("GET", `${base}/sql/saved`, { token: owner })).body.saved;
    assert.equal(list.length, 1); assert.match(list[0].sql, /LIMIT 1/);
    assert.equal((await t.req("POST", `${base}/sql/saved`, { token: owner, body: { name: "", sql: "x" } })).status, 400);
    // another organization sees nothing and cannot touch it
    const other = await t.user("other@y.test", "Other");
    assert.equal((await t.req("GET", `${base}/sql/history`, { token: other })).status, 404);
    assert.equal((await t.req("DELETE", `${base}/sql/saved/${saved.body.id}`, { token: other })).status, 404);
    assert.equal((await t.req("DELETE", `${base}/sql/saved/${saved.body.id}`, { token: owner })).status, 200);
    assert.deepEqual((await t.req("GET", `${base}/sql/saved`, { token: owner })).body.saved, []);
    // viewer: reads in a script succeed, writes are refused per statement
    await t.req("POST", "/account/members", { token: owner, body: { email: "viewer@x.test", password: PW, role: "viewer" } });
    const viewer = (await t.req("POST", "/auth/login", { body: { email: "viewer@x.test", password: PW } })).body.token;
    const v = await t.req("POST", `${base}/script`, { token: viewer, body: { sql: "SELECT * FROM c; INSERT INTO c VALUES {\"_id\":\"9\"}", continueOnError: true } });
    assert.equal(v.body.results[0].ok, true); assert.equal(v.body.results[1].error.code, "FORBIDDEN");
    // quota hook applies inside scripts
    t.app.control.setOrgLimits(project.orgId, { maxDocuments: 2 }, { type: "test" });
    const q = await t.req("POST", `${base}/script`, { token: owner, body: { sql: "INSERT INTO c VALUES {\"_id\":\"3\"}" } });
    assert.equal(q.body.results[0].error.code, "QUOTA_EXCEEDED");
  } finally { await t.stop(); }
});
