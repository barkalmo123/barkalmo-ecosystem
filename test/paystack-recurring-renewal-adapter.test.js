import test from "node:test";
import assert from "node:assert/strict";
import { createPaystackRecurringRenewalAdapter } from "../src/billing/paystack-recurring-renewal-adapter.js";

const input={reference:"bai-renewal-12345678",authorizationCode:"AUTH_SECRET",email:"original@example.com",amountMinor:1200,currency:"KES",accountId:"acct-1",subscriptionId:"sub-1",attemptId:"attempt-1",periodEnd:"2026-12-17T11:00:00.000Z",providerAccountId:"central-account-1"};
function adapter({status="success",paused=false,wrongMetadata=false}={}){
 const calls=[];
 const instance=createPaystackRecurringRenewalAdapter({
  env:{BARKALMO_AI_SUBSCRIPTION_CALLBACK_URL:"https://barkalmo.co.ke/ai/billing/callback"},
  resolveCentralPaystackAccount:async({currency,accountId})=>({accountId:accountId||"central-account-1",currency,credentials:{secretKey:"sk_test_central-account-1"}}),
  fetchImpl:async(url,options)=>{
   calls.push({url,options});
   if(options.method==="GET"){
    const data={reference:input.reference,status,amount:1200,currency:"KES",paid_at:"2026-12-17T12:00:00.000Z",id:987,
     metadata:{purpose:"barkalmo_subscription_renewal",account_id:"acct-1",subscription_id:"sub-1",renewal_attempt_id:wrongMetadata?"attempt-other":"attempt-1",period_end:input.periodEnd}};
    return new Response(JSON.stringify({status:true,data}),{status:200});
   }
   const body=JSON.parse(options.body);
   return new Response(JSON.stringify({status:true,data:{reference:body.reference,status:"ongoing",paused,authorization_url:paused?"https://checkout.paystack.com/resume/test":null}}),{status:200});
  }
 });
 return {instance,calls};
}
test("charges only using the supplied durable server reference and trusted metadata",async()=>{
 const {instance,calls}=adapter();
 const result=await instance.charge(input);
 assert.equal(result.reference,input.reference);
 const body=JSON.parse(calls[0].options.body);
 assert.equal(body.authorization_code,"AUTH_SECRET");
 assert.equal(body.email,"original@example.com");
 assert.equal(body.amount,1200);
 assert.equal(body.reference,input.reference);
 assert.equal(body.metadata.purpose,"barkalmo_subscription_renewal");
 assert.equal(body.metadata.renewal_attempt_id,"attempt-1");
 assert.equal(calls[0].options.headers.authorization,"Bearer sk_test_central-account-1");
});
test("surfaces a hosted 2FA challenge without treating it as paid",async()=>{
 const {instance}=adapter({paused:true});
 const result=await instance.charge(input);
 assert.equal(result.paused,true);
 assert.equal(result.authorizationUrl,"https://checkout.paystack.com/resume/test");
});
test("verifies renewal amount, currency, reference and full metadata",async()=>{
 const {instance}=adapter();
 const result=await instance.verify(input);
 assert.equal(result.verified,true);
 assert.equal(result.status,"success");
 assert.equal(result.providerTransactionId,"987");
});
test("rejects metadata mismatches even when Paystack reports success",async()=>{
 const {instance}=adapter({wrongMetadata:true});
 const result=await instance.verify(input);
 assert.equal(result.verified,false);
 assert.equal(result.status,"mismatch");
});
test("does not mark pending provider transactions as verified",async()=>{
 const {instance}=adapter({status:"pending"});
 const result=await instance.verify(input);
 assert.equal(result.verified,false);
 assert.equal(result.status,"pending");
});
