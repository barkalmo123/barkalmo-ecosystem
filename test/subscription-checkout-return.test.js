import test from "node:test";
import assert from "node:assert/strict";
import { createSubscriptionCheckoutReturnVerifier } from "../src/billing/subscription-checkout-return.js";

const checkout={reference:"bai-return-ref123",accountId:"acct-1",subscriptionId:"sub-1",planId:"pro",interval:"month",amountMinor:1200,currency:"KES"};
const verified={verified:true,reference:checkout.reference,accountId:checkout.accountId,subscriptionId:checkout.subscriptionId,planId:checkout.planId,interval:checkout.interval,amountMinor:checkout.amountMinor,currency:checkout.currency,paidAt:"2026-12-17T10:00:00.000Z",providerTransactionId:"txn-1"};
function fixture({owner=checkout.accountId,verification=verified,activation=true,recordError=null,onVerifiedPayment=async()=>({status:"not_requested"})}={}) {
 const calls=[];
 const verifier=createSubscriptionCheckoutReturnVerifier({
  checkoutRepository:{
   async getByReference({reference}){calls.push(["lookup",reference]);return reference===checkout.reference?{...checkout,accountId:owner}:null;},
   async recordVerified(input){calls.push(["record",input]);if(recordError)throw recordError;}
  },
  checkoutAdapter:{async verifyCheckout(input){calls.push(["verify",input]);return verification;}},
  subscriptionService:{async applyVerifiedPayment(input){calls.push(["apply",input]);return activation?{id:checkout.subscriptionId,status:"active"}:null;}},
  onVerifiedPayment:async input=>{calls.push(["authorization",input]);return onVerifiedPayment(input);}
 });
 return {verifier,calls};
}

test("verifies a callback reference against the authenticated account and reserved checkout, then activates once",async()=>{
 const {verifier,calls}=fixture({onVerifiedPayment:async()=>({status:"enabled"})});
 const result=await verifier.verify({accountId:checkout.accountId,reference:checkout.reference});
 assert.equal(result.verified,true);
 assert.equal(result.subscription.id,checkout.subscriptionId);
 assert.equal(result.autoRenewal.status,"enabled");
 assert.deepEqual(calls.map(x=>x[0]),["lookup","verify","apply","record","authorization"]);
 assert.equal(calls[1][1].subscriptionId,checkout.subscriptionId);
});

test("rejects a callback reference owned by another account before provider verification",async()=>{
 const {verifier,calls}=fixture({owner:"acct-other"});
 await assert.rejects(verifier.verify({accountId:checkout.accountId,reference:checkout.reference}),e=>e.code==="SUBSCRIPTION_CHECKOUT_NOT_FOUND");
 assert.deepEqual(calls.map(x=>x[0]),["lookup"]);
});

test("returns pending status without activating a transaction that Paystack has not confirmed",async()=>{
 const {verifier,calls}=fixture({verification:{verified:false,status:"pending"}});
 const result=await verifier.verify({accountId:checkout.accountId,reference:checkout.reference});
 assert.deepEqual(result,{verified:false,status:"pending"});
 assert.equal(calls.some(x=>x[0]==="apply"),false);
});

test("rejects provider data that does not match the reserved amount or plan",async()=>{
 const {verifier,calls}=fixture({verification:{...verified,amountMinor:1201}});
 await assert.rejects(verifier.verify({accountId:checkout.accountId,reference:checkout.reference}),e=>e.code==="SUBSCRIPTION_CHECKOUT_MISMATCH");
 assert.equal(calls.some(x=>x[0]==="apply"),false);
});

test("keeps verified activation successful when optional card-vault persistence needs retry",async()=>{
 const {verifier}=fixture({onVerifiedPayment:async()=>{throw new Error("vault temporarily unavailable");}});
 const result=await verifier.verify({accountId:checkout.accountId,reference:checkout.reference});
 assert.equal(result.verified,true);
 assert.equal(result.autoRenewal.status,"pending_storage");
});

test("retains verified checkout for retry when subscription activation fails",async()=>{
 const {verifier,calls}=fixture({activation:false});
 await assert.rejects(verifier.verify({accountId:checkout.accountId,reference:checkout.reference}),e=>e.code==="SUBSCRIPTION_PAYMENT_APPLY_FAILED");
 assert.equal(calls.some(x=>x[0]==="record"),false);
});

test("validates account and provider reference before lookup",async()=>{
 const {verifier,calls}=fixture();
 await assert.rejects(verifier.verify({accountId:"acct-1",reference:"bad"}),e=>e.code==="INVALID_VERIFICATION_REQUEST");
 assert.equal(calls.length,0);
});
