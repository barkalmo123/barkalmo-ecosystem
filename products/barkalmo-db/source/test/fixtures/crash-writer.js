// Child process used by crash.test.js: writes documents forever and reports each ACKNOWLEDGED write on fd 1.
import fs from "node:fs";
import { BarkalmoEngine } from "../../src/engine.js";

const [dir, startSeq] = [process.argv[2], Number(process.argv[3] || 0)];
const db = new BarkalmoEngine(dir, { walSegmentBytes: 20_000 });
db.createIndex("p", "rows", "seq", { unique: true });
db.createIndex("p", "rows", "grp");
for (let seq = startSeq; ; seq++) {
  if (seq % 25 === 24) db.transact([1, 2, 3].map(k => ({ op: "put", project: "p", collection: "batch", id: `b${seq}-${k}`, document: { seq, k } })));
  db.put("p", "rows", "r" + seq, { seq, grp: "g" + (seq % 7), pad: "x".repeat(40) });
  fs.writeSync(1, `ACK ${seq}\n`);       // synchronous: only printed after the WAL fsync returned
}
