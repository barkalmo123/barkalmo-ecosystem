#!/usr/bin/env node
/**
 * End-to-end recovery self-check. Uses a throw-away temp directory only - it never touches DATA_DIR.
 *   npm run verify:recovery
 * Scenarios: kill -9 crash, snapshot, point-in-time restore, compaction/prune, index corruption, v0.2 migration.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { BarkalmoEngine } from "../src/engine.js";
import { migrate } from "./migrate-v0.2-to-v0.3.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bdb-verify-"));
let failures = 0;
const check = (name, cond, extra = "") => { console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra ? "  (" + extra + ")" : ""}`); if (!cond) failures++; };

function crashRun(dir) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(root, "test/fixtures/crash-writer.js"), dir, "0"], { stdio: ["ignore", "pipe", "inherit"] });
    const acked = []; let buf = "", killed = false;
    child.stdout.on("data", d => {
      buf += d; const lines = buf.split("\n"); buf = lines.pop();
      for (const l of lines) if (l.startsWith("ACK ")) acked.push(Number(l.slice(4)));
      if (!killed && acked.length >= 300) { killed = true; child.kill("SIGKILL"); }
    });
    child.on("exit", () => resolve(acked));
    child.on("error", reject);
  });
}

try {
  // 1. crash
  const crashDir = path.join(tmp, "crash");
  const acked = await crashRun(crashDir);
  let db = new BarkalmoEngine(crashDir, { walSegmentBytes: 20_000 });
  const lost = acked.filter(s => !db.get("p", "rows", "r" + s));
  check("kill -9 mid-write: no acknowledged write lost", lost.length === 0, `${acked.length} acknowledged writes, WAL segments: ${db.listSegments().length}`);
  check("after crash: indexes consistent / WAL, indexes, snapshots verify", db.verify().ok, `indexes rebuilt: ${db.recovery.indexesRebuilt}, torn tail bytes dropped: ${db.recovery.truncatedTailBytes}`);

  // 2. snapshot + PITR
  const snap = db.snapshot();
  const markLsn = db.lsn, docsAtMark = db.stats().documents;
  for (let i = 0; i < 50; i++) db.put("p", "late", "l" + i, { i });
  const out = path.join(tmp, "restore");
  const r = db.pointInTimeRestore(out, { lsn: markLsn });
  check("PITR builds a verified separate directory at the requested LSN", r.verified && r.lsn === markLsn && r.documents === docsAtMark, `lsn ${r.lsn}, base ${r.baseSnapshot}`);
  check("PITR leaves the live database untouched", db.find("p", "late", { limit: 100 }).length === 50);
  check("snapshot verifies", db.verifySnapshot(snap.id).ok);

  // 3. compaction
  const segsBefore = db.listSegments().length;
  const dry = db.compact({ retainSnapshots: 1 });
  check("compaction dry run deletes nothing", dry.dryRun && db.listSegments().length === segsBefore, `${dry.segments.eligible.length} segment(s) would be eligible`);
  const real = db.compact({ dryRun: false, prune: true, retainSnapshots: 1 });
  const lsn = db.lsn, docs = db.stats().documents;
  db.close();
  db = new BarkalmoEngine(crashDir, { walSegmentBytes: 20_000 });
  check("after prune + restart: same LSN and document count", db.lsn === lsn && db.stats().documents === docs, `pruned ${real.segments.deleted.length} segment(s), reclaimed ${real.bytesReclaimed} bytes`);

  // 4. index corruption
  db.close();
  const idxDir = path.join(crashDir, "indexes");
  const f = path.join(idxDir, fs.readdirSync(idxDir).find(n => n.endsWith(".bt")));
  const buf = fs.readFileSync(f); buf[8192 + 40] ^= 0xff; fs.writeFileSync(f, buf);
  db = new BarkalmoEngine(crashDir, { walSegmentBytes: 20_000 });
  check("corrupted index file detected and rebuilt automatically", db.recovery.indexesRebuilt >= 1 && db.verify().ok);
  db.close();

  // 5. migration from genuine v0.2 data
  const { BarkalmoEngine: V02 } = await import(path.join(root, "rollback/v0.2/src/engine.js"));
  const src = path.join(tmp, "v02");
  const old = new V02(src);
  for (let i = 0; i < 200; i++) old.put("prj_1111aaaa2222bbbb", "items", "i" + i, { n: i, tag: "t" + (i % 5) });
  old.createIndex("prj_1111aaaa2222bbbb", "items", "tag");
  fs.writeFileSync(path.join(src, "control-plane.json"), JSON.stringify({ projects: {}, apiKeys: {} }));
  const past = new Date(Date.now() - 60_000);
  for (const n of ["engine.wal", "control-plane.json"]) fs.utimesSync(path.join(src, n), past, past);
  const m = migrate({ from: src, to: path.join(tmp, "v03") });
  check("v0.2 -> v0.3 migration verified; v0.2 source byte-identical", m.verified && m.sourceUnchanged && m.dataDigest === m.dataDigestMigrated, `${m.documents} documents`);
  check("rollback baseline: v0.2 engine still opens the original directory", new V02(src).find("prj_1111aaaa2222bbbb", "items", { limit: 500 }).length === 200);
} catch (e) {
  console.error("FAIL  unexpected error:", e);
  failures++;
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(failures ? `\n${failures} check(s) FAILED` : "\nAll recovery checks passed.");
process.exit(failures ? 1 : 0);
