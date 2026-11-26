import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { BTree, BTreeCorruptError, prefixEnd } from "../src/btree.js";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "bdb-bt-"));
const rm = d => fs.rmSync(d, { recursive: true, force: true });

// deterministic PRNG so failures are reproducible
function rng(seed) { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32; }

test("matches a Map model across random inserts/deletes and survives reopen", () => {
  const dir = tmp();
  try {
    const file = path.join(dir, "t.bt");
    let t = BTree.open(file);
    const model = new Map();
    const rand = rng(42);
    for (let round = 0; round < 40; round++) {
      for (let i = 0; i < 150; i++) {
        const key = "k" + String(Math.floor(rand() * 2000)).padStart(5, "0");
        if (rand() < 0.35) { assert.equal(t.delete(key), model.delete(key)); }
        else { const v = "v" + Math.floor(rand() * 1e6); t.put(key, v); model.set(key, v); }
      }
      t.commit({ lsn: round, sync: false });
      if (round % 10 === 9) { t.close(); t = BTree.open(file); }
    }
    assert.equal(t.count, model.size);
    const sorted = [...model.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
    assert.deepEqual([...t.entries()], sorted);
    assert.deepEqual([...t.entries({ reverse: true })], [...sorted].reverse());
    for (const [k, v] of sorted.slice(0, 50)) assert.equal(t.get(k), v);
    assert.equal(t.get("missing"), undefined);
    const v = t.verify();
    assert.equal(v.entries, model.size);
    assert.ok(v.depth >= 2, "tree should have more than one level");
    t.close();
  } finally { rm(dir); }
});

test("range, prefix, limit and reverse scans", () => {
  const dir = tmp();
  try {
    const t = BTree.open(path.join(dir, "r.bt"));
    for (let i = 0; i < 500; i++) t.put("a" + String(i).padStart(4, "0"), String(i));
    t.put("b0001", "x");
    t.commit();
    assert.equal(t.range({ gte: "a0100", lt: "a0110" }).length, 10);
    assert.equal(t.range({ gt: "a0100", lte: "a0110" }).length, 10);
    assert.equal(t.range({ gte: "a0100", lt: "a0110" })[0][0], "a0100");
    assert.deepEqual(t.range({ lt: "a0003", reverse: true }).map(e => e[0]), ["a0002", "a0001", "a0000"]);
    assert.equal(t.prefix("a01").length, 100);
    assert.equal(t.prefix("a01", { limit: 5 }).length, 5);
    assert.equal(t.prefix("b").length, 1);
    assert.equal(prefixEnd("ab\u0000"), "ab\u0001");
    assert.equal(t.range({ limit: 0 }).length, 0);
    t.close();
  } finally { rm(dir); }
});

test("uncommitted changes can be rolled back", () => {
  const dir = tmp();
  try {
    const t = BTree.open(path.join(dir, "rb.bt"));
    t.put("a", "1"); t.commit();
    t.put("b", "2"); t.delete("a");
    t.rollback();
    assert.equal(t.get("a"), "1");
    assert.equal(t.get("b"), undefined);
    assert.equal(t.count, 1);
    t.close();
  } finally { rm(dir); }
});

test("a torn newest header falls back to the previous committed tree", () => {
  const dir = tmp();
  try {
    const file = path.join(dir, "h.bt");
    const t = BTree.open(file);
    t.put("a", "1"); t.commit({ lsn: 1 });
    t.put("b", "2"); t.commit({ lsn: 2 });
    const newestSlot = (t.txid % 2 === 0) ? 1 : 0; // header written by the last commit
    t.close();
    const fd = fs.openSync(file, "r+");
    fs.writeSync(fd, Buffer.from("garbage-not-a-header"), 0, 20, newestSlot * 4096);
    fs.closeSync(fd);
    const t2 = BTree.open(file);
    assert.equal(t2.lsn, 1);
    assert.equal(t2.get("a"), "1");
    assert.equal(t2.get("b"), undefined);
    assert.doesNotThrow(() => t2.verify());
    t2.close();
  } finally { rm(dir); }
});

test("verify() detects a corrupted node and open() rejects a file with no valid header", () => {
  const dir = tmp();
  try {
    const file = path.join(dir, "c.bt");
    const t = BTree.open(file);
    for (let i = 0; i < 200; i++) t.put("k" + i, "value-" + i);
    t.commit({ sync: true });
    t.close();
    const data = fs.readFileSync(file);
    data[8192 + 20] ^= 0xff; // flip a byte inside the first node payload
    fs.writeFileSync(file, data);
    const t2 = BTree.open(file);
    assert.throws(() => t2.verify(), BTreeCorruptError);
    t2.close();
    const bad = path.join(dir, "bad.bt");
    fs.writeFileSync(bad, Buffer.alloc(8192, 0x41));
    assert.throws(() => BTree.open(bad), BTreeCorruptError);
  } finally { rm(dir); }
});

test("overwrites keep the entry count stable and deleting everything empties the tree", () => {
  const dir = tmp();
  try {
    const t = BTree.open(path.join(dir, "o.bt"));
    for (let i = 0; i < 300; i++) t.put("k" + String(i).padStart(4, "0"), "a");
    for (let i = 0; i < 300; i++) t.put("k" + String(i).padStart(4, "0"), "b");
    assert.equal(t.count, 300);
    t.commit();
    for (let i = 0; i < 300; i++) assert.equal(t.delete("k" + String(i).padStart(4, "0")), true);
    assert.equal(t.count, 0);
    assert.deepEqual([...t.entries()], []);
    t.commit();
    assert.doesNotThrow(() => t.verify());
    t.put("again", "1"); t.commit();
    assert.equal(t.get("again"), "1");
    t.close();
  } finally { rm(dir); }
});
