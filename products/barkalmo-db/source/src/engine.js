import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import zlib from "node:zlib";
import v8 from "node:v8";
import { archive } from "./tar.js";
import { BTree } from "./btree.js";
import { EngineError } from "./errors.js";
import { validateWhere, matchWhere, isPrimitive, isOperatorMap } from "./filter.js";

/**
 * Barkalmo Engine v0.3 (experimental, single-node, single-process).
 *
 * Durability model
 *   - Every commit is one checksummed WAL record (JSON line) appended to the active
 *     segment and fsync'd before it is applied to memory or acknowledged.
 *   - Documents live in memory (rebuilt from snapshot + WAL at startup). Secondary
 *     indexes live on disk as copy-on-write B+trees and are DERIVED data: after an
 *     unclean shutdown any index that may be behind the WAL is rebuilt from documents.
 *   - Snapshots are checksummed, gzip-compressed full dumps tagged with the LSN they cover.
 *   - Point-in-time recovery builds a NEW data directory; it never touches the live one.
 */

export const ENGINE_VERSION = "0.3.0";
export const FORMAT_VERSION = 3;

const NAME_RE = /^[a-zA-Z0-9_-]{1,100}$/;
const FIELD_RE = /^[a-zA-Z0-9_]{1,100}$/;
const MAX_DOC_BYTES = 1_000_000;
const MAX_BATCH = 100;
const MAX_INDEXED_STRING = 400;
const SEP = "\u0000";

const pad = n => String(n).padStart(12, "0");
const sha256 = data => crypto.createHash("sha256").update(data).digest("hex");
const ikey = (p, c, f) => `${p}${SEP}${c}${SEP}${f}`;
const ckey = (p, c) => `${p}${SEP}${c}`;
const idOf = key => key.slice(key.lastIndexOf(SEP) + 1);

function fsyncDir(dir) {
  try { const fd = fs.openSync(dir, "r"); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); } } catch { /* not supported everywhere */ }
}

