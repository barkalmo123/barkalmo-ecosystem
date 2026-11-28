import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { safeCompareHex, createFixedWindowLimiter, isValidEmail } = require("../products/lms-school/source/security.cjs");

test("Paystack signature comparison accepts matching hex and rejects malformed or mismatched input", () => {
  assert.equal(safeCompareHex("aabbcc", "AABBCC"), true);
  assert.equal(safeCompareHex("aabbcd", "aabbcc"), false);
  assert.equal(safeCompareHex("xyz", "xyz"), false);
  assert.equal(safeCompareHex("abc", "abc"), false);
  assert.equal(safeCompareHex(null, "aabb"), false);
});

test("fixed-window limiter blocks repeated requests and resets after the window", () => {
  let time = 1000, nextCount = 0, statusCode, retryAfter;
  const limit = createFixedWindowLimiter({ windowMs: 10000, max: 2, now: () => time });
  const run = () => limit({ ip: "192.0.2.1" }, {
    set: (key, value) => { if (key === "Retry-After") retryAfter = value; },
    status: code => { statusCode = code; return { json: () => ({}) }; }
  }, () => { nextCount += 1; });
  run(); run(); run();
  assert.equal(nextCount, 2);
  assert.equal(statusCode, 429);
  assert.equal(retryAfter, "10");
  time += 10001;
  run();
  assert.equal(nextCount, 3);
});

test("limiter isolates callers by IP and validates its configuration", () => {
  assert.throws(() => createFixedWindowLimiter({ windowMs: 0, max: 1 }), TypeError);
  let count = 0;
  const limit = createFixedWindowLimiter({ windowMs: 1000, max: 1 });
  const run = ip => limit({ ip }, { set() {}, status: () => ({ json() {} }) }, () => count++);
  run("192.0.2.1"); run("192.0.2.2"); run("192.0.2.1");
  assert.equal(count, 2);
});

test("email validation rejects malformed addresses and whitespace", () => {
  assert.equal(isValidEmail("learner@example.org"), true);
  assert.equal(isValidEmail("not-an-email"), false);
  assert.equal(isValidEmail("learner @example.org"), false);
  assert.equal(isValidEmail("learner@example"), false);
});
