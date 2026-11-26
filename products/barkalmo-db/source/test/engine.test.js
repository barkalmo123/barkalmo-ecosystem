import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BarkalmoEngine, encodeIndexValue } from "../src/engine.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "bdb-eng-"));
const rm = d => fs.rmSync(d, { recursive: true, force: true });
const walFiles = dir => fs.readdirSync(path.join(dir, "wal")).sort();
const put = (db, id, doc, col = "users", p = "p1") => db.put(p, col, id, doc);

// controllable clock for deterministic PITR tests
function clock(startIso) { let t = Date.parse(startIso); return { now: () => new Date(t), tick: ms => { t += ms; } }; }

test("persists documents and recovers them after restart (v0.2 behavior preserved)", () => {
  const dir = tmp();
  try {
    const first = new BarkalmoEngine(dir);
    put(first, "c1", { name: "Moses", city: "Bungoma" }, "customers", "project1");
    assert.equal(first.get("project1", "customers", "c1").name, "Moses");
    first.close();
    const second = new BarkalmoEngine(dir);
    assert.equal(second.get("project1", "customers", "c1").city, "Bungoma");
    assert.equal(second.find("project1", "customers", { where: { city: "Bungoma" } }).length, 1);
    assert.equal(second.delete("project1", "customers", "c1"), true);
    second.close();
    const third = new BarkalmoEngine(dir);
    assert.equal(third.get("project1", "customers", "c1"), null);
    third.close();
  } finally { rm(dir); }
});

test("disk-backed index is trusted (not rebuilt) after a clean restart and used for lookups", () => {
  const dir = tmp();
  try {
    const db = new BarkalmoEngine(dir);
    for (let i = 0; i < 300; i++) put(db, "u" + i, { email: `user${i}@example.com`, age: i % 50 });
    assert.deepEqual(db.createIndex("p1", "users", "email", { unique: true }), { created: true, field: "email", unique: true, lsn: db.lsn });
    db.createIndex("p1", "users", "age");
    assert.equal(db.explain("p1", "users", { email: "user7@example.com" }).strategy, "index-eq");
    assert.equal(db.find("p1", "users", { where: { email: "user7@example.com" } })[0]._id, "u7");
    db.close();
    const again = new BarkalmoEngine(dir);
    assert.equal(again.recovery.indexesTrusted, 2);
    assert.equal(again.recovery.indexesRebuilt, 0);
    assert.equal(again.find("p1", "users", { where: { email: "user299@example.com" } })[0]._id, "u299");
    assert.equal(again.find("p1", "users", { where: { age: { $gte: 48 } }, limit: 500 }).length, 12);
    again.close();
  } finally { rm(dir); }
});

test("after an unclean shutdown stale indexes are rebuilt and results stay correct", () => {
  const dir = tmp();
  try {
    const db = new BarkalmoEngine(dir);
    put(db, "u1", { email: "a@x.com" });
    db.createIndex("p1", "users", "email", { unique: true });
    db.close();
    const db2 = new BarkalmoEngine(dir, { lock: false });
    put(db2, "u2", { email: "b@x.com" }); // checkpoint is NOT refreshed => simulated crash (no close)
    const db3 = new BarkalmoEngine(dir, { lock: false });
    assert.equal(db3.recovery.indexesRebuilt, 1);
    assert.equal(db3.find("p1", "users", { where: { email: "b@x.com" } })[0]._id, "u2");
    assert.throws(() => put(db3, "u3", { email: "b@x.com" }), /Unique index violation/);
    db3.close();
  } finally { rm(dir); }
});

test("a corrupted index file is detected at startup and rebuilt", () => {
  const dir = tmp();
  try {
    const db = new BarkalmoEngine(dir);
    for (let i = 0; i < 100; i++) put(db, "u" + i, { tag: "t" + i });
    db.createIndex("p1", "users", "tag");
    db.close();
    const idxFile = path.join(dir, "indexes", fs.readdirSync(path.join(dir, "indexes")).find(f => f.endsWith(".bt")));
    const buf = fs.readFileSync(idxFile); buf[8192 + 30] ^= 0xff; fs.writeFileSync(idxFile, buf);
    const again = new BarkalmoEngine(dir);
    assert.equal(again.recovery.indexesRebuilt, 1);
    assert.equal(again.find("p1", "users", { where: { tag: "t42" } })[0]._id, "u42");
    assert.equal(again.verify().ok, true);
    again.close();
  } finally { rm(dir); }
});

