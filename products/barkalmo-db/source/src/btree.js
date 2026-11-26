import fs from "node:fs";

/**
 * Barkalmo disk-backed B+tree (copy-on-write).
 *
 * File layout
 *   [0, 4096)      header slot A
 *   [4096, 8192)   header slot B
 *   [8192, ...)    append-only node records:  u32 length | u32 crc32 | JSON payload
 *
 * Nodes are never modified in place. A commit appends the changed nodes, then writes
 * a new header (root offset, entry count, user "lsn") into the alternate header slot.
 * A reader picks the valid header slot with the highest txid, so a torn node append or a
 * torn header write falls back to the previous committed tree. Every node and header
 * carries a CRC32; verify() walks the whole tree.
 *
 * Keys and values are strings (JS UTF-16 code-unit ordering). Deletes do not rebalance
 * (empty nodes are pruned); rebuild the file (engine compaction) to reclaim space.
 */

export class BTreeCorruptError extends Error {
  constructor(message) { super(message); this.name = "BTreeCorruptError"; }
}

const MAGIC = "BDBT1";
const SLOT = 4096;
const DATA_START = SLOT * 2;
const MAX_KEYS = 48;

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function lowerBound(keys, key) {
  let lo = 0, hi = keys.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (keys[mid] < key) lo = mid + 1; else hi = mid; }
  return lo;
}

/** Index of the child that may contain `key` (number of separators <= key). */
function childIndex(keys, key) {
  let lo = 0, hi = keys.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (keys[mid] <= key) lo = mid + 1; else hi = mid; }
  return lo;
}

/** Smallest string greater than every string that starts with `prefix`. */
export function prefixEnd(prefix) {
  return prefix.slice(0, -1) + String.fromCharCode(prefix.charCodeAt(prefix.length - 1) + 1);
}

export class BTree {
  constructor(file) {
    this.file = file;
    this.fd = null;
    this.cache = new Map();
    this.pending = [];
    this.pendingBytes = 0;
    this.root = -1;
    this.count = 0;
    this.txid = 0;
    this.lsn = 0;
    this.end = DATA_START;
    this.committed = null;
    this.slotToWrite = 0;
  }

  static open(file) {
    const tree = new BTree(file);
    if (!fs.existsSync(file)) {
      tree.fd = fs.openSync(file, "w+", 0o600);
      tree.#writeHeader(true);
    } else {
      tree.fd = fs.openSync(file, "r+");
      tree.#readHeader();
    }
    tree.committed = { root: tree.root, count: tree.count };
    return tree;
  }

