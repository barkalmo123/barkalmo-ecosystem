const crypto = require("node:crypto");

function safeCompareHex(actual, expected) {
  if (typeof actual !== "string" || typeof expected !== "string" ||
      !/^[a-f0-9]+$/i.test(actual) || !/^[a-f0-9]+$/i.test(expected) ||
      actual.length !== expected.length || actual.length % 2 !== 0) return false;
  const left = Buffer.from(actual, "hex");
  const right = Buffer.from(expected, "hex");
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function createFixedWindowLimiter({ windowMs, max, now = Date.now } = {}) {
  if (!Number.isSafeInteger(windowMs) || windowMs < 1 ||
      !Number.isSafeInteger(max) || max < 1) {
    throw new TypeError("A positive windowMs and max are required.");
  }
  const buckets = new Map();
  return function limit(req, res, next) {
    const time = now();
    for (const [key, entry] of buckets) if (entry.resetAt <= time) buckets.delete(key);
    const key = String(req.ip || req.socket?.remoteAddress || "unknown").slice(0, 100);
    let entry = buckets.get(key);
    if (!entry || entry.resetAt <= time) {
      entry = { count: 0, resetAt: time + windowMs };
      buckets.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      res.set("Retry-After", String(Math.max(1, Math.ceil((entry.resetAt - time) / 1000))));
      return res.status(429).json({ error: "Too many attempts. Please try again later." });
    }
    if (buckets.size > 20000) {
      for (const [bucket, value] of buckets) if (value.resetAt <= time) buckets.delete(bucket);
      if (buckets.size > 20000) buckets.delete(buckets.keys().next().value);
    }
    return next();
  };
}

function isValidEmail(value) {
  if (typeof value !== "string" || value.length > 254 || /\s/.test(value)) return false;
  const parts = value.trim().split("@");
  return parts.length === 2 && parts[0].length > 0 && parts[1].includes(".") &&
    !parts[1].startsWith(".") && !parts[1].endsWith(".");
}

module.exports = { safeCompareHex, createFixedWindowLimiter, isValidEmail };
