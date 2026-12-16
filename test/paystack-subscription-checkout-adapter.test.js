import test from "node:test";
import assert from "node:assert/strict";
import { createPaystackSubscriptionCheckoutAdapter } from "../src/billing/paystack-subscription-checkout-adapter.js";

function fixture({ verified = true } = {}) {
  const calls = [];
  const records = new Map();
  const checkoutRepository = {
    async getByReference({ reference }) { return records.get(reference) || null; },
    async reserve(record) {
      if (records.has(record.reference)) return { reserved: false, prior: records.get(record.reference) };
      records.set(record.reference, { ...record, status: "initializing" });
      return { reserved: true };
    },
    async recordInitialized(record) { records.set(record.reference, { ...records.get(record.reference), ...record, status: "initialized" }); }
  };
  const adapter = createPaystackSubscriptionCheckoutAdapter({
    env: {
      BARKALMO_PAYSTACK_SECRET_KEY: "sk_test_example",
      BARKALMO_AI_SUBSCRIPTION_CALLBACK_URL: "https://barkalmo.co.ke/ai/billing/callback"
    },
    quoteResolver: { async resolve() { return { planId: "starter", interval: "month", amountMinor: 1200, currency: "KES" }; } },
    customerResolver: { async resolve() { return { email: "customer@example.com" }; } },
    checkoutRepository,
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      const data = options.method === "GET"
        ? {
            reference: "sub_ref_12345678", status: verified ? "success" : "pending",
            amount: 1200, currency: "KES", paid_at: "2026-12-16T10:00:00.000Z",
            metadata: {
              purpose: "barkalmo_subscription", account_id: "acct_1",
              subscription_id: "sub_1", plan_id: "starter", interval: "month"
            }
          }
        : { authorization_url: "https://checkout.paystack.com/example", access_code: "access_1", reference: "sub_ref_12345678" };
      return new Response(JSON.stringify({ status: true, data }), { status: 200 });
    }
  });
  return { adapter, calls, records };
}

test("initializes Paystack checkout from trusted quote and customer identity", async () => {
  const { adapter, calls, records } = fixture();
  const result = await adapter.createCheckout({
    accountId: "acct_1", subscriptionId: "sub_1", planId: "starter",
    interval: "month", idempotencyKey: "sub_ref_12345678"
  });
  assert.equal(result.authorizationUrl, "https://checkout.paystack.com/example");
  assert.equal(records.get("sub_ref_12345678").amountMinor, 1200);
  const request = JSON.parse(calls[0].options.body);
  assert.equal(request.amount, 1200);
  assert.equal(request.metadata.purpose, "barkalmo_subscription");
  assert.equal(request.metadata.account_id, "acct_1");
});

test("reuses the same checkout reference without a second Paystack initialization", async () => {
  const { adapter, calls } = fixture();
  const input = {
    accountId: "acct_1", subscriptionId: "sub_1", planId: "starter",
    interval: "month", idempotencyKey: "sub_ref_12345678"
  };
  await adapter.createCheckout(input);
  const second = await adapter.createCheckout(input);
  assert.equal(second.reused, true);
  assert.equal(calls.length, 1);
});

test("verifies transaction with Paystack using GET and matches account, amount and metadata", async () => {
  const { adapter, calls } = fixture();
  await adapter.createCheckout({
    accountId: "acct_1", subscriptionId: "sub_1", planId: "starter",
    interval: "month", idempotencyKey: "sub_ref_12345678"
  });
  const verified = await adapter.verifyCheckout({
    reference: "sub_ref_12345678", accountId: "acct_1", subscriptionId: "sub_1"
  });
  assert.equal(calls[1].options.method, "GET");
  assert.equal(verified.verified, true);
  assert.equal(verified.amountMinor, 1200);
});

test("does not treat a pending Paystack transaction as paid", async () => {
  const { adapter } = fixture({ verified: false });
  await adapter.createCheckout({
    accountId: "acct_1", subscriptionId: "sub_1", planId: "starter",
    interval: "month", idempotencyKey: "sub_ref_12345678"
  });
  const result = await adapter.verifyCheckout({
    reference: "sub_ref_12345678", accountId: "acct_1", subscriptionId: "sub_1"
  });
  assert.equal(result.verified, false);
  assert.equal(result.status, "pending");
});

test("rejects a checkout reference owned by another account", async () => {
  const { adapter } = fixture();
  await adapter.createCheckout({
    accountId: "acct_1", subscriptionId: "sub_1", planId: "starter",
    interval: "month", idempotencyKey: "sub_ref_12345678"
  });
  await assert.rejects(
    adapter.verifyCheckout({ reference: "sub_ref_12345678", accountId: "acct_other", subscriptionId: "sub_1" }),
    error => error.code === "SUBSCRIPTION_CHECKOUT_NOT_FOUND"
  );
});
