import test from "node:test";
import assert from "node:assert/strict";
import { createAiSubscriptionRenewalWorker } from "../src/billing/ai-subscription-renewal-worker.js";

const now=new Date("2026-12-17T12:00:00.000Z");
const candidate={accountId:"acct-1",subscriptionId:"sub-1",planId:"pro",interval:"month",periodEnd:"2026-12-17T11:00:00.000Z",authorizationId:"auth-1",envelope:{ciphertext:"x",iv:"y",tag:"z",keyVersion:1},card:{last4:"4242"},attempt:null};
const attempt={attemptId:"attempt-1",accountId:"acct-1",subscriptionId:"sub-1",authorizationId:"auth-1",providerAccountId:"central-account-1",periodEnd:candidate.periodEnd,attemptNumber:1,amountMinor:1200,currency:"KES",reference:"bai-renewal-reference-1",status:"reserved",submittedAt:null,authorizationUrl:null};
function setup({chargeResult={},verifyResult={verified:true,status:"success",reference:attempt.reference,paidAt:now.toISOString(),providerTransactionId:"tx-1"},submittedAt=null,chargeAllowed=true}={}){
 const calls=[];
 const repo={
  async listDueCandidates(input){calls.push(["listDue",input]);return [candidate];},
  async reserveAttempt(input){calls.push(["reserve",input]);return {attemptId:attempt.attemptId,attemptNumber:1,status:"reserved",reference:attempt.reference};},
  async claimAttempts(){return [{...attempt,submittedAt}];},
  async getAuthorization(input){calls.push(["getAuthorization",input]);return {ciphertext:"x",iv:"y",tag:"z",keyVersion:1};},
  async markChargeInitiated(input){calls.push(["initiated",input]);return chargeAllowed;},
  async markSucceeded(input){calls.push(["succeeded",input]);},
  async markFailed(input){calls.push(["failed",input]);},
  async releasePending(input){calls.push(["pending",input]);}
 };
 const service={
  async get(){return {status:"active"};},
  async markPastDue(input){calls.push(["pastDue",input]);return {status:"past_due"};},
  async applyVerifiedPayment(input){calls.push(["apply",input]);return {status:"active"};}
 };
 const adapter={
  async charge(input){calls.push(["charge",input]);return {paused:chargeResult.paused===true,authorizationUrl:chargeResult.authorizationUrl||null,status:chargeResult.status||"pending"};},
  async verify(input){calls.push(["verify",input]);return verifyResult;}
 };
 const worker=createAiSubscriptionRenewalWorker({
  renewalRepository:repo,recurringAdapter:adapter,authorizationVault:{open(input){calls.push(["open",input]);return {authorizationCode:"AUTH_SECRET",email:"original@example.com"};}},
  quoteResolver:{async resolve(){return {planId:"pro",interval:"month",amountMinor:1200,currency:"KES"};}},
  subscriptionService:service,env:{BARKALMO_AI_RECURRING_CHARGES_ENABLED:"true"},clock:()=>now,graceDays:7
 });
 return {worker,calls};
}

