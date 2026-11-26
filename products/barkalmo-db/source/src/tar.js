import fs from "node:fs";

/** Minimal ustar writer/reader (regular files only) used for downloadable, restorable backups. No dependencies. */
const BLOCK = 512;
const pad512 = n => (BLOCK - (n % BLOCK)) % BLOCK;

function header(name, size, mtime) {
  if (Buffer.byteLength(name) > 100) throw new Error("tar entry name too long");
  const b = Buffer.alloc(BLOCK);
  b.write(name, 0, "utf8");
  b.write("0000644\0", 100); b.write("0000000\0", 108); b.write("0000000\0", 116);
  b.write(size.toString(8).padStart(11, "0") + "\0", 124);
  b.write(Math.floor(mtime).toString(8).padStart(11, "0") + "\0", 136);
  b.write("        ", 148);                       // checksum placeholder (8 spaces)
  b.write("0", 156); b.write("ustar\0", 257); b.write("00", 263);
  let sum = 0; for (const x of b) sum += x;
  b.write(sum.toString(8).padStart(6, "0") + "\0 ", 148);
  return b;
}

/** files: [{ name, path? , buffer? }] -> { size, chunks() async generator } */
export function archive(files) {
  const items = files.map(f => ({ ...f, size: f.buffer ? f.buffer.length : fs.statSync(f.path).size }));
  const size = items.reduce((a, f) => a + BLOCK + f.size + pad512(f.size), 0) + 2 * BLOCK;
  async function* chunks() {
    const mtime = Date.now() / 1000;
    for (const f of items) {
      yield header(f.name, f.size, mtime);
      if (f.buffer) yield f.buffer; else for await (const c of fs.createReadStream(f.path)) yield c;
      if (pad512(f.size)) yield Buffer.alloc(pad512(f.size));
    }
    yield Buffer.alloc(2 * BLOCK);
  }
  return { size, chunks };
}

/** Lists entries of a tar file: [{ name, size, offset }]. Verifies header checksums. */
export function listEntries(file) {
  const fd = fs.openSync(file, "r");
  try {
    const total = fs.fstatSync(fd).size;
    const out = []; let pos = 0; const h = Buffer.alloc(BLOCK);
    while (pos + BLOCK <= total) {
      if (fs.readSync(fd, h, 0, BLOCK, pos) !== BLOCK) break;
      if (h.every(x => x === 0)) break;
      const stored = parseInt(h.subarray(148, 154).toString("latin1"), 8);
      let sum = 0; for (let i = 0; i < BLOCK; i++) sum += i >= 148 && i < 156 ? 32 : h[i];
      if (stored !== sum) throw new Error("backup archive is corrupt (bad header checksum)");
      const name = h.subarray(0, 100).toString("utf8").replace(/\0.*$/, "");
      const size = parseInt(h.subarray(124, 135).toString("latin1"), 8);
      if (!Number.isFinite(size) || pos + BLOCK + size > total) throw new Error("backup archive is truncated");
      out.push({ name, size, offset: pos + BLOCK });
      pos += BLOCK + size + pad512(size);
    }
    return out;
  } finally { fs.closeSync(fd); }
}

export function extract(file, entry, outPath) {
  const src = fs.openSync(file, "r"), dst = fs.openSync(outPath, "w", 0o600);
  try {
    const buf = Buffer.alloc(1 << 20); let left = entry.size, pos = entry.offset;
    while (left > 0) { const n = fs.readSync(src, buf, 0, Math.min(buf.length, left), pos); if (!n) throw new Error("unexpected end of archive"); fs.writeSync(dst, buf, 0, n); pos += n; left -= n; }
    fs.fsyncSync(dst);
  } finally { fs.closeSync(src); fs.closeSync(dst); }
}
