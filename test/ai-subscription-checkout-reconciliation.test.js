import test from "node:test";
import assert from "node:assert/strict";
import { createSubscriptionCheckoutReconciler } from "../src/billing/subscription-checkout-reconciler.js";

const now = new Date("2026-12-17T12:00:00.000Z");
const rows = [
  { reference: "bai-paid-00000001", accountId: "acct-1", subscriptionId: "sub-1" },
  { reference: "bai-abandoned-0002", accountId: "acct-2", subscriptionId: "sub-2" },
  { reference: "bai-pending-00003", accountId: "acct-3", subscriptionId: "sub-3" },
  { reference: "bai-missing-00004", accountId: "acct-4", subscriptionId: "sub-4" }
];

test("reconciles stale Paystack checkouts without creating new provider charges", async () => {
  const calls = [];
  const repository = {
    async listStale(input) { calls.push(["list", input]); return rows; },
    async recordVerified(input) { calls.push(["paid", input]); },
    async markInitializationFailed(input) { calls.push(["retired", input]); },
    async markReconciliationPending(input) { calls.push(["pending", input]); }
  };
  const adapter = {
    async verifyCheckout({ reference }) {
      calls.push(["verify", reference]);
      if (reference === rows[0].reference) return {
        verified: true, reference, paidAt: now.toISOString(), providerTransactionId: "123"
      };
      if (reference === rows[1].reference) return { verified: false, status: "abandoned" };
      if (reference === rows[2].reference) return { verified: false, status: "pending" };
      const error = new Error("not found"); error.code = "PAYSTACK_TRANSACTION_NOT_FOUND"; throw error;
    }
  };
  const applied = [];
  const service = { async applyVerifiedPayment(input) { calls.push(["applied", input]); applied.push(input); return { id: input.subscriptionId }; } };
  const reconciler = createSubscriptionCheckoutReconciler({
    checkoutRepository: repository, checkoutAdapter: adapter, subscriptionService: service,
    clock: () => now, staleAfterMs: 300000, batchSize: 10
  });
  const result = await reconciler.runOnce();
  assert.deepEqual(result, { checked: 4, verified: 1, retired: 2, pending: 1, failed: 0 });
  assert.equal(applied.length, 1);
  assert.equal(applied[0].subscriptionId, "sub-1");
  assert.ok(calls.findIndex(call => call[0] === "applied") < calls.findIndex(call => call[0] === "paid"));
  assert.equal(calls.filter(call => call[0] === "verify").length, 4);
  assert.equal(calls.some(call => call[0] === "charge"), false);
  assert.ok(calls.some(call => call[0] === "pending" && call[1].reference === rows[2].reference));
  assert.deepEqual(calls[0], ["list", { olderThan: "2026-12-17T11:55:00.000Z", limit: 10 }]);
});

test("retains checkout when subscription activation fails so reconciliation can retry", async () => {
  const calls = [];
  const repository = {
    async listStale() { return [rows[0]]; },
    async recordVerified(input) { calls.push(["paid", input]); },
    async markInitializationFailed(input) { calls.push(["retired", input]); },
    async markReconciliationPending(input) { calls.push(["pending", input]); }
  };
  const reconciler = createSubscriptionCheckoutReconciler({
    checkoutRepository: repository,
    checkoutAdapter: { async verifyCheckout() { return { verified: true, reference: rows[0].reference, paidAt: now.toISOString() }; } },
    subscriptionService: { async applyVerifiedPayment(input) { calls.push(["applied", input]); return null; } },
    clock: () => now
  });
  const result = await reconciler.runOnce();
  assert.deepEqual(result, { checked: 1, verified: 0, retired: 0, pending: 0, failed: 1 });
  assert.equal(calls[0][0], "applied");
  assert.equal(calls.some(call => call[0] === "paid"), false);
  assert.equal(calls.some(call => call[0] === "retired"), false);
});

test("validates reconciliation dependencies and batch bounds", () => {
  assert.throws(() => createSubscriptionCheckoutReconciler(), /repository/i);
  const repository = { listStale() {}, markInitializationFailed() {}, markReconciliationPending() {}, recordVerified() {} };
  const adapter = { verifyCheckout() {} };
  const service = { applyVerifiedPayment() {} };
  assert.throws(() => createSubscriptionCheckoutReconciler({
    checkoutRepository: repository, checkoutAdapter: adapter, subscriptionService: service, batchSize: 101
  }), /batchSize/i);
});


test("keeps a paid checkout retryable when reusable-card persistence fails", async () => {
  const calls = [];
  let persistAttempts = 0;
  const repository = {
    async listStale() { return [rows[0]]; },
    async recordVerified(input) { calls.push(["paid", input]); },
    async markInitializationFailed(input) { calls.push(["retired", input]); },
    async markReconciliationPending(input) { calls.push(["pending", input]); }
  };
  const reconciler = createSubscriptionCheckoutReconciler({
    checkoutRepository: repository,
    checkoutAdapter: {
      async verifyCheckout() {
        calls.push(["verified"]);
        return { verified: true, reference: rows[0].reference, paidAt: now.toISOString() };
      }
    },
    subscriptionService: {
      async applyVerifiedPayment(input) {
        calls.push(["applied", input]);
        return { id: input.subscriptionId };
      }
    },
    onVerifiedPayment: async () => {
      persistAttempts++;
      if (persistAttempts === 1) throw new Error("authorization vault temporarily unavailable");
    },
    clock: () => now
  });

  const first = await reconciler.runOnce();
  assert.deepEqual(first, { checked: 1, verified: 0, retired: 0, pending: 1, failed: 0 });
  assert.equal(calls.some(call => call[0] === "paid"), false);
  assert.ok(calls.some(call => call[0] === "pending"));

  const second = await reconciler.runOnce();
  assert.deepEqual(second, { checked: 1, verified: 1, retired: 0, pending: 0, failed: 0 });
  assert.equal(persistAttempts, 2);
  assert.equal(calls.filter(call => call[0] === "verified").length, 2);
  assert.equal(calls.filter(call => call[0] === "applied").length, 2);
  assert.equal(calls.filter(call => call[0] === "paid").length, 1);
  assert.equal(calls.some(call => call[0] === "charge"), false);
});