test("commits batches atomically and enforces unique indexes (including inside one batch)", () => {
  const dir = tmp();
  try {
    const db = new BarkalmoEngine(dir);
    db.createIndex("p1", "users", "email", { unique: true });
    const op = (id, email) => ({ op: "put", project: "p1", collection: "users", id, document: { email } });
    db.transact([op("u1", "a@example.com"), op("u2", "b@example.com")]);
    assert.throws(() => db.transact([op("u3", "c@example.com"), op("u4", "a@example.com")]), /Unique index violation/);
    assert.equal(db.get("p1", "users", "u3"), null);
    assert.throws(() => db.transact([op("u5", "z@example.com"), op("u6", "z@example.com")]), /Unique index violation/);
    // swapping values inside one batch is legal because the old holders are released first
    db.transact([op("u1", "b@example.com"), op("u2", "a@example.com")]);
    assert.equal(db.get("p1", "users", "u1").email, "b@example.com");
    // re-putting the same document is not a conflict with itself
    db.transact([op("u1", "b@example.com")]);
    db.close();
  } finally { rm(dir); }
});

test("filters: strict typed ranges, $in, $ne, $nin, $exists, unknown operators rejected", () => {
  const dir = tmp();
  try {
    const db = new BarkalmoEngine(dir);
    put(db, "o1", { total: 10, s: "b" }, "orders"); put(db, "o2", { total: 50, s: "a" }, "orders"); put(db, "o3", { total: "70", s: 5 }, "orders");
    const f = where => db.find("p1", "orders", { where }).map(d => d._id).sort();
    assert.deepEqual(f({ total: { $gte: 20 } }), ["o2"]);            // the string "70" is NOT compared to a number
    assert.deepEqual(f({ s: { $gt: "a" } }), ["o1"]);
    assert.deepEqual(f({ total: { $in: [10, 50] } }), ["o1", "o2"]);
    assert.deepEqual(f({ total: { $ne: 10 } }), ["o2", "o3"]);
    assert.deepEqual(f({ total: { $nin: [10] } }), ["o2", "o3"]);
    assert.deepEqual(f({ missing: { $exists: false } }), ["o1", "o2", "o3"]);
    assert.deepEqual(f({ _id: "o2" }), ["o2"]);
    assert.throws(() => f({ total: { $regex: "x" } }), /Invalid operator/);
    assert.throws(() => f({ "bad field": 1 }), /Invalid where field/);
    // the same answers must come back when an index serves the query
    db.createIndex("p1", "orders", "total"); db.createIndex("p1", "orders", "s");
    assert.deepEqual(f({ total: { $gte: 20 } }), ["o2"]);
    assert.deepEqual(f({ total: { $gt: 10, $lt: 50 } }), []);
    assert.deepEqual(f({ total: { $gt: 10, $lte: 50 } }), ["o2"]);
    assert.deepEqual(f({ s: { $gt: "a" } }), ["o1"]);
    assert.deepEqual(f({ s: { $lt: "z" } }), ["o1", "o2"]);
    assert.deepEqual(f({ total: { $in: [10, 50, 999] } }), ["o1", "o2"]);
    assert.deepEqual(f({ total: { $gt: 1, $lt: "x" } }), []);
    assert.equal(db.explain("p1", "orders", { total: { $gte: 20 } }).strategy, "index-range");
    db.close();
  } finally { rm(dir); }
});

test("index key encoding preserves numeric and string ordering (incl. negatives, -0, control chars)", () => {
  const nums = [-1e300, -5.5, -1, -0.001, 0, 0.001, 1, 2, 10, 1e300];
  const enc = nums.map(encodeIndexValue);
  assert.deepEqual([...enc].sort(), enc);
  assert.equal(encodeIndexValue(-0), encodeIndexValue(0));
  const strs = ["", "\u0000", "\u0000a", "\u0001", "a", "a\u0000b", "ab", "b"];
  const es = strs.map(encodeIndexValue);
  assert.deepEqual([...es].sort(), es);
  assert.equal(encodeIndexValue({}), null);
  assert.equal(encodeIndexValue([1]), null);
  assert.throws(() => encodeIndexValue("x".repeat(401)), /too long/);
});

