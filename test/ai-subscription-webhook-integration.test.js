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
  const verifier = createPaystackSubscriptionWebhookVerifier({ resolveSecretKey:async()=>secretKey });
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

test("routes signed recurring renewal webhook context without losing renewal purpose",async()=>{
 const secretKey="test_secret",accountId="00000000-0000-4000-8000-000000000001",subscriptionId="00000000-0000-4000-8000-000000000002";
 const rawBody=Buffer.from(JSON.stringify({event:"charge.success",data:{id:989,reference:"bai-renewal-ref123",status:"success",amount:1200,currency:"KES",paid_at:"2026-12-17T12:00:00Z",metadata:{purpose:"barkalmo_subscription_renewal",account_id:accountId,subscription_id:subscriptionId,renewal_attempt_id:"00000000-0000-4000-8000-000000000003",period_end:"2026-12-17T11:00:00.000Z"}}}));
 const signature=createHmac("sha512",secretKey).update(rawBody).digest("hex");
 const verifier=createPaystackSubscriptionWebhookVerifier({resolveSecretKey:async()=>secretKey});
 let context;
 const service=createSubscriptionWebhookService({
  verifiers:{paystack:verifier,mpesa:verifier},
  inbox:{async insertIfAbsent(){return {inserted:true};},async markProcessed(){},async markFailed(){}},
  subscriptionResolver:async({subscriptionReference})=>subscriptionReference==="bai-renewal-ref123"?{accountId,subscriptionId,purpose:"barkalmo_subscription_renewal"}:null,
  onVerifiedPayment:async value=>{context=value;},
  onPaymentFailure:async()=>assert.fail("success must not invoke failure handler")
 });
 const result=await service.receive({provider:"paystack",headers:new Headers({"x-paystack-signature":signature}),rawBody});
 assert.equal(result.processed,true);
 assert.equal(context.purpose,"barkalmo_subscription_renewal");
 assert.equal(context.providerReference,"bai-renewal-ref123");
});
