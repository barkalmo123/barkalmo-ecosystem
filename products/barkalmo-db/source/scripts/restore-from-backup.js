#!/usr/bin/env node
/**
 * Restore a downloaded backup archive (from the dashboard or GET /admin/storage/snapshots/:id/download)
 * into a NEW data directory.
 *
 *   node scripts/restore-from-backup.js --backup snap-000000000123.tar --to /var/data/restored
 *
 * The destination must not exist or must be empty. The archive's SHA-256 checksum is verified, the result is opened and its
 * counts compared with the manifest. Afterwards point DATA_DIR at the new directory and start the service.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { pathToFileURL } from "node:url";
import { listEntries, extract } from "../src/tar.js";
import { BarkalmoEngine, ENGINE_VERSION, FORMAT_VERSION } from "../src/engine.js";

const pad = n => String(n).padStart(12, "0");

export function restoreBackup({ backup, to }) {
  const dest = path.resolve(to);
  if (!fs.existsSync(backup)) throw new Error(`Backup file not found: ${backup}`);
  if (fs.existsSync(dest) && fs.readdirSync(dest).length) throw new Error(`Destination ${dest} exists and is not empty; refusing to overwrite`);
  const entries = listEntries(backup);
  const manifestEntry = entries.find(e => /\/manifest\.json$/.test(e.name)), bodyEntry = entries.find(e => /\/data\.jsonl\.gz$/.test(e.name));
  if (!manifestEntry || !bodyEntry) throw new Error("This does not look like a Barkalmo DB backup (manifest.json or data.jsonl.gz missing)");
  fs.mkdirSync(dest, { recursive: true, mode: 0o700 });
  try {
    const tmp = path.join(dest, "snapshots", ".restore-tmp");
    fs.mkdirSync(tmp, { recursive: true, mode: 0o700 });
    extract(backup, manifestEntry, path.join(tmp, "manifest.json"));
    const manifest = JSON.parse(fs.readFileSync(path.join(tmp, "manifest.json"), "utf8"));
    if (manifest.format !== "bdb-snapshot-1" || !Number.isInteger(manifest.lsn) || !manifest.body?.sha256) throw new Error("Unsupported backup manifest");
    extract(backup, bodyEntry, path.join(tmp, "data.jsonl.gz"));
    const body = fs.readFileSync(path.join(tmp, "data.jsonl.gz"));
    if (body.length !== manifest.body.bytes || crypto.createHash("sha256").update(body).digest("hex") !== manifest.body.sha256) throw new Error("Backup data failed its SHA-256 check (the file is damaged or was modified)");
    fs.renameSync(tmp, path.join(dest, "snapshots", `snap-${pad(manifest.lsn)}`));
    for (const d of ["wal", "indexes"]) fs.mkdirSync(path.join(dest, d), { recursive: true, mode: 0o700 });
    fs.writeFileSync(path.join(dest, "FORMAT"), JSON.stringify({ format: FORMAT_VERSION, engine: ENGINE_VERSION, createdAt: new Date().toISOString() }));
    fs.writeFileSync(path.join(dest, "wal", `wal-${pad(manifest.lsn + 1)}.log`), "", { mode: 0o600 });
    const db = new BarkalmoEngine(dest, { lock: false });
    try {
      const st = db.stats();
      if (st.documents !== manifest.counts.documents || st.lsn !== manifest.lsn) throw new Error("Restored data does not match the manifest counts");
      const result = { destination: dest, lsn: st.lsn, documents: st.documents, projects: st.projects, snapshotTakenAt: manifest.ts, verified: true };
      fs.writeFileSync(path.join(dest, "RESTORE.json"), JSON.stringify({ ...result, restoredAt: new Date().toISOString(), from: path.basename(backup) }, null, 2));
      return result;
    } finally { db.close(); }
  } catch (e) {
    const failed = `${dest}.failed-${new Date().toISOString().replace(/[-:.TZ]/g, "")}`;
    try { fs.renameSync(dest, failed); e.message += ` (partial output kept at ${failed})`; } catch { /* leave in place */ }
    throw e;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = process.argv.slice(2), opt = n => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : undefined; };
  if (!opt("--backup") || !opt("--to")) { console.log("Usage: node scripts/restore-from-backup.js --backup <file.tar> --to <new data directory>"); process.exit(2); }
  try { console.log(JSON.stringify(restoreBackup({ backup: opt("--backup"), to: opt("--to") }), null, 2)); console.log("\nRestore complete and verified. Point DATA_DIR at this directory and start the service."); }
  catch (e) { console.error("RESTORE FAILED:", e.message); process.exit(1); }
}