test("range scans on negative numbers and strings with embedded NUL are exact", () => {
  const dir = tmp();
  try {
    const db = new BarkalmoEngine(dir);
    const vals = [-10, -1, 0, 3, 7];
    vals.forEach((v, i) => put(db, "n" + i, { v }, "nums"));
    put(db, "s1", { v: "a" }, "nums"); put(db, "s2", { v: "a\u0000b" }, "nums");
    db.createIndex("p1", "nums", "v");
    const ids = where => db.find("p1", "nums", { where }).map(d => d._id).sort();
    assert.deepEqual(ids({ v: { $lt: 0 } }), ["n0", "n1"]);
    assert.deepEqual(ids({ v: { $gte: -1, $lte: 3 } }), ["n1", "n2", "n3"]);
    assert.deepEqual(ids({ v: "a" }), ["s1"]);                 // not confused with "a\u0000b"
    assert.deepEqual(ids({ v: { $gt: "a" } }), ["s2"]);
    db.close();
  } finally { rm(dir); }
});

test("WAL rotates by size and recovery replays across segments", () => {
  const dir = tmp();
  try {
    const db = new BarkalmoEngine(dir, { walSegmentBytes: 2000 });
    for (let i = 0; i < 60; i++) put(db, "d" + i, { n: i, pad: "x".repeat(50) }, "docs");
    assert.ok(walFiles(dir).length >= 5, "expected several segments");
    const lsn = db.lsn;
    db.close();
    const again = new BarkalmoEngine(dir, { walSegmentBytes: 2000 });
    assert.equal(again.lsn, lsn);
    assert.equal(again.stats().documents, 60);
    assert.equal(again.get("p1", "docs", "d59").n, 59);
    again.close();
  } finally { rm(dir); }
});

test("torn final WAL record is truncated and earlier commits survive", () => {
  const dir = tmp();
  try {
    const db = new BarkalmoEngine(dir);
    put(db, "a", { v: 1 }, "t"); put(db, "b", { v: 2 }, "t");
    db.close();
    const seg = path.join(dir, "wal", walFiles(dir).at(-1));
    fs.appendFileSync(seg, '{"v":3,"lsn":3,"ts":"2026-01-01T00:00:00.000Z","payload":{"op":"ba'); // crash mid-write
    const again = new BarkalmoEngine(dir);
    assert.equal(again.recovery.truncatedTailBytes > 0, true);
    assert.equal(again.stats().documents, 2);
    put(again, "c", { v: 3 }, "t");
    again.close();
    const third = new BarkalmoEngine(dir);
    assert.equal(third.stats().documents, 3);
    assert.equal(third.verify().ok, true);
    third.close();
  } finally { rm(dir); }
});

test("corruption in the middle of the WAL is refused rather than silently skipped", () => {
  const dir = tmp();
  try {
    const db = new BarkalmoEngine(dir);
    for (let i = 0; i < 5; i++) put(db, "d" + i, { i }, "t");
    db.close();
    const seg = path.join(dir, "wal", walFiles(dir)[0]);
    const lines = fs.readFileSync(seg, "utf8").split("\n");
    lines[2] = lines[2].replace('"i":2', '"i":999'); // checksum no longer matches
    fs.writeFileSync(seg, lines.join("\n"));
    assert.throws(() => new BarkalmoEngine(dir), /WAL corruption/);
    // explicit operator override skips the bad record and reports it
    const forced = new BarkalmoEngine(dir, { allowCorruptSkip: true });
    assert.equal(forced.recovery.ignoredRecords, 1);
    assert.equal(forced.recovery.forcedGaps, 1);
    assert.equal(forced.stats().documents, 4);          // the damaged transaction is lost, the others survive
    forced.close();
    const afterwards = new BarkalmoEngine(dir);          // no override needed once pinned by a snapshot
    assert.equal(afterwards.stats().documents, 4);
    afterwards.close();
  } finally { rm(dir); }
});