  // ---- header handling ----
  #encodeHeader(h) {
    const body = JSON.stringify({ m: MAGIC, txid: h.txid, root: h.root, end: h.end, count: h.count, lsn: h.lsn });
    const line = `${body}|${crc32(Buffer.from(body)).toString(16)}`;
    const buf = Buffer.alloc(SLOT, 0x20);
    buf.write(line, 0, "utf8");
    return buf;
  }

  #decodeHeader(buf) {
    const text = buf.toString("utf8").trimEnd();
    const cut = text.lastIndexOf("|");
    if (cut < 0) return null;
    const body = text.slice(0, cut);
    if (crc32(Buffer.from(body)).toString(16) !== text.slice(cut + 1)) return null;
    try {
      const h = JSON.parse(body);
      return h.m === MAGIC ? h : null;
    } catch { return null; }
  }

  #readHeader() {
    const buf = Buffer.alloc(SLOT * 2);
    const n = fs.readSync(this.fd, buf, 0, buf.length, 0);
    if (n < SLOT) throw new BTreeCorruptError(`${this.file}: file too small for a header`);
    const slots = [this.#decodeHeader(buf.subarray(0, SLOT)), n >= SLOT * 2 ? this.#decodeHeader(buf.subarray(SLOT)) : null];
    const valid = slots.map((h, i) => ({ h, i })).filter(x => x.h);
    if (!valid.length) throw new BTreeCorruptError(`${this.file}: no valid header`);
    valid.sort((a, b) => b.h.txid - a.h.txid);
    const best = valid[0];
    Object.assign(this, { root: best.h.root, count: best.h.count, txid: best.h.txid, lsn: best.h.lsn, end: best.h.end });
    this.slotToWrite = best.i === 0 ? 1 : 0;
  }

  #writeHeader(sync) {
    this.txid++;
    const buf = this.#encodeHeader({ txid: this.txid, root: this.root, end: this.end, count: this.count, lsn: this.lsn });
    fs.writeSync(this.fd, buf, 0, SLOT, this.slotToWrite * SLOT);
    this.slotToWrite = this.slotToWrite === 0 ? 1 : 0;
    if (sync) fs.fsyncSync(this.fd);
  }

  // ---- node IO ----
  #read(offset) {
    const cached = this.cache.get(offset);
    if (cached) return cached;
    const head = Buffer.alloc(8);
    if (fs.readSync(this.fd, head, 0, 8, offset) !== 8) throw new BTreeCorruptError(`${this.file}: truncated node at ${offset}`);
    const len = head.readUInt32LE(0), crc = head.readUInt32LE(4);
    if (len === 0 || len > 64 * 1024 * 1024) throw new BTreeCorruptError(`${this.file}: bad node length at ${offset}`);
    const payload = Buffer.alloc(len);
    if (fs.readSync(this.fd, payload, 0, len, offset + 8) !== len) throw new BTreeCorruptError(`${this.file}: truncated node payload at ${offset}`);
    if (crc32(payload) !== crc) throw new BTreeCorruptError(`${this.file}: checksum mismatch at ${offset}`);
    let node;
    try { node = JSON.parse(payload.toString("utf8")); } catch { throw new BTreeCorruptError(`${this.file}: invalid node JSON at ${offset}`); }
    node.dirty = false;
    if (this.cache.size >= 4096) { let i = 0; for (const k of this.cache.keys()) { this.cache.delete(k); if (++i > 2048) break; } }
    this.cache.set(offset, node);
    return node;
  }

  #node(ref) { return typeof ref === "number" ? this.#read(ref) : ref; }

  #mutable(node) {
    if (node.dirty) return node;
    const copy = { l: node.l, k: node.k.slice(), dirty: true };
    if (node.l) copy.v = node.v.slice(); else copy.c = node.c.slice();
    return copy;
  }

  #flush(ref) {
    if (typeof ref === "number") return ref;
    const node = ref;
    if (!node.dirty) throw new Error("internal: clean node object in tree");
    if (!node.l) for (let i = 0; i < node.c.length; i++) node.c[i] = this.#flush(node.c[i]);
    const payload = Buffer.from(JSON.stringify(node.l ? { l: 1, k: node.k, v: node.v } : { l: 0, k: node.k, c: node.c }));
    const head = Buffer.alloc(8);
    head.writeUInt32LE(payload.length, 0);
    head.writeUInt32LE(crc32(payload), 4);
    const offset = this.end + this.pendingBytes;
    this.pending.push(head, payload);
    this.pendingBytes += 8 + payload.length;
    node.dirty = false;
    this.cache.set(offset, node);
    return offset;
  }

  // ---- reads ----
  get(key) {
    if (this.root === -1) return undefined;
    let node = this.#node(this.root);
    while (!node.l) node = this.#node(node.c[childIndex(node.k, key)]);
    const i = lowerBound(node.k, key);
    return node.k[i] === key ? node.v[i] : undefined;
  }

  has(key) { return this.get(key) !== undefined; }

  /** Ordered entries. Bounds: gte/gt (lower), lte/lt (upper). */
  *entries({ gte, gt, lte, lt, reverse = false } = {}) {
    if (this.root === -1) return;
    const lo = gte ?? gt, hi = lte ?? lt;
    const okLo = k => lo === undefined || (gte !== undefined ? k >= gte : k > gt);
    const okHi = k => hi === undefined || (lte !== undefined ? k <= lte : k < lt);
    const self = this;
    function* walk(ref) {
      const node = self.#node(ref);
      if (node.l) {
        const idx = [...node.k.keys()];
        if (reverse) idx.reverse();
        for (const i of idx) {
          const k = node.k[i];
          if (reverse) { if (!okHi(k)) continue; if (!okLo(k)) return; }
          else { if (!okLo(k)) continue; if (!okHi(k)) return; }
          yield [k, node.v[i]];
        }
        return;
      }
      const first = lo === undefined ? 0 : childIndex(node.k, lo);
      const last = hi === undefined ? node.c.length - 1 : childIndex(node.k, hi);
      if (reverse) { for (let i = last; i >= first; i--) yield* walk(node.c[i]); }
      else { for (let i = first; i <= last; i++) yield* walk(node.c[i]); }
    }
    yield* walk(this.root);
  }

  range(opts = {}) {
    const { limit = Infinity, ...bounds } = opts;
    const out = [];
    if (limit <= 0) return out;
    for (const e of this.entries(bounds)) { out.push(e); if (out.length >= limit) break; }
    return out;
  }

  prefix(prefix, opts = {}) { return this.range({ ...opts, gte: prefix, lt: prefixEnd(prefix) }); }

  // ---- writes ----
  put(key, value) {
    if (typeof key !== "string" || typeof value !== "string") throw new TypeError("BTree keys and values must be strings");
    if (this.root === -1) { this.root = { l: 1, k: [key], v: [value], dirty: true }; this.count = 1; return true; }
    const res = this.#insert(this.root, key, value);
    this.root = res.node;
    if (res.split) this.root = { l: 0, k: [res.split.sep], c: [res.node, res.split.right], dirty: true };
    if (res.added) this.count++;
    return res.added;
  }

  #insert(ref, key, value) {
    const node = this.#mutable(this.#node(ref));
    if (node.l) {
      const i = lowerBound(node.k, key);
      let added = false;
      if (node.k[i] === key) node.v[i] = value;
      else { node.k.splice(i, 0, key); node.v.splice(i, 0, value); added = true; }
      if (node.k.length > MAX_KEYS) {
        const mid = node.k.length >>> 1;
        const right = { l: 1, k: node.k.splice(mid), v: node.v.splice(mid), dirty: true };
        return { node, added, split: { sep: right.k[0], right } };
      }
      return { node, added };
    }
    const i = childIndex(node.k, key);
    const res = this.#insert(node.c[i], key, value);
    node.c[i] = res.node;
    if (res.split) { node.k.splice(i, 0, res.split.sep); node.c.splice(i + 1, 0, res.split.right); }
    if (node.k.length > MAX_KEYS) {
      const mid = node.k.length >>> 1;
      const sep = node.k[mid];
      const right = { l: 0, k: node.k.slice(mid + 1), c: node.c.slice(mid + 1), dirty: true };
      node.k.length = mid; node.c.length = mid + 1;
      return { node, added: res.added, split: { sep, right } };
    }
    return { node, added: res.added };
  }

  delete(key) {
    if (this.root === -1) return false;
    const res = this.#remove(this.root, key);
    if (!res.removed) return false;
    this.count--;
    let root = res.node;
    while (root !== null && typeof root === "object" && !root.l && root.c.length === 1) root = root.c[0];
    // A collapsed root may be an offset number (clean child) – that is valid.
    this.root = root === null ? -1 : root;
    return true;
  }

  #remove(ref, key) {
    const orig = this.#node(ref);
    if (orig.l) {
      const i = lowerBound(orig.k, key);
      if (orig.k[i] !== key) return { removed: false, node: ref };
      const node = this.#mutable(orig);
      node.k.splice(i, 1); node.v.splice(i, 1);
      return { removed: true, node: node.k.length ? node : null };
    }
    const i = childIndex(orig.k, key);
    const res = this.#remove(orig.c[i], key);
    if (!res.removed) return { removed: false, node: ref };
    const node = this.#mutable(orig);
    if (res.node === null) {
      if (node.c.length === 1) return { removed: true, node: null };
      node.c.splice(i, 1);
      node.k.splice(i > 0 ? i - 1 : 0, 1);
    } else node.c[i] = res.node;
    return { removed: true, node };
  }

  /** Discard uncommitted changes. */
  rollback() {
    this.root = this.committed.root;
    this.count = this.committed.count;
    this.pending = []; this.pendingBytes = 0;
    this.cache.clear();
  }

  get dirty() { return typeof this.root === "object" || this.root !== this.committed.root; }

  commit({ lsn = this.lsn, sync = false } = {}) {
    if (typeof this.root === "object") this.root = this.#flush(this.root);
    if (this.pendingBytes) {
      const buf = Buffer.concat(this.pending);
      fs.writeSync(this.fd, buf, 0, buf.length, this.end);
      this.end += buf.length;
      this.pending = []; this.pendingBytes = 0;
      if (sync) fs.fsyncSync(this.fd);
    }
    this.lsn = lsn;
    this.#writeHeader(sync);
    this.committed = { root: this.root, count: this.count };
  }

  size() { return fs.fstatSync(this.fd).size; }

  /** fsync the file (flushes all previous commits). */
  sync() { fs.fsyncSync(this.fd); }

  /** Full structural verification: checksums, key order, uniform depth, entry count. */
  verify() {
    let entries = 0, nodes = 0, leafDepth = -1;
    const walk = (ref, depth, lower, upper) => {
      const node = this.#node(ref);
      nodes++;
      for (let i = 1; i < node.k.length; i++) if (!(node.k[i - 1] < node.k[i])) throw new BTreeCorruptError(`${this.file}: keys out of order`);
      for (const k of node.k) {
        if (lower !== undefined && k < lower) throw new BTreeCorruptError(`${this.file}: key below subtree bound`);
        if (upper !== undefined && k >= upper) throw new BTreeCorruptError(`${this.file}: key above subtree bound`);
      }
      if (node.l) {
        if (node.k.length !== node.v.length) throw new BTreeCorruptError(`${this.file}: leaf key/value mismatch`);
        if (leafDepth === -1) leafDepth = depth;
        else if (leafDepth !== depth) throw new BTreeCorruptError(`${this.file}: uneven leaf depth`);
        entries += node.k.length;
        return;
      }
      if (node.c.length !== node.k.length + 1) throw new BTreeCorruptError(`${this.file}: child count mismatch`);
      node.c.forEach((child, i) => walk(child, depth + 1, i > 0 ? node.k[i - 1] : lower, i < node.k.length ? node.k[i] : upper));
    };
    if (this.root !== -1) walk(this.root, 0, undefined, undefined);
    if (entries !== this.count) throw new BTreeCorruptError(`${this.file}: entry count ${entries} != header ${this.count}`);
    return { entries, nodes, depth: leafDepth + 1 };
  }

  close() {
    if (this.fd !== null) { fs.closeSync(this.fd); this.fd = null; }
    this.cache.clear();
  }
}
