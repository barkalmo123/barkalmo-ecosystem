import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BarkalmoEngine } from "../src/engine.js";
import { executeSql } from "../src/sql.js";
import { EngineError } from "../src/errors.js";

const PROTO_BASELINE = Object.getOwnPropertyNames(Object.prototype).sort().join();

function withDb(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bdb-fuzz-"));
  const db = new BarkalmoEngine(dir);
  try { return fn(db); } finally { db.close(); fs.rmSync(dir, { recursive: true, force: true }); }
}
function rng(seed) { let s = seed >>> 0; return n => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) % n; }
const seedDocs = db => {
  for (let i = 0; i < 30; i++) db.put("p", "t", "d" + i, { a: i, b: "s" + (i % 4), c: i % 2 === 0, n: null, o: { x: 1 } });
  db.createIndex("p", "t", "a"); db.createIndex("p", "t", "b");
};

test("fuzz: random token soup and structured queries only ever fail with EngineError", () => withDb(db => {
  seedDocs(db);
  const rnd = rng(12345);
  const toks = ["SELECT", "*", "COUNT", "(", ")", "FROM", "t", "WHERE", "a", "b", "c", "n", "o", "_id", "=", "!=", "<>", "<", "<=", ">", ">=", "AND", "OR", "NOT", "IN", "BETWEEN", "LIKE", "IS", "NULL", "TRUE", "FALSE", "ORDER", "BY", "DESC", "LIMIT", "OFFSET", "1", "-5", "3.5", "1e309", "'s1'", "'%s%'", ",", ";", "{", "}", "\"x\"", "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE", "CREATE", "UNIQUE", "INDEX", "ON", "SHOW", "EXPLAIN", "--", "'", "\u0000", "é", "\n"];
  const unexpected = [];
  const attempt = (sql, opts) => { try { executeSql(db, "p", sql, opts); } catch (e) { if (!(e instanceof EngineError)) unexpected.push(`${e.constructor.name}: ${e.message} <= ${JSON.stringify(sql)}`); } };
  for (let i = 0; i < 6000; i++) attempt(Array.from({ length: 1 + rnd(14) }, () => toks[rnd(toks.length)]).join(rnd(5) ? " " : ""), { allowWrite: false });
  const fields = ["a", "b", "c", "n", "o", "_id", "zzz", "__proto__", "constructor", "toString"], ops = ["=", "!=", "<", "<=", ">", ">="], vals = ["1", "5", "-2", "'s1'", "'s9'", "NULL", "TRUE", "3.5", "1e300"];
  for (let i = 0; i < 4000; i++) {
    const cond = () => { const f = fields[rnd(fields.length)]; switch (rnd(6)) { case 0: return `${f} IN (${vals[rnd(vals.length)]}, ${vals[rnd(vals.length)]})`; case 1: return `${f} BETWEEN ${vals[rnd(vals.length)]} AND ${vals[rnd(vals.length)]}`; case 2: return `${f} IS ${rnd(2) ? "NOT " : ""}NULL`; case 3: return `${f} LIKE '%s_%'`; default: return `${f} ${ops[rnd(ops.length)]} ${vals[rnd(vals.length)]}`; } };
    const where = Array.from({ length: 1 + rnd(3) }, cond).join(rnd(2) ? " AND " : " OR ");
    attempt(`${rnd(8) === 0 ? "EXPLAIN " : ""}SELECT ${rnd(3) ? "*" : rnd(2) ? "COUNT(*)" : "a, b, zzz"} FROM t WHERE ${where}${rnd(2) ? ` ORDER BY ${fields[rnd(fields.length)]}` : ""} LIMIT ${rnd(40)}`, { allowWrite: false });
  }
  assert.deepEqual(unexpected.slice(0, 5), []);
  // pollution attempts must not alter Object.prototype or crash
  attempt("UPDATE t SET __proto__ = 1 WHERE _id = 'd1'", { allowWrite: true });
  attempt("INSERT INTO t (__proto__, constructor) VALUES (1, 2)", { allowWrite: true });
  assert.equal(Object.getOwnPropertyNames(Object.prototype).sort().join(), PROTO_BASELINE, "Object.prototype was modified");
  assert.deepEqual(unexpected.slice(0, 5), []);
}));

test("regression: prototype-chain field names are rejected and can never pollute Object.prototype", () => withDb(db => {
  db.put("p", "t", "x", { a: 1 });
  for (const sql of ["SELECT * FROM t WHERE __proto__ > 5", "SELECT * FROM t WHERE constructor = 1", "SELECT __proto__ FROM t", "SELECT * FROM t ORDER BY prototype",
    "UPDATE t SET __proto__ = 1 WHERE _id = 'x'", "INSERT INTO t (__proto__) VALUES (1)", "CREATE INDEX ON t (constructor)"]) {
    assert.throws(() => executeSql(db, "p", sql, { allowWrite: true }), e => e instanceof EngineError && e.code === "INVALID" && /not allowed/.test(e.message), sql);
  }
  assert.throws(() => db.find("p", "t", { where: JSON.parse('{"__proto__":{"$gt":1}}') }), /Invalid where field/);
  assert.throws(() => db.find("p", "t", { where: JSON.parse('{"constructor":1}') }), /Invalid where field/);
  // a stored document may contain such a key as plain data; reading it back must not surface inherited values
  db.put("p", "t", "y", JSON.parse('{"__proto__":{"evil":true},"b":2}'));
  assert.equal({}.evil, undefined);
  assert.equal(executeSql(db, "p", "SELECT * FROM t WHERE b = 2").rowCount, 1);
  assert.equal(Object.getOwnPropertyNames(Object.prototype).sort().join(), PROTO_BASELINE);
}));

test("index scans and full scans agree on 3000 random predicates", () => withDb(db => {
  seedDocs(db);
  const rnd = rng(777);
  const docs = [...db.store.collection("p", "t").entries()];
  const typed = (v, t) => typeof v === typeof t;
  const ops = { $gt: (v, t) => typed(v, t) && v > t, $gte: (v, t) => typed(v, t) && v >= t, $lt: (v, t) => typed(v, t) && v < t, $lte: (v, t) => typed(v, t) && v <= t };
  let mismatches = 0;
  for (let i = 0; i < 3000; i++) {
    const f = ["a", "b"][rnd(2)], pick = () => (f === "a" ? rnd(40) - 5 : "s" + rnd(6));
    const spec = [{ [f]: pick() }, { [f]: { $gte: pick() } }, { [f]: { $gt: pick(), $lte: pick() } }, { [f]: { $in: [pick(), pick()] } }, { [f]: { $lt: pick() } }][rnd(5)];
    const cond = spec[f];
    const expected = docs.filter(([, d]) => (typeof cond !== "object" ? d[f] === cond : Object.entries(cond).every(([o, t]) => (o === "$in" ? t.includes(d[f]) : ops[o](d[f], t))))).map(([id]) => id).sort();
    const actual = db.find("p", "t", { where: spec, limit: 1000 }).map(d => d._id).sort();
    if (JSON.stringify(actual) !== JSON.stringify(expected)) mismatches++;
  }
  assert.equal(mismatches, 0);
}));