test("a missing WAL segment is detected as a gap", () => {
  const dir = tmp();
  try {
    const db = new BarkalmoEngine(dir, { walSegmentBytes: 1000 });
    for (let i = 0; i < 40; i++) put(db, "d" + i, { pad: "y".repeat(40) }, "t");
    db.close();
    const files = walFiles(dir);
    fs.rmSync(path.join(dir, "wal", files[1]));
    assert.throws(() => new BarkalmoEngine(dir, { walSegmentBytes: 1000 }), /WAL gap/);
  } finally { rm(dir); }
});

test("snapshots are checksummed, used for recovery, and a corrupt snapshot falls back to the WAL", () => {
  const dir = tmp();
  try {
    const db = new BarkalmoEngine(dir);
    for (let i = 0; i < 20; i++) put(db, "d" + i, { i }, "t");
    db.createIndex("p1", "t", "i");
    const snap = db.snapshot();
    assert.equal(snap.counts.documents, 20);
    assert.equal(db.snapshot().existing, true);
    put(db, "late", { i: 99 }, "t");
    db.close();
    const viaSnap = new BarkalmoEngine(dir);
    assert.equal(viaSnap.recovery.snapshotLsn, snap.lsn);
    assert.equal(viaSnap.recovery.validRecords, 1);
    assert.equal(viaSnap.stats().documents, 21);
    assert.equal(viaSnap.recovery.indexesTrusted, 1);
    viaSnap.close();
    const body = path.join(dir, "snapshots", snap.id, "data.jsonl.gz");
    const b = fs.readFileSync(body); b[b.length - 12] ^= 0xff; fs.writeFileSync(body, b);
    const fallback = new BarkalmoEngine(dir);
    assert.equal(fallback.recovery.snapshotsSkipped.length, 1);
    assert.equal(fallback.stats().documents, 21);
    assert.equal(fallback.verifySnapshot(snap.id).ok, false);
    fallback.close();
  } finally { rm(dir); }
});

test("compaction: dry run changes nothing; prune deletes only segments/snapshots no retained snapshot needs", () => {
  const dir = tmp();
  try {
    const db = new BarkalmoEngine(dir, { walSegmentBytes: 1500 });
    for (let i = 0; i < 50; i++) put(db, "d" + i, { i, pad: "z".repeat(40) }, "t");
    db.createIndex("p1", "t", "i");
    for (let i = 0; i < 50; i++) put(db, "d" + i, { i: i + 1000, pad: "z".repeat(40) }, "t"); // churn => index file waste
    const segsBefore = walFiles(dir).length;
    const dry = db.compact({ retainSnapshots: 1 });
    assert.equal(dry.dryRun, true);
    assert.equal(walFiles(dir).length, segsBefore);
    assert.equal(db.listSnapshots().length, 0);

    const noPrune = db.compact({ dryRun: false, retainSnapshots: 1 });
    assert.equal(noPrune.segments.deleted.length, 0);
    assert.ok(noPrune.segments.eligible.length > 0);
    assert.ok(noPrune.indexes[0].bytesAfter < noPrune.indexes[0].bytesBefore, "index file should shrink");
    assert.equal(db.listSnapshots().length, 1);

    const pruned = db.compact({ dryRun: false, prune: true, retainSnapshots: 1 });
    assert.ok(pruned.segments.deleted.length > 0);
    assert.ok(walFiles(dir).length < segsBefore);
    const lsn = db.lsn, docs = db.stats().documents;
    db.close();
    const again = new BarkalmoEngine(dir, { walSegmentBytes: 1500 });
    assert.equal(again.lsn, lsn);
    assert.equal(again.stats().documents, docs);
    assert.equal(again.find("p1", "t", { where: { i: 1007 } })[0]._id, "d7");
    assert.equal(again.verify().ok, true);
    again.close();
  } finally { rm(dir); }
});

