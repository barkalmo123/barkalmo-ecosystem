import test from "node:test";
import assert from "node:assert/strict";
import { createSubscriptionService } from "../src/billing/subscriptions.js";

function setup() {
  const rows = new Map();
  const repository = {
    async create({subscription}) { rows.set(subscription.id,{...subscription}); return {...rows.get(subscription.id)}; },
    async getForAccount({accountId,subscriptionId}) { const s=rows.get(subscriptionId); return s?.accountId===accountId?{...s}:null; },
    async updateForAccount({accountId,subscriptionId,expectedVersion,patch}) {
      const s=rows.get(subscriptionId);
      if (!s || s.accountId!==accountId || s.version!==expectedVersion) return null;
      Object.assign(s,patch,{version:s.version+1}); return {...s};
    },
    async listForAccount({accountId,limit}) { return [...rows.values()].filter(s=>s.accountId===accountId).slice(0,limit).map(s=>({...s})); }
  };
  const planResolver={async resolve({planId}) { return {id:planId,products:{}}; }};
  const paymentAdapter={async createCheckout(input) { return {provider:"adapter",reference:"checkout_"+input.subscriptionId,saveCardForRenewal:input.saveCardForRenewal,renewalConsentVersion:input.renewalConsentVersion}; }};
  let now=new Date("2026-01-01T00:00:00.000Z");
  const service=createSubscriptionService({repository,planResolver,paymentAdapter,clock:()=>now});
  return {service,rows,setNow:d=>{now=new Date(d);}};
}

test("starts a pending subscription and delegates checkout without activating it",async()=>{
  const {service,rows}=setup();
  const result=await service.start({accountId:"acct_1",planId:"starter",interval:"month",idempotencyKey:"start-1"});
  assert.equal(result.subscription.status,"pending");
  assert.equal(rows.get(result.subscription.id).status,"pending");
  assert.equal(result.checkout.provider,"adapter");
});
test("activates only through the verified-payment adapter boundary",async()=>{
  const {service}=setup();
  const started=await service.start({accountId:"acct_1",planId:"starter",interval:"month",idempotencyKey:"start-2"});
  const active=await service.applyVerifiedPayment({accountId:"acct_1",subscriptionId:started.subscription.id,providerReference:"verified-ref",paidAt:"2026-01-02T00:00:00Z"});
  assert.equal(active.status,"active");
  assert.equal(active.paymentReference,"verified-ref");
});
test("isolates subscription reads by account",async()=>{
  const {service}=setup();
  const started=await service.start({accountId:"acct_1",planId:"starter",interval:"month",idempotencyKey:"start-3"});
  assert.equal(await service.get({accountId:"acct_2",subscriptionId:started.subscription.id}),null);
});
test("records plan changes as pending, versioned changes",async()=>{
  const {service}=setup();
  const started=await service.start({accountId:"acct_1",planId:"starter",interval:"month",idempotencyKey:"start-4"});
  await service.applyVerifiedPayment({accountId:"acct_1",subscriptionId:started.subscription.id,providerReference:"ref",paidAt:"2026-01-02T00:00:00Z"});
  const changed=await service.changePlan({accountId:"acct_1",subscriptionId:started.subscription.id,planId:"professional",interval:"year"});
  assert.equal(changed.pendingChange.planId,"professional");
  assert.equal(changed.pendingChange.effectiveAt,"period_end");
});
test("cancellation at period end does not immediately revoke active status",async()=>{
  const {service}=setup();
  const started=await service.start({accountId:"acct_1",planId:"starter",interval:"month",idempotencyKey:"start-5"});
  await service.applyVerifiedPayment({accountId:"acct_1",subscriptionId:started.subscription.id,providerReference:"ref",paidAt:"2026-01-02T00:00:00Z"});
  const cancelled=await service.cancel({accountId:"acct_1",subscriptionId:started.subscription.id});
  assert.equal(cancelled.status,"active");
  assert.equal(cancelled.cancelAtPeriodEnd,true);
});
test("suspends only after grace deadline",async()=>{
  const {service}=setup();
  const started=await service.start({accountId:"acct_1",planId:"starter",interval:"month",idempotencyKey:"start-6"});
  await service.applyVerifiedPayment({accountId:"acct_1",subscriptionId:started.subscription.id,providerReference:"ref",paidAt:"2026-01-02T00:00:00Z"});
  await service.markPastDue({accountId:"acct_1",subscriptionId:started.subscription.id,graceEndsAt:"2026-01-10T00:00:00Z"});
  await assert.rejects(()=>service.suspendAfterGrace({accountId:"acct_1",subscriptionId:started.subscription.id,now:"2026-01-09T00:00:00Z"}));
  const suspended=await service.suspendAfterGrace({accountId:"acct_1",subscriptionId:started.subscription.id,now:"2026-01-10T00:00:00Z"});
  assert.equal(suspended.status,"suspended");
});

test("passes explicit recurring-card consent to the trusted checkout adapter",async()=>{
  const {service}=setup();
  const result=await service.start({accountId:"acct_1",planId:"starter",interval:"month",idempotencyKey:"start-consent-1",saveCardForRenewal:true,renewalConsentVersion:"barkalmo-ai-recurring-v1"});
  assert.equal(result.checkout.saveCardForRenewal,true);
  assert.equal(result.checkout.renewalConsentVersion,"barkalmo-ai-recurring-v1");
});
test("rejects renewal opt-in without the current explicit consent version",async()=>{
  const {service}=setup();
  await assert.rejects(()=>service.start({accountId:"acct_1",planId:"starter",interval:"month",idempotencyKey:"start-consent-2",saveCardForRenewal:true}),/valid renewal consent/i);
});
