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

test("LMS server wires security controls into login and registration and retires the unsafe global payment webhook", async () => {
  const { readFile } = await import("node:fs/promises");
  const server = await readFile(new URL("../products/lms-school/source/server.js", import.meta.url), "utf8");
  assert.equal((server.match(/app\.use\(cors/g) || []).length, 1);
  assert.match(server, /createFixedWindowLimiter/);
  assert.match(server, /app\.post\('\/api\/login',loginLimit/);
  assert.match(server, /app\.post\('\/api\/register',registrationLimit/);
  assert.match(server, /jwt\.verify\(header\.slice\(7\),process\.env\.JWT_SECRET,\{algorithms:\['HS256'\]\}\)/);
  assert.ok(server.includes("crypto.timingSafeEqual(stored,submitted)"));
  assert.ok(server.includes("status(410)"));
  assert.ok(server.includes("school-specific webhook URL"));
});


test("LMS portal cannot authenticate through a local seeded administrator when its API script fails", async () => {
  const { readFile } = await import("node:fs/promises");
  const html = await readFile(new URL("../products/lms-school/source/public/index.html", import.meta.url), "utf8");
  assert.equal(html.includes("admin@school.ke"), false);
  assert.equal(html.includes("admin123"), false);
  assert.ok(html.includes("users:[]"));
  assert.ok(html.includes("Local sign-in is disabled"));
  assert.ok(html.includes("Local registration is disabled"));
  assert.equal(html.includes("DB.pend.push"), false);
  assert.ok(html.indexOf('<script src="api.js"></script>') > html.indexOf("function login()"));
});
