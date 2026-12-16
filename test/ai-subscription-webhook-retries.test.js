import test from "node:test";
import assert from "node:assert/strict";
import { createSubscriptionWebhookService } from "../src/billing/payment-webhooks.js";

test("retry worker reprocesses claimed normalized events and marks them processed", async () => {
 const calls=[];
 const event={provider:"paystack",eventId:"evt_retry_1",type:"subscription.payment_succeeded",occurredAt:"2026-12-16T10:00:00Z",subscriptionReference:"checkout_ref_123",providerReference:"checkout_ref_123",amountMinor:1200,currency:"KES",data:{}};
 const inbox={
  async insertIfAbsent(){return {inserted:true};},
  async markProcessed(v){calls.push(["processed",v]);},
  async markFailed(v){calls.push(["failed",v]);},
  async claimRetryable(v){calls.push(["claim",v]);return [{provider:"paystack",event_id:"evt_retry_1",event}];}
 };
 let applied=0;
 const verifier={async verify(){return event;}};
 const service=createSubscriptionWebhookService({
  verifiers:{paystack:verifier,mpesa:verifier},inbox,
  subscriptionResolver:async()=>({accountId:"acct",subscriptionId:"sub"}),
  onVerifiedPayment:async()=>{applied++;},onPaymentFailure:async()=>{}
 });
 const result=await service.retryFailed({limit:10});
 assert.deepEqual(result,{claimed:1,processed:1,failed:0});
 assert.equal(applied,1);
 assert.equal(calls[0][0],"claim");
 assert.equal(calls[1][0],"processed");
});

test("retry worker retains failed events and reports bounded batch outcome", async () => {
 const event={provider:"paystack",eventId:"evt_retry_2",type:"subscription.payment_succeeded",occurredAt:"2026-12-16T10:00:00Z",subscriptionReference:"missing",providerReference:"missing",amountMinor:1200,currency:"KES",data:{}};
 const calls=[];
 const inbox={async insertIfAbsent(){return {inserted:true};},async markProcessed(){},async markFailed(v){calls.push(v);},async claimRetryable(){return [{provider:"paystack",event_id:event.eventId,event}];}};
 const verifier={async verify(){return event;}};
 const service=createSubscriptionWebhookService({verifiers:{paystack:verifier,mpesa:verifier},inbox,subscriptionResolver:async()=>null,onVerifiedPayment:async()=>{},onPaymentFailure:async()=>{}});
 const result=await service.retryFailed();
 assert.deepEqual(result,{claimed:1,processed:0,failed:1});
 assert.equal(calls[0].reasonCode,"SUBSCRIPTION_NOT_FOUND");
});
