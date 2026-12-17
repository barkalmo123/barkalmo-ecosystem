import test from "node:test";
import assert from "node:assert/strict";
import { createPaystackSubscriptionCheckoutAdapter } from "../src/billing/paystack-subscription-checkout-adapter.js";

function fixture({ verifyStatus = "success", missingVerify = false, authorization = null } = {}) {
  const calls = [];
  const resolverCalls = [];
  let defaultAccountId = "central-account-1";
  const records = new Map();
  const currentBySubscription = new Map();
  const checkoutRepository = {
    async getByReference({ reference }) { return records.get(reference) || null; },
    async reserve(input) {
      const current = currentBySubscription.get(input.subscriptionId);
      const prior = current ? records.get(current) : null;
      if (prior && !["failed", "expired"].includes(prior.status)) return { reserved: false, prior, reference: current };
      const row = { ...input, status: "initializing", createdAt: new Date().toISOString() };
      records.set(input.reference, row);
      currentBySubscription.set(input.subscriptionId, input.reference);
      return { reserved: true, reference: input.reference };
    },
    async markInitializationFailed({ reference }) {
      const row = records.get(reference);
      if (row) row.status = "failed";
    },
    async recordInitialized(input) {
      records.set(input.reference, { ...records.get(input.reference), ...input, status: "initialized" });
    },
    async recordVerified({ reference, paidAt, providerTransactionId }) {
      records.set(reference, { ...records.get(reference), status: "paid", paidAt, providerTransactionId });
    }
  };
  const adapter = createPaystackSubscriptionCheckoutAdapter({
    env: {
      BARKALMO_AI_SUBSCRIPTION_CALLBACK_URL: "https://barkalmo.co.ke/ai/billing/callback"
    },
    resolveCentralPaystackAccount: async ({currency,accountId}) => { resolverCalls.push({currency,accountId}); const selected=accountId||defaultAccountId; return {accountId:selected,displayName:"Barkalmo Main",credentials:{secretKey:"sk_test_"+selected}}; },
    quoteResolver: { async resolve() { return { planId: "starter", interval: "month", amountMinor: 1200, currency: "KES" }; } },
    customerResolver: { async resolve() { return { email: "customer@example.com" }; } },
    checkoutRepository,
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (options.method === "GET") {
        if (missingVerify) return new Response(JSON.stringify({ status: false, message: "Transaction not found" }), { status: 404 });
        const reference = decodeURIComponent(url.split("/").pop());
        const row = records.get(reference);
        const data = {
          reference, status: verifyStatus, amount: 1200, currency: "KES",
          paid_at: "2026-12-16T10:00:00.000Z",
          metadata: { purpose: "barkalmo_subscription", account_id: "acct_1",
            subscription_id: "sub_1", plan_id: "starter", interval: "month" },
          ...(authorization ? { authorization } : {})
        };
        return new Response(JSON.stringify({ status: true, data }), { status: 200 });
      }
      const request = JSON.parse(options.body);
      return new Response(JSON.stringify({ status: true, data: {
        authorization_url: "https://checkout.paystack.com/example",
        access_code: "access_1", reference: request.reference
      }}), { status: 200 });
    }
  });
  return { adapter, calls, records, currentBySubscription, resolverCalls, setDefaultAccount(value){defaultAccountId=value;} };
}

const input = { accountId: "acct_1", subscriptionId: "sub_1", planId: "starter",
  interval: "month", idempotencyKey: "client_idempotency_123" };

test("generates a server-owned Paystack reference from trusted quote and customer identity", async () => {
  const { adapter, calls, records } = fixture();
  const result = await adapter.createCheckout(input);
  assert.match(result.reference, /^bai-[a-f0-9]{32}$/);
  assert.notEqual(result.reference, input.idempotencyKey);
  assert.equal(result.authorizationUrl, "https://checkout.paystack.com/example");
  assert.equal(records.get(result.reference).amountMinor, 1200);
  const request = JSON.parse(calls[0].options.body);
  assert.equal(request.reference, result.reference);
  assert.equal(request.amount, 1200);
  assert.equal(request.metadata.purpose, "barkalmo_subscription");
  assert.equal(request.metadata.account_id, "acct_1");
});

test("pins checkout verification to the original central account after the default changes",async()=>{
  const {adapter,calls,records,resolverCalls,setDefaultAccount}=fixture();
  const created=await adapter.createCheckout(input);
  assert.equal(records.get(created.reference).providerAccountId,"central-account-1");
  setDefaultAccount("central-account-2");
  const verified=await adapter.verifyCheckout({reference:created.reference,accountId:"acct_1",subscriptionId:"sub_1"});
  assert.equal(verified.verified,true);
  const verifyCall=calls.find(call=>call.options.method==="GET");
  assert.equal(verifyCall.options.headers.authorization,"Bearer sk_test_central-account-1");
  assert.deepEqual(resolverCalls.at(-1),{currency:"KES",accountId:"central-account-1"});
});
test("reuses the existing checkout for an idempotent subscription start", async () => {
  const { adapter, calls } = fixture();
  const first = await adapter.createCheckout(input);
  const second = await adapter.createCheckout(input);
  assert.equal(second.reused, true);
  assert.equal(second.reference, first.reference);
  assert.equal(calls.length, 1);
});

