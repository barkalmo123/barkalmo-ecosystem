import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createPaystackSubscriptionWebhookVerifier } from "../src/billing/paystack-subscription-webhook-verifier.js";
import { createSubscriptionWebhookService } from "../src/billing/payment-webhooks.js";

test("verified Paystack subscription event satisfies inbox processor contract", async () => {
  const secretKey = "test_secret";
  const accountId = "00000000-0000-4000-8000-000000000001";
  const subscriptionId = "00000000-0000-4000-8000-000000000002";
  const rawBody = Buffer.from(JSON.stringify({
    event: "charge.success",
    data: {
      id: 987,
      reference: "sub_ref_12345678",
      status: "success",
      amount: 1200,
      currency: "KES",
      paid_at: "2026-12-16T10:00:00Z",
      metadata: {
        purpose: "barkalmo_subscription",
        account_id: accountId,
        subscription_id: subscriptionId,
        plan_id: "starter",
        interval: "month"
      }
    }
  }));
  const signature = createHmac("sha512", secretKey).update(rawBody).digest("hex");
  const verifier = createPaystackSubscriptionWebhookVerifier({ secretKey });
  const processed = [];
  const inbox = {
    async insertIfAbsent() { return { inserted: true }; },
    async markProcessed(value) { processed.push(["processed", value]); },
    async markFailed(value) { processed.push(["failed", value]); }
  };
  const service = createSubscriptionWebhookService({
    verifiers: { paystack: verifier, mpesa: verifier },
    inbox,
    subscriptionResolver: async ({ subscriptionReference }) => subscriptionReference === "sub_ref_12345678"
      ? { accountId, subscriptionId } : null,
    onVerifiedPayment: async context => {
      assert.equal(context.accountId, accountId);
      assert.equal(context.subscriptionId, subscriptionId);
      assert.equal(context.amountMinor, 1200);
      assert.equal(context.currency, "KES");
    },
    onPaymentFailure: async () => assert.fail("success event must not invoke failure handler")
  });

  const result = await service.receive({
    provider: "paystack",
    headers: new Headers({ "x-paystack-signature": signature }),
    rawBody
  });

  assert.deepEqual(result, {
    accepted: true,
    duplicate: false,
    eventId: "987",
    processed: true
  });
  assert.equal(processed.length, 1);
  assert.equal(processed[0][0], "processed");
});
