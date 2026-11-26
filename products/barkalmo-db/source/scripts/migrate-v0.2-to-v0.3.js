#!/usr/bin/env node
/**
 * Migrate a Barkalmo DB v0.2 data directory into a NEW v0.3 data directory.
 *
 *   node scripts/migrate-v0.2-to-v0.3.js --from /var/data --to /var/data/v0.3 [--dry-run] [--skip-invalid] [--force-live]
 *
 * Guarantees
 *   - The v0.2 directory is only READ. SHA-256 of engine.wal and control-plane.json is recorded before and
 *     after, and the run fails if they differ.
 *   - The destination must not exist or must be empty; it is never overwritten.
 *   - The result is verified by re-opening it and comparing every document, index definition and
 *     control-plane record with what the v0.2 WAL replays to.
 *   - On failure the partial destination is renamed to <to>.failed-<timestamp> (never deleted).
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { pathToFileURL } from "node:url";
import { BarkalmoEngine } from "../src/engine.js";
import { ControlPlane, SYS } from "../src/control.js";

const NAME_RE = /^[a-zA-Z0-9_-]{1,100}$/;
const sha256 = d => crypto.createHash("sha256").update(d).digest("hex");
const fileHash = f => (fs.existsSync(f) ? sha256(fs.readFileSync(f)) : null);
const ck = (p, c) => `${p}\u0000${c}`;

function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map(k => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}`;
  return JSON.stringify(v);
}

/** Digest of (docs, index defs) independent of insertion order. */
function digest(docsByCollection, defs) {
  const h = crypto.createHash("sha256");
  for (const key of [...docsByCollection.keys()].sort()) {
    const docs = docsByCollection.get(key);
    h.update(`C|${key}|${docs.size}\n`);
    for (const id of [...docs.keys()].sort()) h.update(`D|${id}|${canonical(docs.get(id))}\n`);
  }
  for (const d of [...defs].sort()) h.update(`I|${d}\n`);
  return h.digest("hex");
}

function validOp(op) {
  return op && ["put", "delete"].includes(op.op) && [op.project, op.collection, op.id].every(v => typeof v === "string" && NAME_RE.test(v)) &&
    (op.op === "delete" || (op.document && typeof op.document === "object" && !Array.isArray(op.document)));
}

/** Replays a v0.1/v0.2 engine.wal exactly like the v0.2 engine did. */
export function readLegacyWal(walPath) {
  const docs = new Map();       // "p\0c" -> Map(id -> doc)
  const defs = new Map();       // "p\0c\0field" -> unique
  const report = { lines: 0, valid: 0, invalid: 0, v1Records: 0, v2Records: 0, invalidLines: [] };
  const apply = op => {
    const k = ck(op.project, op.collection);
    if (!docs.has(k)) docs.set(k, new Map());
    if (op.op === "put") docs.get(k).set(op.id, op.document); else docs.get(k).delete(op.id);
  };
  const text = fs.readFileSync(walPath, "utf8");
  text.split("\n").forEach((line, i) => {
    if (!line.trim()) return;
    report.lines++;
    try {
      const parsed = JSON.parse(line);
      let payload, kind;
      if (parsed?.version === 2 && parsed.payload && parsed.checksum === sha256(JSON.stringify(parsed.payload))) { payload = parsed.payload; kind = 2; }
      else if (parsed && ["put", "delete"].includes(parsed.op)) { payload = parsed; kind = 1; }
      else throw new Error("invalid envelope");
      if (payload.op === "index_create") {
        if (![payload.project, payload.collection].every(v => typeof v === "string" && NAME_RE.test(v)) || typeof payload.field !== "string" || !/^[a-zA-Z0-9_]{1,100}$/.test(payload.field)) throw new Error("invalid index");
        const key = `${ck(payload.project, payload.collection)}\u0000${payload.field}`;
        if (!defs.has(key)) defs.set(key, !!payload.unique);
        if (!docs.has(ck(payload.project, payload.collection))) docs.set(ck(payload.project, payload.collection), new Map());
      } else {
        const ops = payload.op === "batch" ? payload.operations : [payload];
        if (!Array.isArray(ops) || !ops.length || ops.length > 100 || !ops.every(validOp)) throw new Error("invalid operations");
        for (const op of ops) apply(op);
      }
      report.valid++; kind === 1 ? report.v1Records++ : report.v2Records++;
    } catch { report.invalid++; if (report.invalidLines.length < 20) report.invalidLines.push(i + 1); }
  });
  return { docs, defs, report };
}

