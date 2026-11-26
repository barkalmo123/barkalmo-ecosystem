import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { BarkalmoEngine } from "../src/engine.js";

const writer = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures/crash-writer.js");

function runAndKill(dir, startSeq, minAcks, extraMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [writer, dir, String(startSeq)], { stdio: ["ignore", "pipe", "inherit"] });
    let buf = "", acked = [], killed = false;
    child.stdout.on("data", d => {
      buf += d;
      const lines = buf.split("\n"); buf = lines.pop();
      for (const l of lines) if (l.startsWith("ACK ")) acked.push(Number(l.slice(4)));
      if (!killed && acked.length >= minAcks) { killed = true; setTimeout(() => child.kill("SIGKILL"), extraMs); }
    });
    child.on("exit", () => resolve(acked));
    child.on("error", reject);
    setTimeout(() => { if (!killed) { child.kill("SIGKILL"); reject(new Error("writer produced too few acks")); } }, 20_000).unref();
  });
}

test("kill -9 during continuous writes: every acknowledged write survives, indexes are consistent, and writing resumes", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bdb-crash-"));
  try {
    let next = 0, totalAcked = 0;
    for (const [minAcks, extra] of [[150, 0], [60, 15], [200, 5]]) {
      const acked = await runAndKill(dir, next, minAcks, extra);
      totalAcked += acked.length;
      const db = new BarkalmoEngine(dir, { walSegmentBytes: 20_000 });
      try {
        for (const seq of acked) {
          assert.ok(db.get("p", "rows", "r" + seq), `acknowledged write r${seq} was lost`);
          const viaIndex = db.find("p", "rows", { where: { seq } });
          assert.equal(viaIndex.length, 1, `index lookup for seq ${seq}`);
        }
        const rows = db.stats().documents;
        const batches = db.find("p", "batch", { limit: 500 }).length;
        assert.ok(db.find("p", "rows", { limit: 100000 }).length >= acked.length);
        assert.equal(batches % 3, 0, "a batch must be all-or-nothing");
        const v = db.verify();
        assert.equal(v.ok, true, JSON.stringify(v));
        const last = Math.max(...acked);
        next = last + 1;
        // a grp index range/equality scan agrees with a full scan
        const viaIdx = db.find("p", "rows", { where: { grp: "g3" }, limit: 100000 }).map(d => d._id).sort();
        const viaScan = [...db.iterate("p", "rows", {})].filter(([, d]) => d.grp === "g3").map(([id]) => id).sort();
        assert.deepEqual(viaIdx, viaScan);
        assert.ok(rows >= acked.length);
      } finally { db.close(); }
    }
    assert.ok(totalAcked >= 400, "should have exercised hundreds of acknowledged writes");
    assert.ok(fs.readdirSync(path.join(dir, "wal")).length > 3, "WAL should have rotated during the run");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
