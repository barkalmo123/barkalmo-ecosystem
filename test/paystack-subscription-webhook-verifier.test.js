import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createPaystackSubscriptionWebhookVerifier } from "../src/billing/paystack-subscription-webhook-verifier.js";

test("accepts only a valid HMAC-SHA512 Paystack subscription event", async()=>{
 const secretKey="test_secret";
 const rawBody=Buffer.from(JSON.stringify({event:"charge.success",data:{id:987,reference:"sub_ref_12345678",status:"success",amount:1200,currency:"KES",paid_at:"2026-12-16T10:00:00Z",metadata:{purpose:"barkalmo_subscription",account_id:"00000000-0000-4000-8000-000000000001",subscription_id:"00000000-0000-4000-8000-000000000002",plan_id:"starter",interval:"month"}}}));
 const signature=createHmac("sha512",secretKey).update(rawBody).digest("hex");
 const verifier=createPaystackSubscriptionWebhookVerifier({resolveSecretKey:async()=>secretKey});
 const event=await verifier.verify({headers:new Headers({"x-paystack-signature":signature}),rawBody});
 assert.equal(event.provider,"paystack");
 assert.equal(event.type,"subscription.payment_succeeded");
 assert.equal(event.providerReference,"sub_ref_12345678");
});

test("rejects a forged Paystack webhook signature",async()=>{
 const rawBody=Buffer.from(JSON.stringify({event:"charge.success",data:{reference:"sub_ref_12345678",metadata:{purpose:"barkalmo_subscription"}}}));
 const verifier=createPaystackSubscriptionWebhookVerifier({resolveSecretKey:async()=> "test_secret"});
 await assert.rejects(verifier.verify({headers:new Headers({"x-paystack-signature":"00"}),rawBody}));
});

test("rejects non-subscription Paystack events",async()=>{
 const secretKey="test_secret",rawBody=Buffer.from(JSON.stringify({event:"transfer.success",data:{reference:"x"}}));
 const signature=createHmac("sha512",secretKey).update(rawBody).digest("hex");
 const verifier=createPaystackSubscriptionWebhookVerifier({resolveSecretKey:async()=>secretKey});
 await assert.rejects(verifier.verify({headers:new Headers({"x-paystack-signature":signature}),rawBody}));
});

test("accepts signed recurring renewal events only with attempt and period metadata",async()=>{
 const secretKey="test_secret";
 const rawBody=Buffer.from(JSON.stringify({event:"charge.success",data:{id:988,reference:"bai-renewal-ref123",status:"success",amount:1200,currency:"KES",paid_at:"2026-12-17T12:00:00Z",metadata:{purpose:"barkalmo_subscription_renewal",account_id:"00000000-0000-4000-8000-000000000001",subscription_id:"00000000-0000-4000-8000-000000000002",renewal_attempt_id:"00000000-0000-4000-8000-000000000003",period_end:"2026-12-17T11:00:00.000Z"}}}));
 const signature=createHmac("sha512",secretKey).update(rawBody).digest("hex");
 const verifier=createPaystackSubscriptionWebhookVerifier({resolveSecretKey:async()=>secretKey});
 const event=await verifier.verify({headers:new Headers({"x-paystack-signature":signature}),rawBody});
 assert.equal(event.purpose,"barkalmo_subscription_renewal");
 assert.equal(event.data.renewalAttemptId,"00000000-0000-4000-8000-000000000003");
});
test("rejects recurring renewal webhooks missing attempt metadata",async()=>{
 const secretKey="test_secret";
 const rawBody=Buffer.from(JSON.stringify({event:"charge.success",data:{reference:"bai-renewal-ref123",metadata:{purpose:"barkalmo_subscription_renewal",account_id:"00000000-0000-4000-8000-000000000001",subscription_id:"00000000-0000-4000-8000-000000000002"}}}));
 const signature=createHmac("sha512",secretKey).update(rawBody).digest("hex");
 const verifier=createPaystackSubscriptionWebhookVerifier({resolveSecretKey:async()=>secretKey});
 await assert.rejects(verifier.verify({headers:new Headers({"x-paystack-signature":signature}),rawBody}));
});

test("resolves webhook signing secret from the event's pinned provider reference",async()=>{
 const secretKey="pinned-account-secret",rawBody=Buffer.from(JSON.stringify({event:"charge.success",data:{id:990,reference:"bai-pinned-ref123",status:"success",amount:1200,currency:"KES",paid_at:"2026-12-17T12:00:00Z",metadata:{purpose:"barkalmo_subscription",account_id:"00000000-0000-4000-8000-000000000001",subscription_id:"00000000-0000-4000-8000-000000000002",plan_id:"starter",interval:"month"}}}));
 const signature=createHmac("sha512",secretKey).update(rawBody).digest("hex");let resolved=null;
 const verifier=createPaystackSubscriptionWebhookVerifier({resolveSecretKey:async input=>{resolved=input;return secretKey;}});
 const event=await verifier.verify({headers:new Headers({"x-paystack-signature":signature}),rawBody});
 assert.equal(event.providerReference,"bai-pinned-ref123");assert.deepEqual(resolved,{reference:"bai-pinned-ref123",purpose:"barkalmo_subscription",currency:"KES"});
});
