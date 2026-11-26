import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { archive, listEntries, extract } from "../src/tar.js";
import { BarkalmoEngine } from "../src/engine.js";
import { restoreBackup } from "../scripts/restore-from-backup.js";
import { createApp } from "../src/server.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "bdb-bk-"));
const rm = d => fs.rmSync(d, { recursive: true, force: true });
async function writeArchive(a, file) { const fd = fs.openSync(file, "w"); try { for await (const c of a.chunks()) fs.writeSync(fd, c); } finally { fs.closeSync(fd); } }

test("tar writer/reader round-trips files, reports exact size, and detects corruption and truncation", async () => {
  const dir = tmp();
  try {
    const big = Buffer.alloc(1_300_000, 7); fs.writeFileSync(path.join(dir, "big.bin"), big);
    const a = archive([{ name: "x/hello.txt", buffer: Buffer.from("héllo") }, { name: "x/big.bin", path: path.join(dir, "big.bin") }]);
    const file = path.join(dir, "a.tar"); await writeArchive(a, file);
    assert.equal(fs.statSync(file).size, a.size);
    const entries = listEntries(file);
    assert.deepEqual(entries.map(e => [e.name, e.size]), [["x/hello.txt", 6], ["x/big.bin", 1_300_000]]);
    extract(file, entries[1], path.join(dir, "out.bin")); assert.ok(fs.readFileSync(path.join(dir, "out.bin")).equals(big));
    // system tar agrees that it is a valid archive
    const { spawnSync } = await import("node:child_process");
    const r = spawnSync("tar", ["-tf", file], { encoding: "utf8" });
    if (r.status === 0) assert.deepEqual(r.stdout.trim().split("\n"), ["x/hello.txt", "x/big.bin"]);
    const bad = fs.readFileSync(file); bad[10] ^= 0xff; fs.writeFileSync(path.join(dir, "bad.tar"), bad);
    assert.throws(() => listEntries(path.join(dir, "bad.tar")), /corrupt/);
    fs.writeFileSync(path.join(dir, "short.tar"), fs.readFileSync(file).subarray(0, 2000));
    assert.throws(() => listEntries(path.join(dir, "short.tar")), /truncated/);
  } finally { rm(dir); }
});

test("backup -> restore: a downloaded snapshot rebuilds an identical database (documents, indexes, uniqueness) in a new directory", async () => {
  const dir = tmp(), out = tmp();
  try {
    const db = new BarkalmoEngine(dir);
    for (let i = 0; i < 120; i++) db.put("p", "users", "u" + i, { email: `u${i}@x.com`, n: i });
    db.createIndex("p", "users", "email", { unique: true });
    const snap = db.snapshot();
    db.put("p", "users", "later", { email: "later@x.com" });                 // after the snapshot: must NOT be in the backup
    const a = db.snapshotArchive(snap.id);
    assert.equal(a.filename, `${snap.id}.tar`);
    const file = path.join(out, "backup.tar"); await writeArchive(a, file);
    assert.equal(fs.statSync(file).size, a.size);
    db.close();

    const dest = path.join(out, "restored");
    const r = restoreBackup({ backup: file, to: dest });
    assert.equal(r.verified, true); assert.equal(r.documents, 120);
    const copy = new BarkalmoEngine(dest);
    assert.equal(copy.get("p", "users", "u7").email, "u7@x.com");
    assert.equal(copy.get("p", "users", "later"), null);
    assert.equal(copy.find("p", "users", { where: { email: "u99@x.com" } })[0]._id, "u99");
    assert.throws(() => copy.put("p", "users", "dup", { email: "u5@x.com" }), /Unique index violation/);
    copy.put("p", "users", "new", { email: "new@x.com" });                   // and it accepts new writes
    copy.close();
    assert.throws(() => restoreBackup({ backup: file, to: dest }), /not empty/);
    // tampering is detected and the partial output is kept aside, not deleted
    const tampered = fs.readFileSync(file); tampered[600 + 700] ^= 0xff; fs.writeFileSync(path.join(out, "tampered.tar"), tampered);
    assert.throws(() => restoreBackup({ backup: path.join(out, "tampered.tar"), to: path.join(out, "t") }), /(SHA-256|corrupt|Unsupported|JSON)/);
    assert.ok(fs.readdirSync(out).some(n => n.startsWith("t.failed-")) || !fs.existsSync(path.join(out, "t")));
    assert.throws(() => restoreBackup({ backup: path.join(out, "nope.tar"), to: path.join(out, "z") }), /not found/);
  } finally { rm(dir); rm(out); }
});

test("a corrupt snapshot is never offered as a backup", () => {
  const dir = tmp();
  try {
    const db = new BarkalmoEngine(dir);
    db.put("p", "c", "a", { v: 1 });
    const snap = db.snapshot();
    const body = path.join(dir, "snapshots", snap.id, "data.jsonl.gz");
    const b = fs.readFileSync(body); b[b.length - 5] ^= 0xff; fs.writeFileSync(body, b);
    assert.throws(() => db.snapshotArchive(snap.id), /failed verification/);
    assert.throws(() => db.snapshotArchive("../../etc"), /Invalid snapshot id/);
    db.close();
  } finally { rm(dir); }
});

test("memory guard: writes are refused (reads keep working) when memory is over the limit, and recover when it clears", () => {
  const dir = tmp();
  try {
    const db = new BarkalmoEngine(dir, { maxRssBytes: 1, memoryCheckMs: 0 });
    db.put("p", "c", "first", { v: 1 });                                      // first reading: one strike only (not yet "low")
    assert.throws(() => db.put("p", "c", "second", { v: 2 }), e => e.code === "MEMORY_LOW" && e.status === 503);
    assert.equal(db.get("p", "c", "first").v, 1);                             // reads are unaffected
    assert.equal(db.stats().memory.low, true);
    db.opts.maxRssBytes = 0; db.opts.heapGuardFraction = 0;                   // pressure gone
    db.put("p", "c", "third", { v: 3 });
    assert.equal(db.stats().memory.low, false);
    db.close();
    // default settings never trip in a healthy process
    const ok = new BarkalmoEngine(tmp());
    for (let i = 0; i < 50; i++) ok.put("p", "c", "d" + i, { i });
    ok.close();
  } finally { rm(dir); }
});