test("point-in-time recovery by lsn and by timestamp builds a separate verified directory", () => {
  const dir = tmp(), outA = path.join(tmp(), "a"), outB = path.join(tmp(), "b"), outC = path.join(tmp(), "c");
  const clk = clock("2026-03-01T10:00:00.000Z");
  try {
    const db = new BarkalmoEngine(dir, { now: clk.now });
    put(db, "a", { v: 1 }, "t"); clk.tick(60_000);
    put(db, "b", { v: 2 }, "t"); clk.tick(60_000);
    db.snapshot();
    put(db, "c", { v: 3 }, "t"); clk.tick(60_000);
    db.delete("p1", "t", "a"); clk.tick(60_000);
    put(db, "d", { v: 4 }, "t");
    const liveBefore = fs.readdirSync(path.join(dir, "wal")).map(f => fs.statSync(path.join(dir, "wal", f)).size);

    const r1 = db.pointInTimeRestore(outA, { lsn: 1 });
    assert.equal(r1.documents, 1); assert.equal(r1.verified, true); assert.equal(r1.baseSnapshot, null);   // pure WAL replay
    const r1b = db.pointInTimeRestore(path.join(path.dirname(outA), "a2"), { lsn: 2 });
    assert.equal(r1b.documents, 2); assert.equal(r1b.baseSnapshot, "snap-000000000002");                 // snapshot base
    const r2 = db.pointInTimeRestore(outB, { timestamp: "2026-03-01T10:03:30.000Z" });   // after delete of "a" (t+3m), before "d" (t+4m)
    assert.equal(r2.documents, 2); assert.equal(r2.lsn, 4); assert.equal(r2.baseSnapshot?.startsWith("snap-"), true);
    const r3 = db.pointInTimeRestore(outC, { lsn: db.lsn });
    assert.equal(r3.documents, 3);

    const restored = new BarkalmoEngine(outB);
    assert.equal(restored.get("p1", "t", "a"), null);
    assert.equal(restored.get("p1", "t", "c").v, 3);
    assert.equal(restored.get("p1", "t", "d"), null);
    restored.close();

    // live directory untouched
    assert.deepEqual(fs.readdirSync(path.join(dir, "wal")).map(f => fs.statSync(path.join(dir, "wal", f)).size), liveBefore);
    assert.equal(db.stats().documents, 3);
    // refuses to overwrite and rejects bad targets
    assert.throws(() => db.pointInTimeRestore(outA, { lsn: 1 }), /not empty/);
    assert.throws(() => db.pointInTimeRestore(path.join(dir, "inside"), { lsn: 1 }), /outside the live data directory/);
    assert.throws(() => db.pointInTimeRestore(path.join(tmp(), "x"), { lsn: 9999 }), /between 0 and/);
    assert.throws(() => db.pointInTimeRestore(path.join(tmp(), "y"), { timestamp: "nonsense" }), /ISO-8601/);
    assert.throws(() => db.pointInTimeRestore(path.join(tmp(), "z"), {}), /Specify lsn or timestamp/);
    db.close();
  } finally { for (const d of [dir, path.dirname(outA), path.dirname(outB), path.dirname(outC)]) rm(d); }
});

test("PITR refuses targets older than pruned history", () => {
  const dir = tmp(), out = path.join(tmp(), "o");
  try {
    const db = new BarkalmoEngine(dir, { walSegmentBytes: 800 });
    for (let i = 0; i < 30; i++) put(db, "d" + i, { pad: "q".repeat(40) }, "t");
    db.compact({ dryRun: false, prune: true, retainSnapshots: 1 });
    assert.throws(() => db.pointInTimeRestore(out, { lsn: 3 }), /precedes the retained history/);
    db.close();
  } finally { rm(dir); rm(path.dirname(out)); }
});

test("project usage counters track documents and bytes through puts, overwrites and deletes", () => {
  const dir = tmp();
  try {
    const db = new BarkalmoEngine(dir);
    put(db, "a", { x: "1" }); put(db, "b", { x: "22" }, "other");
    const u1 = db.projectUsage("p1");
    assert.equal(u1.documents, 2); assert.equal(u1.collections, 2);
    put(db, "a", { x: "1", more: "data" });
    assert.equal(db.projectUsage("p1").documents, 2);
    assert.ok(db.projectUsage("p1").bytes > u1.bytes);
    db.delete("p1", "users", "a"); db.delete("p1", "other", "b");
    assert.deepEqual(db.projectUsage("p1"), { collections: 2, documents: 0, bytes: 0 });
    db.close();
    const again = new BarkalmoEngine(dir);
    assert.equal(again.projectUsage("p1").documents, 0);
    again.close();
  } finally { rm(dir); }
});