export function migrate({ from, to, dryRun = false, skipInvalid = false, forceLive = false, log = () => {} }) {
  const src = path.resolve(from), dest = path.resolve(to);
  const walPath = path.join(src, "engine.wal"), cpPath = path.join(src, "control-plane.json");
  if (!fs.existsSync(walPath)) throw new Error(`No v0.2 engine.wal found in ${src}`);
  if (dest === src) throw new Error("--to must be different from --from");
  if (fs.existsSync(path.join(src, "wal")) && fs.existsSync(path.join(src, "FORMAT"))) throw new Error(`${src} already looks like a v0.3 data directory`);
  if (!forceLive && Date.now() - fs.statSync(walPath).mtimeMs < 5000) throw new Error("engine.wal was modified in the last 5 seconds. Stop the v0.2 service first (or pass --force-live if you are sure it is idle).");
  if (!dryRun && fs.existsSync(dest) && fs.readdirSync(dest).length) throw new Error(`Destination ${dest} exists and is not empty; refusing to overwrite`);

  const before = { wal: fileHash(walPath), controlPlane: fileHash(cpPath) };
  log(`Reading v0.2 WAL (${fs.statSync(walPath).size} bytes)...`);
  const { docs, defs, report } = readLegacyWal(walPath);
  let legacyControl = { projects: {}, apiKeys: {} };
  if (fs.existsSync(cpPath)) {
    try { legacyControl = JSON.parse(fs.readFileSync(cpPath, "utf8")); } catch { throw new Error("control-plane.json is not valid JSON; restore it from a backup before migrating"); }
  }
  let documents = 0;
  for (const m of docs.values()) documents += m.size;
  const summary = {
    source: src, destination: dest, dryRun, wal: report, documents, collections: docs.size, indexDefinitions: defs.size,
    controlPlane: { projects: Object.keys(legacyControl.projects ?? {}).length, apiKeys: Object.keys(legacyControl.apiKeys ?? {}).length },
    skippedIndexes: []
  };
  if (report.invalid && !skipInvalid) {
    summary.note = `${report.invalid} WAL line(s) failed validation (v0.2 would also have ignored them). Re-run with --skip-invalid to migrate without them.`;
    if (!dryRun) throw Object.assign(new Error(summary.note), { summary });
  }
  if (dryRun) { summary.sourceUnchanged = before.wal === fileHash(walPath); return summary; }

  let engine = null, createdDest = !fs.existsSync(dest);
  try {
    log(`Writing v0.3 data directory ${dest}...`);
    engine = new BarkalmoEngine(dest);
    const ops = [];
    const flush = () => { if (ops.length) { engine.transact(ops.splice(0, ops.length)); } };
    for (const [key, map] of docs) {
      const [project, collection] = key.split("\u0000");
      for (const [id, document] of map) { ops.push({ op: "put", project, collection, id, document }); if (ops.length === 100) flush(); }
    }
    flush();
    for (const [key, unique] of defs) {
      const [project, collection, field] = key.split("\u0000");
      try { engine.createIndex(project, collection, field, { unique }); }
      catch (e) {
        if (!skipInvalid) throw new Error(`Cannot recreate index ${collection}.${field}: ${e.message} (use --skip-invalid to skip it)`);
        summary.skippedIndexes.push({ project, collection, field, reason: e.message });
      }
    }
    const control = new ControlPlane(engine, { registrationMode: "approval" });
    summary.controlPlaneImport = control.importLegacy(legacyControl);
    engine.snapshot();
    engine.close(); engine = null;

    // ---- verification against the v0.2 replay ----
    log("Verifying migrated data...");
    const check = new BarkalmoEngine(dest);
    try {
      const got = new Map();
      for (const [key, map] of docs) {
        const [project, collection] = key.split("\u0000");
        const m = new Map();
        for (const id of map.keys()) m.set(id, check.get(project, collection, id));
        got.set(key, m);
        const live = check.store.collection(project, collection, false);
        if ((live?.size ?? 0) !== map.size) throw new Error(`Verification failed: ${collection} has ${live?.size ?? 0} documents, expected ${map.size}`);
        for (const [id, doc] of map) if (!isDeepStrictEqual(JSON.parse(JSON.stringify(doc)), m.get(id))) throw new Error(`Verification failed: document ${collection}/${id} differs`);
      }
      const expectDefs = [...defs.keys()].filter(k => !summary.skippedIndexes.some(s => `${s.project}\u0000${s.collection}\u0000${s.field}` === k)).map(k => k.replaceAll("\u0000", "/") + `/${defs.get(k)}`);
      const gotDefs = [];
      for (const [key, list] of check.store.defs) { const [p, c] = key.split("\u0000"); if (p === SYS) continue; for (const d of list) gotDefs.push(`${p}/${c}/${d.field}/${d.unique}`); }
      if (!isDeepStrictEqual([...expectDefs].sort(), gotDefs.sort())) throw new Error("Verification failed: index definitions differ");
      summary.dataDigest = digest(docs, expectDefs);
      summary.dataDigestMigrated = digest(got, gotDefs);
      if (summary.dataDigest !== summary.dataDigestMigrated) throw new Error("Verification failed: data digest mismatch");
      const cp = new ControlPlane(check, { registrationMode: "approval" });
      const migratedProjects = cp.listProjects().filter(p => p.migratedFrom === "0.2").length;
      if (migratedProjects !== summary.controlPlane.projects) throw new Error(`Verification failed: ${migratedProjects} projects migrated, expected ${summary.controlPlane.projects}`);
      for (const [hash, k] of Object.entries(legacyControl.apiKeys ?? {})) {
        const rec = check.find(SYS, "keys", { where: { hash }, limit: 1 })[0];
        if (!rec || rec.projectId !== k.projectId || Boolean(rec.revokedAt) !== Boolean(k.revoked)) throw new Error("Verification failed: an API key record differs");
      }
      const integrity = check.verify();
      if (!integrity.ok) throw new Error("Verification failed: engine integrity check reported problems");
      summary.verified = true;
      summary.lsn = check.lsn;
    } finally { check.close(); }

    const after = { wal: fileHash(walPath), controlPlane: fileHash(cpPath) };
    summary.sourceUnchanged = before.wal === after.wal && before.controlPlane === after.controlPlane;
    summary.sourceHashes = before;
    if (!summary.sourceUnchanged) throw new Error("The v0.2 source files changed during migration (is the v0.2 service still running?). Discard this output and retry after stopping it.");
    fs.writeFileSync(path.join(dest, "MIGRATION-REPORT.json"), JSON.stringify({ ...summary, migratedAt: new Date().toISOString() }, null, 2));
    return summary;
  } catch (e) {
    try { engine?.close(); } catch { /* ignore */ }
    if (createdDest || fs.existsSync(dest)) {
      const failed = `${dest}.failed-${new Date().toISOString().replace(/[-:.TZ]/g, "")}`;
      try { fs.renameSync(dest, failed); e.message += ` (partial output kept at ${failed})`; } catch { /* leave in place */ }
    }
    throw e;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const opt = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  if (args.includes("--help") || !opt("--from") || !opt("--to")) {
    console.log("Usage: node scripts/migrate-v0.2-to-v0.3.js --from <v0.2 DATA_DIR> --to <new v0.3 DATA_DIR> [--dry-run] [--skip-invalid] [--force-live]");
    process.exit(args.includes("--help") ? 0 : 2);
  }
  try {
    const s = migrate({ from: opt("--from"), to: opt("--to"), dryRun: args.includes("--dry-run"), skipInvalid: args.includes("--skip-invalid"), forceLive: args.includes("--force-live"), log: m => console.log(m) });
    console.log(JSON.stringify(s, null, 2));
    console.log(s.dryRun ? "\nDry run complete. Nothing was written." : "\nMigration complete and verified. The v0.2 directory was not modified.");
  } catch (e) {
    console.error("MIGRATION FAILED:", e.message);
    if (e.summary) console.error(JSON.stringify(e.summary, null, 2));
    process.exit(1);
  }
}