function atomicWrite(file, content) {
  const tmp = `${file}.tmp-${process.pid}`;
  const fd = fs.openSync(tmp, "w", 0o600);
  try { fs.writeSync(fd, content); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
  fsyncDir(path.dirname(file));
}

// ---------------------------------------------------------------------------------
// Sortable index key encoding
// ---------------------------------------------------------------------------------
const f64 = new DataView(new ArrayBuffer(8));

/** Order-preserving string encoding of a primitive; null when the value is not indexable. */
export function encodeIndexValue(v) {
  if (v === null) return "0";
  switch (typeof v) {
    case "boolean": return v ? "11" : "10";
    case "number": {
      if (!Number.isFinite(v)) return null;
      f64.setFloat64(0, v === 0 ? 0 : v);
      let hi = f64.getUint32(0), lo = f64.getUint32(4);
      if (hi & 0x80000000) { hi = ~hi >>> 0; lo = ~lo >>> 0; } else hi = (hi | 0x80000000) >>> 0;
      return "2" + hi.toString(16).padStart(8, "0") + lo.toString(16).padStart(8, "0");
    }
    case "string":
      if (v.length > MAX_INDEXED_STRING) throw new EngineError(`Indexed string value is too long (max ${MAX_INDEXED_STRING} characters)`, "INVALID");
      return "3" + v.replace(/[\u0000\u0001]/g, c => (c === "\u0000" ? "\u0001\u0001" : "\u0001\u0002"));
    default: return null;
  }
}

const tagOf = v => (typeof v === "number" ? "2" : "3");

// ---------------------------------------------------------------------------------
// In-memory document state (shared by the engine, recovery, PITR and snapshots)
// ---------------------------------------------------------------------------------
export class StateStore {
  constructor() { this.docs = new Map(); this.defs = new Map(); this.projectStats = new Map(); }

  static docSize(doc) { return Buffer.byteLength(JSON.stringify(doc)); }

  collection(project, collection, create = false) {
    let cols = this.docs.get(project);
    if (!cols) { if (!create) return null; cols = new Map(); this.docs.set(project, cols); }
    let docs = cols.get(collection);
    if (!docs) { if (!create) return null; docs = new Map(); cols.set(collection, docs); }
    return docs;
  }

  get(project, collection, id) { return this.docs.get(project)?.get(collection)?.get(id); }
  defsFor(project, collection) { return this.defs.get(ckey(project, collection)) ?? []; }

  #stat(project) {
    let s = this.projectStats.get(project);
    if (!s) { s = { documents: 0, bytes: 0 }; this.projectStats.set(project, s); }
    return s;
  }

  addDef(project, collection, field, unique) {
    const defs = this.defsFor(project, collection);
    if (defs.some(d => d.field === field)) return false;
    defs.push({ field, unique: !!unique });
    this.defs.set(ckey(project, collection), defs);
    return true;
  }

  #applyOne(op) {
    const docs = this.collection(op.project, op.collection, true);
    const prev = docs.get(op.id);
    const stat = this.#stat(op.project);
    if (prev !== undefined) { stat.documents--; stat.bytes -= StateStore.docSize(prev); }
    if (op.op === "put") {
      docs.set(op.id, op.document);
      stat.documents++; stat.bytes += StateStore.docSize(op.document);
    } else docs.delete(op.id);
    return { project: op.project, collection: op.collection, id: op.id, prev, doc: op.op === "put" ? op.document : undefined };
  }

  /** Apply a validated WAL payload. Returns document changes (for index maintenance). */
  applyPayload(payload) {
    if (payload.op === "index_create") {
      this.collection(payload.project, payload.collection, true);
      const created = this.addDef(payload.project, payload.collection, payload.field, payload.unique);
      return { changes: [], index: created ? { project: payload.project, collection: payload.collection, field: payload.field, unique: !!payload.unique } : null };
    }
    return { changes: payload.operations.map(op => this.#applyOne(op)), index: null };
  }

  counts() {
    let projects = 0, collections = 0, documents = 0, indexes = 0;
    for (const cols of this.docs.values()) { projects++; collections += cols.size; for (const d of cols.values()) documents += d.size; }
    for (const defs of this.defs.values()) indexes += defs.length;
    return { projects, collections, documents, indexes };
  }
}

// ---------------------------------------------------------------------------------
// Snapshot files
// ---------------------------------------------------------------------------------
function writeSnapshot(snapshotsDir, store, lsn, ts) {
  const name = `snap-${pad(lsn)}`;
  const finalDir = path.join(snapshotsDir, name);
  if (fs.existsSync(finalDir)) return { ...readManifest(finalDir), existing: true };
  const tmpDir = path.join(snapshotsDir, `.tmp-${pad(lsn)}-${process.pid}-${Date.now()}`);
  fs.mkdirSync(tmpDir, { recursive: true, mode: 0o700 });
  try {
    const file = path.join(tmpDir, "data.jsonl.gz");
    const fd = fs.openSync(file, "w", 0o600);
    const hash = crypto.createHash("sha256");
    let bytes = 0, lines = [];
    const counts = { projects: 0, collections: 0, documents: 0, indexes: 0 };
    const flush = () => {
      if (!lines.length) return;
      const gz = zlib.gzipSync(Buffer.from(lines.join("\n") + "\n"));
      hash.update(gz); fs.writeSync(fd, gz); bytes += gz.length; lines = [];
    };
    try {
      for (const [key, defs] of store.defs) {
        const [p, c] = key.split(SEP);
        for (const d of defs) { lines.push(JSON.stringify({ t: "index", p, c, f: d.field, u: !!d.unique })); counts.indexes++; }
      }
      for (const [p, cols] of store.docs) {
        counts.projects++;
        for (const [c, docs] of cols) {
          counts.collections++;
          lines.push(JSON.stringify({ t: "coll", p, c }));
          for (const [id, doc] of docs) {
            lines.push(JSON.stringify({ t: "doc", p, c, i: id, d: doc }));
            counts.documents++;
            if (lines.length >= 2000) flush();
          }
        }
      }
      flush();
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    const manifest = {
      format: "bdb-snapshot-1", id: name, lsn, ts, engine: ENGINE_VERSION, counts,
      body: { file: "data.jsonl.gz", bytes, sha256: hash.digest("hex") }
    };
    atomicWrite(path.join(tmpDir, "manifest.json"), JSON.stringify(manifest, null, 2));
    fsyncDir(tmpDir);
    fs.renameSync(tmpDir, finalDir);
    fsyncDir(snapshotsDir);
    return manifest;
  } catch (e) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    throw e;
  }
}

function readManifest(dir) {
  const m = JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
  if (m.format !== "bdb-snapshot-1" || !Number.isInteger(m.lsn)) throw new Error("unsupported snapshot manifest");
  return m;
}

function loadSnapshotStore(dir) {
  const manifest = readManifest(dir);
  const raw = fs.readFileSync(path.join(dir, manifest.body.file));
  if (raw.length !== manifest.body.bytes || sha256(raw) !== manifest.body.sha256) throw new Error("snapshot body checksum mismatch");
  const store = new StateStore();
  const text = zlib.gunzipSync(raw).toString("utf8");
  for (const line of text.split("\n")) {
    if (!line) continue;
    const r = JSON.parse(line);
    if (r.t === "doc") store.applyPayload({ op: "batch", operations: [{ op: "put", project: r.p, collection: r.c, id: r.i, document: r.d }] });
    else if (r.t === "coll") store.collection(r.p, r.c, true);
    else if (r.t === "index") store.addDef(r.p, r.c, r.f, r.u);
  }
  const c = store.counts();
  for (const k of ["projects", "collections", "documents", "indexes"]) {
    if (c[k] !== manifest.counts[k]) throw new Error(`snapshot ${k} count mismatch (${c[k]} != ${manifest.counts[k]})`);
  }
  return { manifest, store };
}

// ---------------------------------------------------------------------------------
// Process lock (guards against two processes writing the same data directory)
// ---------------------------------------------------------------------------------
function acquireLock(dataDir) {
  const file = path.join(dataDir, "LOCK");
  const mine = JSON.stringify({ pid: process.pid, host: os.hostname(), ts: new Date().toISOString() });
  for (let attempt = 0; attempt < 2; attempt++) {
    try { fs.writeFileSync(file, mine, { flag: "wx", mode: 0o600 }); return file; }
    catch (e) {
      if (e.code !== "EEXIST") throw e;
      let info = null;
      try { info = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* corrupt lock => stale */ }
      let alive = false;
      // A lock from another host or from this very process id is treated as stale: a Render
      // disk is attached to one instance at a time and container pids are reused after restart.
      if (info && info.host === os.hostname() && info.pid !== process.pid) {
        try { process.kill(info.pid, 0); alive = true; } catch (err) { alive = err.code === "EPERM"; }
      }
      if (alive) throw new EngineError(`Data directory is locked by running process ${info.pid}. Stop it first.`, "LOCKED");
      fs.rmSync(file, { force: true });
    }
  }
  throw new EngineError("Could not acquire the data directory lock", "LOCKED");
}

// ---------------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------------
export class BarkalmoEngine {
  constructor(dataDir, opts = {}) {
    this.dataDir = path.resolve(dataDir);
    this.opts = {
      walSegmentBytes: opts.walSegmentBytes ?? 16 * 1024 * 1024,
      minFreeBytes: opts.minFreeBytes ?? 0,
      lock: opts.lock !== false,
      allowCorruptSkip: !!opts.allowCorruptSkip,
      verifyIndexesOnStart: opts.verifyIndexesOnStart !== false,
      indexCompactMinBytes: opts.indexCompactMinBytes ?? 32 * 1024 * 1024,
      maxRssBytes: opts.maxRssBytes ?? 0,
      heapGuardFraction: opts.heapGuardFraction ?? 0.92,
      memoryCheckMs: opts.memoryCheckMs ?? 2000,
      now: opts.now ?? (() => new Date())
    };
    this.walDir = path.join(this.dataDir, "wal");
    this.snapDir = path.join(this.dataDir, "snapshots");
    this.idxDir = path.join(this.dataDir, "indexes");
    this.store = new StateStore();
    this.trees = new Map();
    this.lsn = 0;
    this.writeCount = 0;
    this.indexAutoCompactions = 0; this.indexCompactionErrors = 0;
    this.walFd = null; this.activeSize = 0; this.activeName = null;
    this.closed = false; this.readOnlyReason = null; this.lockFile = null;
    this.disk = { at: 0, low: false, free: null, total: null };
    this.mem = { at: 0, strikes: 0, low: false };
    this.recovery = { validRecords: 0, ignoredRecords: 0, truncatedTailBytes: 0, snapshotLsn: null, snapshotsSkipped: [], indexesTrusted: 0, indexesRebuilt: 0, ms: 0 };

    fs.mkdirSync(this.dataDir, { recursive: true, mode: 0o700 });
    if (fs.existsSync(path.join(this.dataDir, "engine.wal")) && !fs.existsSync(this.walDir)) {
      throw new EngineError("This directory contains a v0.2 engine.wal. v0.3 will not open it in place. Run scripts/migrate-v0.2-to-v0.3.js to create a new v0.3 data directory (the v0.2 data is left untouched).", "LEGACY_DATA_DIR");
    }
    for (const d of [this.walDir, this.snapDir, this.idxDir]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
    if (this.opts.lock) this.lockFile = acquireLock(this.dataDir);
    try {
      this.#checkFormat();
      const started = Date.now();
      this.#recover();
      this.#loadIndexes();
      // After an operator-forced skip of corrupt records, pin the recovered state in a snapshot so later
      // restarts do not depend on the override.
      if (this.recovery.forcedGaps > 0) this.snapshot();
      this.recovery.ms = Date.now() - started;
    } catch (e) { this.#releaseLock(); throw e; }
  }

  // ---- housekeeping ----
  #checkFormat() {
    const file = path.join(this.dataDir, "FORMAT");
    if (fs.existsSync(file)) {
      const f = JSON.parse(fs.readFileSync(file, "utf8"));
      if (f.format !== FORMAT_VERSION) throw new EngineError(`Unsupported data format ${f.format}; this engine supports ${FORMAT_VERSION}`, "RECOVERY_FAILED");
    } else atomicWrite(file, JSON.stringify({ format: FORMAT_VERSION, engine: ENGINE_VERSION, createdAt: this.opts.now().toISOString() }));
    for (const f of fs.readdirSync(this.snapDir)) if (f.startsWith(".tmp-")) fs.rmSync(path.join(this.snapDir, f), { recursive: true, force: true });
  }

  #releaseLock() {
    if (this.lockFile) {
      try { const info = JSON.parse(fs.readFileSync(this.lockFile, "utf8")); if (info.pid === process.pid) fs.rmSync(this.lockFile, { force: true }); } catch { /* ignore */ }
      this.lockFile = null;
    }
  }

  #assertWritable() {
    if (this.closed) throw new EngineError("Engine is closed", "READ_ONLY");
    if (this.readOnlyReason) throw new EngineError(`Engine is read-only: ${this.readOnlyReason}`, "READ_ONLY");
    this.#checkDisk();
    this.#checkMemory();
  }

  /** Refuse writes (reads keep working) before the process runs out of memory, instead of being OOM-killed and restart-looping. */
  #checkMemory() {
    const t = Date.now();
    if (t - this.mem.at >= this.opts.memoryCheckMs) {
      this.mem.at = t;
      const m = process.memoryUsage();
      const heapLimit = v8.getHeapStatistics().heap_size_limit;
      const over = (this.opts.maxRssBytes > 0 && m.rss > this.opts.maxRssBytes) || (this.opts.heapGuardFraction > 0 && m.heapUsed > this.opts.heapGuardFraction * heapLimit);
      this.mem.strikes = over ? this.mem.strikes + 1 : 0;
      this.mem.low = this.mem.strikes >= 2;          // two consecutive readings, so a transient garbage spike does not trip it
      this.mem.rss = m.rss; this.mem.heapUsed = m.heapUsed; this.mem.heapLimit = heapLimit;
    }
    if (this.mem.low) throw new EngineError("Server memory is nearly full; writes are refused until memory is freed or the instance is upsized (reads still work)", "MEMORY_LOW");
  }

  #checkDisk() {
    const t = Date.now();
    if (t - this.disk.at >= 5000) {
      this.disk.at = t;
      try {
        const s = fs.statfsSync(this.dataDir);
        this.disk.free = Number(s.bavail) * Number(s.bsize);
        this.disk.total = Number(s.blocks) * Number(s.bsize);
        this.disk.low = this.opts.minFreeBytes > 0 && this.disk.free < this.opts.minFreeBytes;
      } catch { this.disk.low = false; }
    }
    if (this.disk.low) throw new EngineError(`Disk almost full (${this.disk.free} bytes free); writes are refused until space is freed`, "DISK_FULL");
  }

  // ---- WAL ----
  #segments() {
    return fs.readdirSync(this.walDir).filter(f => /^wal-\d{12}\.log$/.test(f)).sort()
      .map(name => ({ name, path: path.join(this.walDir, name), firstLsn: Number(name.slice(4, 16)) }));
  }

  listSegments() {
    return this.#segments().map(s => ({ name: s.name, firstLsn: s.firstLsn, bytes: fs.statSync(s.path).size, active: s.name === this.activeName }));
  }

  #parseRecord(line) {
    try {
      const rec = JSON.parse(line);
      if (rec?.v !== 3 || !Number.isInteger(rec.lsn) || typeof rec.ts !== "string" || !rec.payload) return null;
      if (rec.checksum !== sha256(JSON.stringify({ lsn: rec.lsn, ts: rec.ts, payload: rec.payload }))) return null;
      this.#validatePayload(rec.payload);
      return rec;
    } catch { return null; }
  }

  /**
   * Replay WAL segments into `store`, skipping records with lsn <= fromLsn.
   * A bad record followed by a valid one is mid-log corruption (refuse unless allowCorruptSkip);
   * bad bytes at the very end are a torn tail and are optionally truncated.
   */
  #replay(segments, { fromLsn, store, stopAt = null, onApplied = null, truncateTail = false, allowSkip = false }) {
    let lastLsn = fromLsn, lastSeen = 0, maxSeen = 0, valid = 0, ignored = 0, lastTs = null, bad = null, truncated = 0, stopped = false, gaps = 0;
    outer:
    for (const seg of segments) {
      const text = fs.readFileSync(seg.path, "utf8");
      let offset = 0;
      for (const [li, line] of text.split("\n").entries()) {
        const start = offset;
        offset += Buffer.byteLength(line) + 1;
        if (!line.trim()) continue;
        const rec = this.#parseRecord(line);
        if (!rec) { ignored++; if (!bad) bad = { seg, offset: start, line: li + 1, after: lastSeen }; continue; }
        if (bad && bad.after + 1 <= fromLsn) bad = null; // the bad record was already covered by the snapshot
        if (bad) {
          if (!allowSkip) {
            throw new EngineError(`WAL corruption: invalid record at ${bad.seg.name} line ${bad.line}, followed by valid records. Refusing to start to avoid silently losing committed data. Inspect/restore from a snapshot or backup; set WAL_ALLOW_CORRUPT_SKIP=true only after a backup of the data directory.`, "RECOVERY_FAILED");
          }
          bad = null;
        }
        maxSeen = Math.max(maxSeen, rec.lsn); lastSeen = rec.lsn;
        if (rec.lsn <= lastLsn) continue;
        if (rec.lsn !== lastLsn + 1 && allowSkip && rec.lsn > lastLsn + 1) gaps++;
        else if (rec.lsn !== lastLsn + 1) {
          throw new EngineError(`WAL gap: expected lsn ${lastLsn + 1} but found ${rec.lsn} in ${seg.name}. A WAL segment is missing or a snapshot is required.`, "RECOVERY_FAILED");
        }
        if (stopAt && stopAt(rec)) { stopped = true; break outer; }
        const result = store.applyPayload(rec.payload);
        if (onApplied) onApplied(rec, result);
        lastLsn = rec.lsn; lastTs = rec.ts; valid++;
      }
    }
    if (bad && truncateTail) {
      const size = fs.statSync(bad.seg.path).size;
      fs.truncateSync(bad.seg.path, bad.offset);
      truncated = size - bad.offset;
    }
    return { lastLsn, maxSeen, valid, ignored, lastTs, truncated, stopped, gaps };
  }

  #recover() {
    const segments = this.#segments();
    let base = null;
    for (const snap of this.listSnapshots()) {
      if (snap.invalid) { this.recovery.snapshotsSkipped.push({ id: snap.id, reason: snap.error }); continue; }
      try { base = loadSnapshotStore(snap.path); break; }
      catch (e) { this.recovery.snapshotsSkipped.push({ id: snap.id, reason: e.message }); }
    }
    let fromLsn = 0;
    if (base) { this.store = base.store; fromLsn = base.manifest.lsn; this.recovery.snapshotLsn = fromLsn; }
    else if (segments.length && segments[0].firstLsn > 1) {
      throw new EngineError(`WAL history starts at lsn ${segments[0].firstLsn} and no valid snapshot is available; cannot recover. Restore a snapshot or backup.`, "RECOVERY_FAILED");
    }
    this.touch = new Map(); // collection -> last lsn that touched it (for lsn > base only)
    const res = this.#replay(segments, {
      fromLsn, store: this.store, truncateTail: true, allowSkip: this.opts.allowCorruptSkip,
      onApplied: (rec, r) => {
        if (rec.payload.op === "index_create") this.touch.set(ckey(rec.payload.project, rec.payload.collection), rec.lsn);
        else for (const ch of r.changes) this.touch.set(ckey(ch.project, ch.collection), rec.lsn);
      }
    });
    this.lsn = res.lastLsn;
    this.walMaxSeen = res.maxSeen;
    Object.assign(this.recovery, { validRecords: res.valid, ignoredRecords: res.ignored, truncatedTailBytes: res.truncated, forcedGaps: res.gaps });
    this.#openActiveSegment();
  }

  #openActiveSegment() {
    const segments = this.#segments();
    let last = segments[segments.length - 1];
    if (last) {
      const size = fs.statSync(last.path).size;
      if ((size === 0 && last.firstLsn !== this.lsn + 1) || (size > 0 && this.walMaxSeen < this.lsn)) {
        if (size === 0) fs.rmSync(last.path);
        last = null;
      }
    }
    if (!last) {
      const name = `wal-${pad(this.lsn + 1)}.log`;
      fs.writeFileSync(path.join(this.walDir, name), "", { flag: "a", mode: 0o600 });
      fsyncDir(this.walDir);
      last = { name, path: path.join(this.walDir, name), firstLsn: this.lsn + 1 };
    }
    this.walFd = fs.openSync(last.path, "a", 0o600);
    this.activeName = last.name;
    this.activeSize = fs.statSync(last.path).size;
  }

  #rotate() {
    if (this.walFd !== null) { fs.fsyncSync(this.walFd); fs.closeSync(this.walFd); this.walFd = null; }
    const name = `wal-${pad(this.lsn + 1)}.log`;
    const file = path.join(this.walDir, name);
    fs.writeFileSync(file, "", { flag: "a", mode: 0o600 });
    fsyncDir(this.walDir);
    this.walFd = fs.openSync(file, "a", 0o600);
    this.activeName = name; this.activeSize = 0;
  }

  /** Start a new WAL segment now (used by compaction so older segments become prunable). */
  rotateWal() {
    this.#assertWritable();
    if (this.activeSize === 0) return { rotated: false, segment: this.activeName };
    this.#rotate();
    return { rotated: true, segment: this.activeName };
  }

  #appendWal(payload) {
    if (this.activeSize >= this.opts.walSegmentBytes && this.activeSize > 0) this.#rotate();
    const lsn = this.lsn + 1;
    const ts = this.opts.now().toISOString();
    const line = JSON.stringify({ v: 3, lsn, ts, payload, checksum: sha256(JSON.stringify({ lsn, ts, payload })) }) + "\n";
    try {
      fs.writeSync(this.walFd, line);
      fs.fsyncSync(this.walFd);
    } catch (e) {
      try { fs.ftruncateSync(this.walFd, this.activeSize); } catch { this.readOnlyReason = `WAL write failed and could not be rolled back (${e.code || e.message})`; }
      if (e.code === "ENOSPC") throw new EngineError("Disk full while writing the WAL", "DISK_FULL");
      throw e;
    }
    this.activeSize += Buffer.byteLength(line);
    this.writeCount++;
    return lsn;
  }

  // ---- validation ----
  #validateNames(project, collection, id) {
    for (const [label, value] of Object.entries({ project, collection, id })) {
      if (typeof value !== "string" || !NAME_RE.test(value)) throw new EngineError(`${label} must contain 1-100 letters, numbers, underscores or hyphens`, "INVALID");
    }
  }

  #validateDocument(document) {
    if (!document || typeof document !== "object" || Array.isArray(document)) throw new EngineError("Document must be a JSON object", "INVALID");
    const encoded = JSON.stringify(document);
    if (encoded === undefined || Buffer.byteLength(encoded) > MAX_DOC_BYTES) throw new EngineError("Document exceeds 1 MB or is not JSON serializable", "INVALID");
  }

  #validatePayload(payload) {
    if (payload.op === "index_create") {
      this.#validateNames(payload.project, payload.collection, "index");
      if (typeof payload.field !== "string" || !FIELD_RE.test(payload.field)) throw new EngineError("Invalid index field", "INVALID");
      return;
    }
    if (payload.op !== "batch") throw new EngineError("Unsupported WAL payload", "INVALID");
    const ops = payload.operations;
    if (!Array.isArray(ops) || !ops.length || ops.length > MAX_BATCH) throw new EngineError("Transaction must contain 1-100 operations", "INVALID");
    for (const op of ops) {
      if (!["put", "delete"].includes(op.op)) throw new EngineError("Unsupported transaction operation", "INVALID");
      this.#validateNames(op.project, op.collection, op.id);
      if (op.op === "put") this.#validateDocument(op.document);
    }
  }

  // ---- unique constraint checks (final-state semantics, using the on-disk B-tree) ----
  #checkUnique(ops) {
    const final = new Map(); // last operation per document wins
    for (const op of ops) final.set(ckey(op.project, op.collection) + SEP + op.id, op);
    const seen = new Map();  // ikey -> Map(encoded value -> id) for documents written by this batch
    const uniqueValue = (op, def) => {
      if (op.op !== "put" || !Object.hasOwn(op.document, def.field)) return null;
      return encodeIndexValue(op.document[def.field]);
    };
    for (const op of final.values()) {
      for (const def of this.store.defsFor(op.project, op.collection)) {
        if (!def.unique) continue;
        const e = uniqueValue(op, def);
        if (e === null) continue;
        const k = ikey(op.project, op.collection, def.field);
        if (!seen.has(k)) seen.set(k, new Map());
        const m = seen.get(k);
        if (m.has(e) && m.get(e) !== op.id) throw new EngineError(`Unique index violation on ${def.field}`, "UNIQUE_VIOLATION");
        m.set(e, op.id);
      }
    }
    for (const op of final.values()) {
      for (const def of this.store.defsFor(op.project, op.collection)) {
        if (!def.unique) continue;
        const e = uniqueValue(op, def);
        if (e === null) continue;
        const tree = this.trees.get(ikey(op.project, op.collection, def.field))?.tree;
        if (!tree) continue;
        for (const [key] of tree.prefix(e + SEP, { limit: 3 })) {
          const other = idOf(key);
          if (other === op.id) continue;
          // a holder that this batch rewrites or deletes releases the value (its new value was checked above)
          if (final.has(ckey(op.project, op.collection) + SEP + other)) continue;
          throw new EngineError(`Unique index violation on ${def.field}`, "UNIQUE_VIOLATION");
        }
      }
    }
  }

  // ---- index maintenance ----
  #indexPath(project, collection, field) {
    return path.join(this.idxDir, `idx-${crypto.createHash("sha1").update(ikey(project, collection, field)).digest("hex").slice(0, 24)}.bt`);
  }

  #applyToIndexes(changes, lsn) {
    const touched = new Set();
    try {
      for (const ch of changes) {
        for (const def of this.store.defsFor(ch.project, ch.collection)) {
          const entry = this.trees.get(ikey(ch.project, ch.collection, def.field));
          if (!entry) continue;
          const enc = d => (d && Object.hasOwn(d, def.field) ? encodeIndexValue(d[def.field]) : null);
          const before = enc(ch.prev), after = enc(ch.doc);
          if (before === after) continue;
          if (before !== null) entry.tree.delete(before + SEP + ch.id);
          if (after !== null) entry.tree.put(after + SEP + ch.id, "");
          touched.add(entry);
        }
      }
      const bloated = [];
      for (const e of touched) {
        e.tree.commit({ lsn });
        // Copy-on-write files grow with every commit; rewrite one compactly once it is far larger than its live size.
        if (e.tree.size() > Math.max(this.opts.indexCompactMinBytes, e.baseSize * 4)) bloated.push(e);
      }
      for (const e of bloated) {
        try { this.#buildIndex(e.def, lsn); this.indexAutoCompactions++; }
        catch { this.indexCompactionErrors++; }   // not fatal: the committed index is still valid, just larger than ideal
      }
    } catch (err) {
      this.readOnlyReason = `index maintenance failed (${err.message}); restart to rebuild indexes from the WAL`;
      throw err;
    }
  }

  #buildIndex(def, lsn) {
    const key = ikey(def.project, def.collection, def.field);
    const final = this.#indexPath(def.project, def.collection, def.field);
    const tmp = final + ".rebuild";
    fs.rmSync(tmp, { force: true });
    const tree = BTree.open(tmp);
    try {
      const docs = this.store.collection(def.project, def.collection, false);
      if (docs) for (const [id, doc] of docs) {
        if (!Object.hasOwn(doc, def.field)) continue;
        const e = encodeIndexValue(doc[def.field]);
        if (e !== null) tree.put(e + SEP + id, "");
      }
      tree.commit({ lsn, sync: true });
    } finally { tree.close(); }
    this.trees.get(key)?.tree.close();
    fs.renameSync(tmp, final);
    fsyncDir(this.idxDir);
    const reopened = BTree.open(final);
    this.trees.set(key, { tree: reopened, def, path: final, id: path.basename(final, ".bt"), baseSize: reopened.size() });
  }

  #loadIndexes() {
    let state = null;
    try { state = JSON.parse(fs.readFileSync(path.join(this.idxDir, "state.json"), "utf8")); } catch { /* none */ }
    const baseLsn = this.recovery.snapshotLsn ?? 0;
    const stateUsable = state && Number.isInteger(state.lsn) && state.lsn >= baseLsn && state.lsn <= this.lsn;
    for (const [key, defs] of this.store.defs) {
      const [project, collection] = key.split(SEP);
      for (const d of defs) {
        const def = { project, collection, field: d.field, unique: d.unique };
        const file = this.#indexPath(project, collection, d.field);
        let trusted = false;
        if (stateUsable && state.indexes?.[path.basename(file, ".bt")] && (this.touch.get(ckey(project, collection)) ?? 0) <= state.lsn && fs.existsSync(file)) {
          try {
            const tree = BTree.open(file);
            if (this.opts.verifyIndexesOnStart) tree.verify();
            this.trees.set(ikey(project, collection, d.field), { tree, def, path: file, id: path.basename(file, ".bt"), baseSize: Math.min(tree.size(), tree.count * 64 + 8192) });
            trusted = true;
          } catch { /* corrupt => rebuild below */ }
        }
        if (trusted) this.recovery.indexesTrusted++;
        else { this.#buildIndex(def, this.lsn); this.recovery.indexesRebuilt++; }
      }
    }
    this.checkpoint();
  }

  /** fsync all indexes and record that they are consistent with the WAL up to the current lsn. */
  checkpoint() {
    for (const e of this.trees.values()) e.tree.sync();
    const state = { lsn: this.lsn, ts: this.opts.now().toISOString(), indexes: {} };
    for (const e of this.trees.values()) state.indexes[e.id] = { project: e.def.project, collection: e.def.collection, field: e.def.field, unique: e.def.unique };
    atomicWrite(path.join(this.idxDir, "state.json"), JSON.stringify(state));
    return { lsn: this.lsn };
  }

  // ---- writes ----
  transact(operations) {
    this.#assertWritable();
    if (!Array.isArray(operations) || !operations.length || operations.length > MAX_BATCH) throw new EngineError("Transaction must contain 1-100 operations", "INVALID");
    const ops = operations.map(raw => {
      if (!raw || typeof raw !== "object") throw new EngineError("Each operation must be an object", "INVALID");
      if (!["put", "delete"].includes(raw.op)) throw new EngineError("Unsupported transaction operation", "INVALID");
      this.#validateNames(raw.project, raw.collection, raw.id);
      if (raw.op === "put") {
        this.#validateDocument(raw.document);
        const document = structuredClone(raw.document);
        for (const def of this.store.defsFor(raw.project, raw.collection)) if (Object.hasOwn(document, def.field)) encodeIndexValue(document[def.field]);
        return { op: "put", project: raw.project, collection: raw.collection, id: raw.id, document };
      }
      return { op: "delete", project: raw.project, collection: raw.collection, id: raw.id };
    });
    this.#checkUnique(ops);
    const payload = { op: "batch", operations: ops };
    const lsn = this.#appendWal(payload);
    let changes;
    try { changes = this.store.applyPayload(payload).changes; this.lsn = lsn; }
    catch (e) { this.readOnlyReason = `in-memory apply failed (${e.message}); restart to recover from the WAL`; throw e; }
    this.#applyToIndexes(changes, lsn);
    return { committed: true, operations: ops.length, lsn };
  }

  put(project, collection, id, document) {
    this.#validateNames(project, collection, id);
    this.#validateDocument(document);
    this.transact([{ op: "put", project, collection, id, document }]);
    return structuredClone(document);
  }

  get(project, collection, id) {
    const doc = this.store.get(project, collection, id);
    return doc === undefined ? null : structuredClone(doc);
  }

  delete(project, collection, id) {
    this.#validateNames(project, collection, id);
    if (this.store.get(project, collection, id) === undefined) return false;
    this.transact([{ op: "delete", project, collection, id }]);
    return true;
  }

  createIndex(project, collection, field, { unique = false } = {}) {
    this.#assertWritable();
    this.#validateNames(project, collection, "index");
    if (typeof field !== "string" || !FIELD_RE.test(field)) throw new EngineError("Invalid index field", "INVALID");
    const existing = this.store.defsFor(project, collection).find(d => d.field === field);
    if (existing) return { created: false, field, unique: existing.unique };
    const docs = this.store.collection(project, collection, false);
    const seen = new Set();
    if (docs) for (const doc of docs.values()) {
      if (!Object.hasOwn(doc, field)) continue;
      const e = encodeIndexValue(doc[field]);
      if (unique && e !== null) {
        if (seen.has(e)) throw new EngineError(`Unique index violation on ${field}`, "UNIQUE_VIOLATION");
        seen.add(e);
      }
    }
    const payload = { op: "index_create", project, collection, field, unique: !!unique };
    const lsn = this.#appendWal(payload);
    const { index } = this.store.applyPayload(payload);
    this.lsn = lsn;
    try { this.#buildIndex(index, lsn); }
    catch (e) { this.readOnlyReason = `index build failed (${e.message}); restart to rebuild`; throw e; }
    return { created: true, field, unique: !!unique, lsn };
  }

  // ---- reads ----
  listIndexes(project, collection) {
    return this.store.defsFor(project, collection).map(d => {
      const t = this.trees.get(ikey(project, collection, d.field))?.tree;
      return { field: d.field, unique: d.unique, entries: t?.count ?? 0, bytes: t?.size() ?? 0 };
    });
  }

  hasIndex(project, collection, field) { return this.trees.has(ikey(project, collection, field)); }

  /** Candidate ids from an index. spec: {eq} | {in:[...]} | {gt,gte,lt,lte}. Null if no such index. */
  indexScan(project, collection, field, spec, { reverse = false, limit = Infinity } = {}) {
    const entry = this.trees.get(ikey(project, collection, field));
    if (!entry) return null;
    const tree = entry.tree;
    if (Object.hasOwn(spec, "eq")) {
      const e = encodeIndexValue(spec.eq);
      return e === null ? [] : tree.prefix(e + SEP).map(([k]) => idOf(k));
    }
    if (Object.hasOwn(spec, "in")) {
      const ids = new Set();
      for (const v of spec.in) { const e = encodeIndexValue(v); if (e !== null) for (const [k] of tree.prefix(e + SEP)) ids.add(idOf(k)); }
      return [...ids];
    }
    const lowV = spec.gte ?? spec.gt, highV = spec.lte ?? spec.lt;
    if (lowV === undefined && highV === undefined) return [];
    if (lowV !== undefined && highV !== undefined && tagOf(lowV) !== tagOf(highV)) return [];
    const tag = tagOf(lowV !== undefined ? lowV : highV);
    const bounds = {};
    if (spec.gte !== undefined) bounds.gte = encodeIndexValue(spec.gte) + SEP;
    else if (spec.gt !== undefined) bounds.gte = encodeIndexValue(spec.gt) + "\u0001";
    else bounds.gte = tag;
    if (spec.lte !== undefined) bounds.lt = encodeIndexValue(spec.lte) + "\u0001";
    else if (spec.lt !== undefined) bounds.lt = encodeIndexValue(spec.lt) + SEP;
    else bounds.lt = String.fromCharCode(tag.charCodeAt(0) + 1);
    return tree.range({ ...bounds, reverse, limit }).map(([k]) => idOf(k));
  }

  /** Choose an access path for a where-object. */
  explain(project, collection, where = {}) {
    where = validateWhere(where);
    if (isPrimitive(where._id) && typeof where._id === "string") return { strategy: "primary-key", field: "_id" };
    let best = null;
    for (const [field, cond] of Object.entries(where)) {
      if (field === "_id" || !this.hasIndex(project, collection, field)) continue;
      let kind = null, score = 0, spec;
      if (isPrimitive(cond)) { kind = "index-eq"; score = 3; spec = { eq: cond }; }
      else if (isOperatorMap(cond) && Array.isArray(cond.$in)) { kind = "index-in"; score = 2; spec = { in: cond.$in }; }
      else if (isOperatorMap(cond) && ["$gt", "$gte", "$lt", "$lte"].some(o => o in cond)) {
        kind = "index-range"; score = 1; spec = {};
        for (const [o, k] of [["$gt", "gt"], ["$gte", "gte"], ["$lt", "lt"], ["$lte", "lte"]]) if (o in cond) spec[k] = cond[o];
      }
      if (kind && (!best || score > best.score)) best = { strategy: kind, field, score, spec };
    }
    if (!best) return { strategy: "full-scan" };
    return { strategy: best.strategy, field: best.field, spec: best.spec };
  }

  /** Yields [id, doc] (live references - do not mutate) for documents matching `where`. */
  *iterate(project, collection, where = {}) {
    where = validateWhere(where);
    const docs = this.store.collection(project, collection, false);
    if (!docs) return;
    const plan = this.explain(project, collection, where);
    if (plan.strategy === "primary-key") {
      const doc = docs.get(where._id);
      if (doc !== undefined && matchWhere(doc, where, where._id)) yield [where._id, doc];
      return;
    }
    if (plan.strategy === "full-scan") {
      for (const [id, doc] of docs) if (matchWhere(doc, where, id)) yield [id, doc];
      return;
    }
    for (const id of this.indexScan(project, collection, plan.field, plan.spec)) {
      const doc = docs.get(id);
      if (doc !== undefined && matchWhere(doc, where, id)) yield [id, doc];
    }
  }

  find(project, collection, { where = {}, limit = 100, offset = 0 } = {}) {
    if (!Number.isInteger(limit) || limit < 0 || !Number.isInteger(offset) || offset < 0) throw new EngineError("limit and offset must be non-negative integers", "INVALID");
    const out = [];
    let skipped = 0;
    if (limit === 0) return out;
    for (const [id, doc] of this.iterate(project, collection, where)) {
      if (skipped < offset) { skipped++; continue; }
      out.push({ _id: id, ...structuredClone(doc) });
      if (out.length >= limit) break;
    }
    return out;
  }

  listCollections(project) { return [...(this.store.docs.get(project)?.keys() ?? [])]; }

  projectUsage(project) {
    const s = this.store.projectStats.get(project) ?? { documents: 0, bytes: 0 };
    return { collections: this.store.docs.get(project)?.size ?? 0, documents: s.documents, bytes: s.bytes };
  }

  // ---- snapshots ----
  listSnapshots() {
    const out = [];
    for (const name of fs.readdirSync(this.snapDir).filter(n => /^snap-\d{12}$/.test(n))) {
      const dir = path.join(this.snapDir, name);
      try {
        const m = readManifest(dir);
        out.push({ id: name, path: dir, lsn: m.lsn, ts: m.ts, bytes: m.body.bytes, counts: m.counts, invalid: false });
      } catch (e) { out.push({ id: name, path: dir, lsn: Number(name.slice(5)), invalid: true, error: e.message }); }
    }
    return out.sort((a, b) => b.lsn - a.lsn);
  }

  snapshot() {
    this.#assertWritable();
    this.checkpoint();
    const m = writeSnapshot(this.snapDir, this.store, this.lsn, this.opts.now().toISOString());
    return { id: m.id, lsn: m.lsn, ts: m.ts, bytes: m.body.bytes, counts: m.counts, existing: !!m.existing };
  }

  /**
   * A downloadable, self-contained backup of one snapshot (tar of manifest + data). Verified first so a corrupt snapshot is never offered.
   * Restore with scripts/restore-from-backup.js. The archive contains ALL data, including password hashes: store it as a secret.
   */
  snapshotArchive(id) {
    const v = this.verifySnapshot(id);
    if (!v.ok) throw new EngineError(`Snapshot ${id} failed verification (${v.error}); refusing to export it`, "CONFLICT");
    const dir = path.join(this.snapDir, id);
    const note = Buffer.from(`Barkalmo DB v${ENGINE_VERSION} backup of ${id}\nlsn: ${v.lsn}\nRestore: node scripts/restore-from-backup.js --backup ${id}.tar --to <new data directory>\nThis archive contains all data (including password hashes). Treat it as a secret.\n`);
    const a = archive([{ name: `${id}/manifest.json`, path: path.join(dir, "manifest.json") }, { name: `${id}/data.jsonl.gz`, path: path.join(dir, "data.jsonl.gz") }, { name: `${id}/RESTORE.txt`, buffer: note }]);
    return { filename: `${id}.tar`, size: a.size, chunks: a.chunks, lsn: v.lsn };
  }

  collectionSize(project, collection) { return this.store.collection(project, collection, false)?.size ?? 0; }

  verifySnapshot(id) {
    if (!/^snap-\d{12}$/.test(id)) throw new EngineError("Invalid snapshot id", "INVALID");
    const dir = path.join(this.snapDir, id);
    if (!fs.existsSync(dir)) throw new EngineError("Snapshot not found", "NOT_FOUND");
    try { const { manifest } = loadSnapshotStore(dir); return { id, ok: true, lsn: manifest.lsn, counts: manifest.counts }; }
    catch (e) { return { id, ok: false, error: e.message }; }
  }

  // ---- compaction ----
  /**
   * Compaction = new snapshot + rebuild (defragment) index files + (optionally) prune WAL segments and
   * old snapshots that are no longer needed to recover to any retained snapshot.
   * dryRun (default) changes nothing. Deleting anything requires prune:true.
   */
  compact({ dryRun = true, prune = false, retainSnapshots = 3, compactIndexes = true } = {}) {
    if (!Number.isInteger(retainSnapshots) || retainSnapshots < 1 || retainSnapshots > 100) throw new EngineError("retainSnapshots must be an integer between 1 and 100", "INVALID");
    const report = { dryRun, prune, retainSnapshots, snapshot: null, indexes: [], segments: { eligible: [], deleted: [] }, snapshotsPruned: [], bytesReclaimed: 0 };
    const hasSnapAtLsn = this.listSnapshots().some(s => !s.invalid && s.lsn === this.lsn);
    if (!dryRun) { this.#assertWritable(); report.snapshot = this.snapshot(); this.rotateWal(); }
    else report.snapshot = { wouldCreate: !hasSnapAtLsn, lsn: this.lsn };

    let snaps = this.listSnapshots().filter(s => !s.invalid);
    if (dryRun && !hasSnapAtLsn) snaps = [{ id: "(new)", lsn: this.lsn, virtual: true }, ...snaps];
    const retained = snaps.slice(0, retainSnapshots);
    const dropSnaps = snaps.slice(retainSnapshots).filter(s => !s.virtual);
    const oldestRetained = retained.length ? retained[retained.length - 1].lsn : 0;
    const segs = this.#segments();
    const segBytes = s => fs.statSync(s.path).size;
    segs.forEach((s, i) => {
      const next = segs[i + 1];
      if (next && next.firstLsn - 1 <= oldestRetained && s.name !== this.activeName) report.segments.eligible.push({ name: s.name, bytes: segBytes(s) });
    });
    report.snapshotsPruned = dropSnaps.map(s => ({ id: s.id, bytes: s.bytes }));

    if (compactIndexes) {
      for (const entry of this.trees.values()) {
        const before = entry.tree.size();
        if (!dryRun) { this.#buildIndex(entry.def, this.lsn); }
        report.indexes.push({ id: entry.id, field: entry.def.field, collection: entry.def.collection, bytesBefore: before, bytesAfter: dryRun ? null : this.trees.get(ikey(entry.def.project, entry.def.collection, entry.def.field)).tree.size() });
      }
      if (!dryRun) { this.checkpoint(); for (const r of report.indexes) report.bytesReclaimed += Math.max(0, r.bytesBefore - r.bytesAfter); }
    }
    if (!dryRun && prune) {
      for (const s of retained.filter(x => !x.virtual)) {
        const v = this.verifySnapshot(s.id);
        if (!v.ok) throw new EngineError(`Refusing to prune: retained snapshot ${s.id} failed verification (${v.error})`, "CONFLICT");
      }
      for (const s of report.segments.eligible) { fs.rmSync(path.join(this.walDir, s.name)); report.segments.deleted.push(s.name); report.bytesReclaimed += s.bytes; }
      for (const s of dropSnaps) { fs.rmSync(s.path, { recursive: true, force: true }); report.bytesReclaimed += s.bytes ?? 0; }
      fsyncDir(this.walDir);
    }
    return report;
  }

  // ---- point-in-time recovery ----
  /**
   * Build a NEW, verified data directory containing the database as of `lsn` or `timestamp`.
   * The live data directory is only read. The destination must not exist or must be empty.
   */
  pointInTimeRestore(destDir, target = {}, { verify = true } = {}) {
    const dest = path.resolve(destDir);
    const restores = path.join(this.dataDir, "restores") + path.sep;
    if (dest === this.dataDir || (dest.startsWith(this.dataDir + path.sep) && !(dest + path.sep).startsWith(restores))) {
      throw new EngineError("Restore destination must be outside the live data directory (or inside its restores/ folder)", "RESTORE_ERROR");
    }
    if (fs.existsSync(dest) && fs.readdirSync(dest).length) throw new EngineError("Restore destination exists and is not empty; refusing to overwrite", "RESTORE_ERROR");
    let targetLsn = null, targetTime = null;
    if (target.lsn !== undefined) {
      if (!Number.isInteger(target.lsn) || target.lsn < 0 || target.lsn > this.lsn) throw new EngineError(`lsn must be an integer between 0 and ${this.lsn}`, "RESTORE_ERROR");
      targetLsn = target.lsn;
    } else if (target.timestamp !== undefined) {
      targetTime = Date.parse(target.timestamp);
      if (Number.isNaN(targetTime)) throw new EngineError("timestamp must be an ISO-8601 date-time", "RESTORE_ERROR");
    } else throw new EngineError("Specify lsn or timestamp", "RESTORE_ERROR");

    const segments = this.#segments();
    let base = null;
    for (const s of this.listSnapshots()) {
      if (s.invalid) continue;
      const ok = targetLsn !== null ? s.lsn <= targetLsn : Date.parse(s.ts) <= targetTime;
      if (!ok) continue;
      try { base = loadSnapshotStore(s.path); break; } catch { /* try an older snapshot */ }
    }
    let store, fromLsn, baseTs = null;
    if (base) { store = base.store; fromLsn = base.manifest.lsn; baseTs = base.manifest.ts; }
    else {
      if (segments.length && segments[0].firstLsn > 1) throw new EngineError(`The requested point precedes the retained history (oldest available WAL starts at lsn ${segments[0].firstLsn} and no earlier snapshot exists)`, "RESTORE_ERROR");
      store = new StateStore(); fromLsn = 0;
    }
    const stopAt = targetLsn !== null ? rec => rec.lsn > targetLsn : rec => Date.parse(rec.ts) > targetTime;
    const r = this.#replay(segments, { fromLsn, store, stopAt, allowSkip: false });

    const lsn = r.lastLsn;
    const ts = r.lastTs ?? baseTs ?? this.opts.now().toISOString();
    for (const d of ["wal", "snapshots", "indexes"]) fs.mkdirSync(path.join(dest, d), { recursive: true, mode: 0o700 });
    atomicWrite(path.join(dest, "FORMAT"), JSON.stringify({ format: FORMAT_VERSION, engine: ENGINE_VERSION, createdAt: this.opts.now().toISOString() }));
    writeSnapshot(path.join(dest, "snapshots"), store, lsn, ts);
    fs.writeFileSync(path.join(dest, "wal", `wal-${pad(lsn + 1)}.log`), "", { mode: 0o600 });
    const summary = {
      destination: dest, lsn, ts, baseSnapshot: base ? base.manifest.id : null, replayedRecords: r.valid,
      target: targetLsn !== null ? { lsn: targetLsn } : { timestamp: new Date(targetTime).toISOString() }, ...store.counts()
    };
    atomicWrite(path.join(dest, "RESTORE.json"), JSON.stringify({ ...summary, restoredAt: this.opts.now().toISOString(), restoredFrom: this.dataDir }, null, 2));
    if (verify) {
      const check = new BarkalmoEngine(dest, { lock: false, now: this.opts.now });
      try {
        const c = check.stats();
        if (c.documents !== summary.documents || c.lsn !== lsn) throw new EngineError("Restored directory failed verification (counts differ)", "RESTORE_ERROR");
        summary.verified = true;
      } finally { check.close(); }
    }
    return summary;
  }

  /**
   * v0.2-compatible convenience: write a complete, verified, independently restorable copy of the database
   * as of now into a NEW directory (it never overwrites). Equivalent to a point-in-time restore at the current LSN.
   */
  backup(destDir) { return this.pointInTimeRestore(destDir, { lsn: this.lsn }); }

  // ---- verification & stats ----
  verify() {
    const result = { ok: true, wal: { segments: 0, records: 0, errors: [] }, indexes: [], snapshots: [] };
    let expected = null;
    for (const seg of this.#segments()) {
      result.wal.segments++;
      for (const [i, line] of fs.readFileSync(seg.path, "utf8").split("\n").entries()) {
        if (!line.trim()) continue;
        const rec = this.#parseRecord(line);
        if (!rec) { result.wal.errors.push(`${seg.name}:${i + 1} invalid record`); continue; }
        if (expected !== null && rec.lsn !== expected) result.wal.errors.push(`${seg.name}:${i + 1} lsn ${rec.lsn} (expected ${expected})`);
        expected = rec.lsn + 1; result.wal.records++;
      }
    }
    for (const e of this.trees.values()) {
      try { const v = e.tree.verify(); result.indexes.push({ id: e.id, collection: e.def.collection, field: e.def.field, ok: true, entries: v.entries }); }
      catch (err) { result.indexes.push({ id: e.id, collection: e.def.collection, field: e.def.field, ok: false, error: err.message }); }
    }
    for (const s of this.listSnapshots()) result.snapshots.push(s.invalid ? { id: s.id, ok: false, error: s.error } : this.verifySnapshot(s.id));
    result.ok = !result.wal.errors.length && result.indexes.every(i => i.ok) && result.snapshots.every(s => s.ok);
    return result;
  }

  stats() {
    const c = this.store.counts();
    let bytes = 0;
    for (const s of this.store.projectStats.values()) bytes += s.bytes;
    const segs = this.listSegments();
    const snaps = this.listSnapshots();
    this.disk.at = 0;
    try { this.#checkDisk(); } catch { /* reported below */ }
    let indexBytes = 0;
    for (const e of this.trees.values()) indexBytes += e.tree.size();
    return {
      version: ENGINE_VERSION, lsn: this.lsn, ...c, dataBytes: bytes,
      walWrites: this.writeCount, walBytes: segs.reduce((a, x) => a + x.bytes, 0),   // v0.2-compatible aliases
      wal: { segments: segs.length, bytes: segs.reduce((a, s) => a + s.bytes, 0), active: this.activeName, activeBytes: this.activeSize, segmentLimitBytes: this.opts.walSegmentBytes, writesThisProcess: this.writeCount },
      snapshots: { count: snaps.length, bytes: snaps.reduce((a, s) => a + (s.bytes ?? 0), 0), latest: snaps.find(s => !s.invalid) ? { id: snaps.find(s => !s.invalid).id, lsn: snaps.find(s => !s.invalid).lsn, ts: snaps.find(s => !s.invalid).ts } : null },
      indexFiles: { count: this.trees.size, bytes: indexBytes, autoCompactions: this.indexAutoCompactions, autoCompactionErrors: this.indexCompactionErrors },
      recovery: { ...this.recovery },
      disk: { freeBytes: this.disk.free, totalBytes: this.disk.total, low: this.disk.low, minFreeBytes: this.opts.minFreeBytes },
      memory: { rssBytes: process.memoryUsage().rss, heapUsedBytes: process.memoryUsage().heapUsed, heapLimitBytes: v8.getHeapStatistics().heap_size_limit, guardRssBytes: this.opts.maxRssBytes || null, low: this.mem.low },
      readOnly: this.readOnlyReason
    };
  }

  close() {
    if (this.closed) return;
    try { if (!this.readOnlyReason) this.checkpoint(); } catch { /* best effort */ }
    for (const e of this.trees.values()) e.tree.close();
    if (this.walFd !== null) { try { fs.fsyncSync(this.walFd); fs.closeSync(this.walFd); } catch { /* ignore */ } this.walFd = null; }
    this.#releaseLock();
    this.closed = true;
  }
}