test("refuses to open a v0.2 data directory in place; a second live process is locked out", () => {
  const dir = tmp();
  try {
    fs.writeFileSync(path.join(dir, "engine.wal"), "");
    assert.throws(() => new BarkalmoEngine(dir), /v0\.2 engine\.wal/);
    const dir2 = tmp();
    const a = new BarkalmoEngine(dir2);
    // a lock written by another live process on this host blocks opening
    fs.writeFileSync(path.join(dir2, "LOCK"), JSON.stringify({ pid: process.ppid, host: os.hostname(), ts: "x" }));
    assert.throws(() => new BarkalmoEngine(dir2), /locked by running process/);
    a.close();
    rm(dir2);
  } finally { rm(dir); }
});

test("read-only mode and write validation errors carry codes", () => {
  const dir = tmp();
  try {
    const db = new BarkalmoEngine(dir);
    assert.throws(() => db.put("p", "c", "bad id!", {}), e => e.code === "INVALID");
    assert.throws(() => db.put("p", "c", "ok", []), e => e.code === "INVALID");
    assert.throws(() => db.put("p", "c", "ok", { big: "x".repeat(1_000_001) }), /exceeds 1 MB/);
    assert.throws(() => db.transact([]), /1-100 operations/);
    db.createIndex("p", "c", "name");
    assert.throws(() => db.put("p", "c", "ok", { name: "n".repeat(500) }), /too long/);
    assert.equal(db.get("p", "c", "ok"), null);
    db.readOnlyReason = "test";
    assert.throws(() => db.put("p", "c", "ok", {}), e => e.code === "READ_ONLY");
    db.readOnlyReason = null;
    db.close();
  } finally { rm(dir); }
});

test("index files are compacted automatically so copy-on-write growth stays bounded", () => {
  const dir = tmp();
  try {
    const db = new BarkalmoEngine(dir, { indexCompactMinBytes: 300_000 });
    db.createIndex("p1", "t", "v");
    for (let i = 0; i < 100; i++) db.put("p1", "t", "d" + i, { v: i });
    let maxSize = 0;
    for (let round = 0; round < 300; round++) {
      db.transact(Array.from({ length: 100 }, (_, k) => ({ op: "put", project: "p1", collection: "t", id: "d" + k, document: { v: (round * 7 + k) % 1000 } })));
      maxSize = Math.max(maxSize, db.stats().indexFiles.bytes);
    }
    const st = db.stats();
    assert.ok(st.indexFiles.autoCompactions > 0, "expected automatic index compaction to have run");
    assert.ok(maxSize < 1_500_000, `index file grew to ${maxSize} bytes despite auto-compaction`);   // un-compacted it would exceed ~30 MB
    assert.equal(db.verify().ok, true);
    // results are still exact after many rebuilds
    const expected = [...db.iterate("p1", "t", {})].filter(([, d]) => d.v === 7).map(([id]) => id).sort();
    assert.deepEqual(db.find("p1", "t", { where: { v: 7 }, limit: 1000 }).map(d => d._id).sort(), expected);
    db.close();
  } finally { rm(dir); }
});

test("backup() (v0.2 API) produces a verified, independently openable copy and never overwrites", () => {
  const dir = tmp(), dest = path.join(tmp(), "bk");
  try {
    const db = new BarkalmoEngine(dir);
    for (let i = 0; i < 25; i++) put(db, "d" + i, { i });
    db.createIndex("p1", "users", "i", { unique: true });
    const r = db.backup(dest);
    assert.equal(r.verified, true); assert.equal(r.documents, 25);
    put(db, "later", { i: 999 });                       // writes after the backup do not appear in it
    const copy = new BarkalmoEngine(dest);
    assert.equal(copy.stats().documents, 25);
    assert.equal(copy.find("p1", "users", { where: { i: 7 } })[0]._id, "d7");
    assert.throws(() => put(copy, "dup", { i: 7 }), /Unique index violation/);
    copy.close();
    assert.throws(() => db.backup(dest), /not empty/);
    const st = db.stats();
    assert.equal(typeof st.walWrites, "number"); assert.ok(st.walBytes > 0);   // v0.2 stats keys still present
    db.close();
  } finally { rm(dir); rm(path.dirname(dest)); }
});