test("recurring charges remain disabled unless explicitly enabled",async()=>{
 const worker=createAiSubscriptionRenewalWorker({env:{}});
 const result=await worker.runOnce();
 assert.equal(result.enabled,false);
 assert.equal(result.claimed,0);
});
test("charges a due opt-in card with a server reference and extends only after provider verification",async()=>{
 const {worker,calls}=setup();
 const result=await worker.runOnce();
 assert.deepEqual(result,{enabled:true,discovered:1,reserved:1,claimed:1,succeeded:1,failed:0,pending:0});
 const charge=calls.find(x=>x[0]==="charge")[1];
 assert.equal(charge.authorizationCode,"AUTH_SECRET");
 assert.equal(charge.email,"original@example.com");
 assert.match(charge.reference,/^bai-renewal-/);
 assert.ok(calls.findIndex(x=>x[0]==="verify")>calls.findIndex(x=>x[0]==="charge"));
 assert.ok(calls.findIndex(x=>x[0]==="apply")<calls.findIndex(x=>x[0]==="succeeded"));
 assert.ok(calls.some(x=>x[0]==="pastDue"));
});
test("stores Paystack 2FA challenge without extending subscription or charging again",async()=>{
 const {worker,calls}=setup({chargeResult:{paused:true,authorizationUrl:"https://checkout.paystack.com/resume/test"}});
 const result=await worker.runOnce();
 assert.equal(result.pending,1);
 assert.ok(calls.some(x=>x[0]==="pending"&&x[1].authorizationUrl==="https://checkout.paystack.com/resume/test"));
 assert.equal(calls.some(x=>x[0]==="verify"),false);
 assert.equal(calls.some(x=>x[0]==="apply"),false);
});
test("reconciles an already submitted attempt without submitting another charge",async()=>{
 const {worker,calls}=setup({submittedAt:"2026-12-17T11:59:00.000Z",verifyResult:{verified:false,status:"pending",reference:attempt.reference}});
 const result=await worker.runOnce();
 assert.equal(result.pending,1);
 assert.equal(calls.some(x=>x[0]==="charge"),false);
 assert.ok(calls.some(x=>x[0]==="verify"));
});
test("marks verified failed renewals failed and starts grace without retrying an unverified payment",async()=>{
 const {worker,calls}=setup({verifyResult:{verified:false,status:"failed",reference:attempt.reference}});
 const result=await worker.runOnce();
 assert.equal(result.failed,1);
 assert.ok(calls.some(x=>x[0]==="failed"));
 assert.ok(calls.some(x=>x[0]==="pastDue"));
 assert.equal(calls.some(x=>x[0]==="apply"),false);
});
test("requires a configured grace period before automatic charges can be enabled",()=>{
 assert.throws(()=>createAiSubscriptionRenewalWorker({
  renewalRepository:{listDueCandidates(){},reserveAttempt(){},claimAttempts(){},getAuthorization(){},markChargeInitiated(){},markSucceeded(){},markFailed(){},releasePending(){}},
  recurringAdapter:{charge(){},verify(){}},authorizationVault:{open(){}},quoteResolver:{resolve(){}},
  subscriptionService:{applyVerifiedPayment(){},get(){},markPastDue(){}},
  env:{BARKALMO_AI_RECURRING_CHARGES_ENABLED:"true"},graceDays:0
 }),/grace period/i);
});

test("does not submit a charge if another attempt already settled the billing period",async()=>{
 const {worker,calls}=setup({chargeAllowed:false});
 const result=await worker.runOnce();
 assert.equal(result.pending,1);
 assert.equal(calls.some(x=>x[0]==="charge"),false);
});

test("legacy saved-card attempts without a pinned provider account are never charged or verified",async()=>{
 const unlinked={...attempt,providerAccountId:null};
 const calls=[];
 const repo={async listDueCandidates(){return [candidate];},async reserveAttempt(){return {status:"reserved"};},async claimAttempts(){return [unlinked];},async releasePending(input){calls.push(["pending",input]);},async markChargeInitiated(){calls.push(["initiated"]);return true;},async getAuthorization(){calls.push(["authorization"]);return {ciphertext:"x",iv:"y",tag:"z",keyVersion:1};},async markSucceeded(){},async markFailed(){}};
 const service={async get(){return {status:"active"};},async markPastDue(){calls.push(["pastDue"]);},async applyVerifiedPayment(){calls.push(["apply"]);}};
 const adapter={async charge(){calls.push(["charge"]);},async verify(){calls.push(["verify"]);}};
 const worker=createAiSubscriptionRenewalWorker({renewalRepository:repo,recurringAdapter:adapter,authorizationVault:{open(){return {authorizationCode:"AUTH",email:"x@example.com"};}},quoteResolver:{async resolve(){return {planId:"pro",interval:"month",amountMinor:1200,currency:"KES"};}},subscriptionService:service,env:{BARKALMO_AI_RECURRING_CHARGES_ENABLED:"true"},clock:()=>now,graceDays:7});
 const result=await worker.runOnce();
 assert.equal(result.pending,1);assert.equal(calls.some(x=>["charge","verify","authorization","initiated","pastDue","apply"].includes(x[0])),false);assert.ok(calls.some(x=>x[0]==="pending"));
});