test("verifies transaction with Paystack and matches account, amount and metadata", async () => {
  const { adapter, calls } = fixture();
  const created = await adapter.createCheckout(input);
  const verified = await adapter.verifyCheckout({
    reference: created.reference, accountId: "acct_1", subscriptionId: "sub_1"
  });
  assert.equal(calls[1].options.method, "GET");
  assert.equal(verified.verified, true);
  assert.equal(verified.amountMinor, 1200);
});

test("does not treat a pending Paystack transaction as paid", async () => {
  const { adapter } = fixture({ verifyStatus: "pending" });
  const created = await adapter.createCheckout(input);
  const result = await adapter.verifyCheckout({
    reference: created.reference, accountId: "acct_1", subscriptionId: "sub_1"
  });
  assert.equal(result.verified, false);
  assert.equal(result.status, "pending");
});

test("recovers a stale initialization with no provider transaction using a fresh reference", async () => {
  const { adapter, calls, records, currentBySubscription } = fixture({ missingVerify: true });
  const first = await adapter.createCheckout(input);
  const prior = records.get(first.reference);
  prior.status = "initializing";
  prior.authorizationUrl = null;
  prior.accessCode = null;
  prior.createdAt = new Date(Date.now() - 6 * 60 * 1000).toISOString();
  const recovered = await adapter.createCheckout(input);
  assert.notEqual(recovered.reference, first.reference);
  assert.equal(records.get(first.reference).status, "failed");
  assert.equal(currentBySubscription.get("sub_1"), recovered.reference);
  assert.equal(calls.filter(call => call.options.method === "POST").length, 2);
  assert.equal(calls.filter(call => call.options.method === "GET").length, 1);
});

test("does not create a second transaction while the stale provider transaction is still pending", async () => {
  const { adapter, calls, records } = fixture({ verifyStatus: "pending" });
  const first = await adapter.createCheckout(input);
  const prior = records.get(first.reference);
  prior.status = "initializing";
  prior.authorizationUrl = null;
  prior.accessCode = null;
  prior.createdAt = new Date(Date.now() - 6 * 60 * 1000).toISOString();
  await assert.rejects(adapter.createCheckout(input), error => error.code === "PAYMENT_CHECKOUT_RECOVERY_PENDING");
  assert.equal(calls.filter(call => call.options.method === "POST").length, 1);
});

test("rejects a checkout reference owned by another account", async () => {
  const { adapter } = fixture();
  const created = await adapter.createCheckout(input);
  await assert.rejects(
    adapter.verifyCheckout({ reference: created.reference, accountId: "acct_other", subscriptionId: "sub_1" }),
    error => error.code === "SUBSCRIPTION_CHECKOUT_NOT_FOUND"
  );
});

test("retires an abandoned checkout and issues a fresh unique reference", async () => {
  const { adapter, calls, records } = fixture({ verifyStatus: "abandoned" });
  const first = await adapter.createCheckout(input);
  const prior = records.get(first.reference);
  prior.createdAt = new Date(Date.now() - 6 * 60 * 1000).toISOString();
  const recovered = await adapter.createCheckout(input);
  assert.notEqual(recovered.reference, first.reference);
  assert.equal(records.get(first.reference).status, "failed");
  assert.equal(calls.filter(call => call.options.method === "POST").length, 2);
});

test("surfaces a payment found during recovery for server-side activation", async () => {
  const { adapter, calls, records } = fixture({ verifyStatus: "success" });
  const first = await adapter.createCheckout(input);
  const prior = records.get(first.reference);
  prior.status = "initializing";
  prior.authorizationUrl = null;
  prior.accessCode = null;
  prior.createdAt = new Date(Date.now() - 6 * 60 * 1000).toISOString();
  const recovered = await adapter.createCheckout(input);
  assert.equal(recovered.paymentDetected, true);
  assert.equal(recovered.reference, first.reference);
  assert.equal(records.get(first.reference).status, "initializing");
  assert.equal(calls.filter(call => call.options.method === "POST").length, 1);
});

test("returns reusable card authorization only from the verified provider transaction and preserves original email", async () => {
  const { adapter } = fixture({ authorization: {
    authorization_code: "AUTH_test_123", reusable: true, channel: "card",
    signature: "SIG_unique_1", card_type: "visa", last4: "4242",
    exp_month: "08", exp_year: "2030", bank: "Test Bank", country_code: "KE"
  } });
  const created = await adapter.createCheckout({ ...input, saveCardForRenewal: true, renewalConsentVersion: "barkalmo-ai-recurring-v1" });
  const verified = await adapter.verifyCheckout({ reference: created.reference, accountId: "acct_1", subscriptionId: "sub_1" });
  assert.equal(verified.authorization.authorizationCode, "AUTH_test_123");
  assert.equal(verified.authorization.reusable, true);
  assert.equal(verified.authorization.channel, "card");
  assert.equal(verified.customerEmail, "customer@example.com");
  assert.equal(verified.saveCardForRenewal, true);
  assert.equal(verified.renewalConsentVersion, "barkalmo-ai-recurring-v1");
});
