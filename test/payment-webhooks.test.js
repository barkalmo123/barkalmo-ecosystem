import test from "node:test";
import assert from "node:assert/strict";
import {createSubscriptionWebhookService} from "../src/billing/payment-webhooks.js";
function setup({duplicate=false,valid=true,type="subscription.payment_succeeded"}={}) {
 const calls=[];
 const inbox={async insertIfAbsent(x){calls.push(["insert",x]);return {inserted:!duplicate};},async markProcessed(x){calls.push(["processed",x]);},async markFailed(x){calls.push(["failed",x]);}};
 const verifier={async verify(){if(!valid)throw Error("bad signature");return {provider:"mpesa",eventId:"evt_1",type,occurredAt:"2026-05-01T10:00:00Z",subscriptionReference:"subref_1",providerReference:"pay_1",amountMinor:50000,currency:"kes",data:{ignored:"untrusted"}};}};
 const service=createSubscriptionWebhookService({verifiers:{mpesa:verifier,paystack:{verify:verifier.verify}},inbox,subscriptionResolver:async()=>({accountId:"acct_1",subscriptionId:"sub_1"}),onVerifiedPayment:async c=>calls.push(["paid",c]),onPaymentFailure:async c=>calls.push(["failed-payment",c])});
 return {service,calls};
}
const input={provider:"mpesa",headers:{},rawBody:new Uint8Array([1,2,3])};
test("verified event is normalized, scoped and processed",async()=>{const {service,calls}=setup();const r=await service.receive(input);assert.equal(r.processed,true);assert.equal(calls[0][1].scope,"barkalmo_subscription");assert.equal(calls[1][0],"paid");assert.equal(calls[1][1].accountId,"acct_1");});
test("duplicate provider event is not processed twice",async()=>{const {service,calls}=setup({duplicate:true});const r=await service.receive(input);assert.equal(r.duplicate,true);assert.equal(calls.length,1);});
test("invalid signature is rejected before inbox write",async()=>{const {service,calls}=setup({valid:false});await assert.rejects(()=>service.receive(input),e=>e.code==="SIGNATURE_INVALID");assert.equal(calls.length,0);});
test("unsupported provider and missing raw body fail closed",async()=>{const {service}=setup();await assert.rejects(()=>service.receive({...input,provider:"unknown"}),e=>e.code==="UNSUPPORTED_PROVIDER");await assert.rejects(()=>service.receive({...input,rawBody:null}),e=>e.code==="INVALID_BODY");});
test("refund event is retained for reconciliation, not auto-refunded",async()=>{const {service,calls}=setup({type:"subscription.refund_recorded"});await assert.rejects(()=>service.receive(input),e=>e.code==="UNSUPPORTED_EVENT_ACTION");assert.equal(calls.at(-1)[0],"failed");});
