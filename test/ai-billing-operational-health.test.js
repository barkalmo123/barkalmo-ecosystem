import test from "node:test";
import assert from "node:assert/strict";
import { createAiBillingOperationalHealth } from "../src/billing/ai-billing-operational-health.js";

const now = new Date("2026-12-17T12:00:00.000Z");
function fixture(rows = {}) {
  const calls = [];
  const pool = { async query(sql, params) {
    calls.push({ sql, params });
    if (sql.includes("subscription_checkouts")) return { rows: [rows.checkouts || {}] };
    if (sql.includes("webhook_inbox")) return { rows: [rows.webhooks || {}] };
    return { rows: [rows.subscriptions || {}] };
  }};
  return { health: createAiBillingOperationalHealth({ pool, clock: () => now }), calls };
}

test("returns aggregate-only billing health counters and attention flags", async () => {
  const { health, calls } = fixture({
    checkouts: { stale: 2, initializing: 1, initialized: 1, paid_unarchived: 3 },
    webhooks: { failed: 4, received: 1, stale_locks: 2, retry_due: 3, exhausted: 1 },
    subscriptions: { past_due: 2, grace: 1, suspended: 1, unchanged_24h: 7 }
  });
  const result = await health.snapshot();
  assert.equal(result.status, "attention_required");
  assert.deepEqual(result.attention, ["STALE_CHECKOUTS", "WEBHOOK_RECOVERY_DUE", "WEBHOOK_RETRIES_EXHAUSTED", "SUBSCRIPTIONS_NEED_PAYMENT"]);
  assert.deepEqual(result.checkouts, { stale: 2, initializing: 1, initialized: 1, paidUnarchived: 3 });
  assert.equal(calls.length, 3);
  assert.ok(calls.every(call => !/email|authorization_code|provider_reference|account_id|event_payload/i.test(call.sql)));
});

test("reports healthy when all operational counters are zero", async () => {
  const { health } = fixture();
  const result = await health.snapshot();
  assert.equal(result.status, "healthy");
  assert.deepEqual(result.attention, []);
});

test("uses bounded configurable stale thresholds", async () => {
  assert.throws(() => createAiBillingOperationalHealth({ pool: { query() {} }, staleAfterMs: 100 }), /staleAfterMs/);
  assert.throws(() => createAiBillingOperationalHealth({ pool: { query() {} }, batchAgeMs: 31 * 86400000 }), /batchAgeMs/);
});

test("rejects an invalid clock value", async () => {
  const health = createAiBillingOperationalHealth({ pool: { query: async () => ({ rows: [{}] }) }, clock: () => "not-a-date" });
  await assert.rejects(health.snapshot(), /valid Date/);
});
