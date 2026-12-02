import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync} from "node:crypto";
import {createCompanyPayoutAdapter} from "../src/finance/equity-jenga-payout-adapter.js";
import {createCompanyPayoutProviderRegistry} from "../src/finance/company-payout-provider-registry.js";

function setup(fetchImpl){
 const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 return createCompanyPayoutAdapter({
  env:{BARKALMO_EQUITY_JENGA_MODE:"uat",BARKALMO_EQUITY_JENGA_API_KEY:"test-key",BARKALMO_EQUITY_JENGA_MERCHANT_CODE:"merchant",BARKALMO_EQUITY_JENGA_CONSUMER_SECRET:"secret",BARKALMO_EQUITY_JENGA_PRIVATE_KEY:privateKey.export({type:"pkcs8",format:"pem"}),BARKALMO_EQUITY_SOURCE_ACCOUNT:"00123456789",BARKALMO_EQUITY_SOURCE_ACCOUNT_NAME:"Barkalmo Limited"},
  fetchImpl,
  beneficiaryResolver:{resolve:async({token})=>token==="vault-ref"?{accountNumber:"123456789",accountName:"Test Employee",countryCode:"KE",currency:"KES",transferRail:"pesalink",bankCode:"68"}:null}
 });
}
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json"}});

test("Equity Jenga adapter signs and submits a PesaLink payout without treating acceptance as settlement",async()=>{
 const calls=[];
 const adapter=await setup(async(url,options)=>{calls.push({url,options});if(url.endsWith("/authenticate/merchant"))return json({accessToken:"uat-token",expiresIn:900});const reference=JSON.parse(options.body).transfer.reference;return json({status:true,code:0,reference,data:{status:"PENDING"}});});
 const health=await adapter.healthCheck();assert.equal(health.configured,true);assert.equal(health.transfersEnabled,false);
 const result=await adapter.initiate({idempotencyKey:"test-idempotency-key",beneficiaryToken:"vault-ref",amountMinor:125050,currency:"KES"});
 assert.equal(result.status,"pending");assert.equal(calls.length,2);
 const transfer=JSON.parse(calls[1].options.body);
 assert.equal(transfer.transfer.amount,"1250.50");assert.equal(transfer.destination.bankCode,"68");assert.equal(result.reference,transfer.transfer.reference);
 assert.ok(calls[1].options.headers.signature.length>100);
});

test("Equity Jenga adapter only verifies paid state after querying transaction details",async()=>{
 let calls=0;
 const adapter=await setup(async(url)=>{calls++;if(url.endsWith("/authenticate/merchant"))return json({accessToken:"uat-token",expiresIn:900});return json({status:true,code:0,data:{state:"Success",amount:1250.5,transactionReference:"12345678901234567",dateCreated:"2026-12-02 10:00:00"}});});
 const event={reference:"12345678901234567"};
 const verified=await adapter.verifyCallback({rawBody:new TextEncoder().encode(JSON.stringify(event)),headers:{}});
 assert.equal(verified.verified,true);assert.equal(verified.amountMinor,125050);assert.equal(verified.currency,"KES");assert.equal(calls,2);
});

test("Equity Jenga adapter rejects pending transaction status as settlement evidence",async()=>{
 const adapter=await setup(async(url)=>url.endsWith("/authenticate/merchant")?json({accessToken:"uat-token",expiresIn:900}):json({status:true,code:0,data:{state:"Pending",amount:1250.5,transactionReference:"12345678901234567",dateCreated:"2026-12-02 10:00:00"}}));
 await assert.rejects(()=>adapter.verifyCallback({rawBody:new TextEncoder().encode(JSON.stringify({reference:"12345678901234567"})),headers:{}}),{code:"PROVIDER_SETTLEMENT_NOT_VERIFIED"});
});

test("Equity Jenga is registered as the built-in bank rail without enabling transfers",async()=>{
 const registry=await createCompanyPayoutProviderRegistry({env:{}});
 const readiness=await registry.readiness();
 assert.equal(readiness.bank.provider,"bank_transfer");
 assert.equal(readiness.bank.label,"Equity Bank (Jenga)");
 assert.equal(readiness.bank.status,"provider_not_ready");
 assert.equal(readiness.bank.liveTransfersEnabled,false);
 assert.equal(readiness.mpesa.status,"provider_not_ready");
 assert.equal(await registry.get("bank"),null);
});

test("Equity Jenga cannot become live without valid credentials and trusted beneficiary resolution",async()=>{
 const registry=await createCompanyPayoutProviderRegistry({env:{
  BARKALMO_COMPANY_PAYOUTS_LIVE_ENABLED:"true",
  BARKALMO_EQUITY_JENGA_MODE:"live",
  BARKALMO_EQUITY_JENGA_LIVE_ACK:"I_UNDERSTAND_REAL_MONEY",
  BARKALMO_EQUITY_JENGA_API_KEY:"placeholder",
  BARKALMO_EQUITY_JENGA_MERCHANT_CODE:"placeholder",
  BARKALMO_EQUITY_JENGA_CONSUMER_SECRET:"placeholder",
  BARKALMO_EQUITY_JENGA_PRIVATE_KEY:"invalid",
  BARKALMO_EQUITY_SOURCE_ACCOUNT:"placeholder",
  BARKALMO_EQUITY_SOURCE_ACCOUNT_NAME:"placeholder"
 }});
 const readiness=await registry.readiness();
 assert.equal(readiness.bank.liveTransfersEnabled,false);
 assert.equal(await registry.get("bank"),null);
});

test("Equity settlement verifier is available without an HR beneficiary resolver",async()=>{
 const {privateKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 const adapter=await createCompanyPayoutAdapter({env:{BARKALMO_EQUITY_JENGA_MODE:"uat",BARKALMO_EQUITY_JENGA_API_KEY:"test-key",BARKALMO_EQUITY_JENGA_MERCHANT_CODE:"merchant",BARKALMO_EQUITY_JENGA_CONSUMER_SECRET:"secret",BARKALMO_EQUITY_JENGA_PRIVATE_KEY:privateKey.export({type:"pkcs8",format:"pem"})},fetchImpl:async(url)=>url.endsWith("/authenticate/merchant")?json({accessToken:"uat-token",expiresIn:900}):json({status:true,code:0,data:{state:"Success",amount:50,transactionReference:"12345678901234567",dateCreated:"2026-12-02 10:00:00"}})});
 assert.equal((await adapter.healthCheck()).configured,false);
 assert.equal((await adapter.verificationHealthCheck()).configured,true);
 const result=await adapter.verifyCallback({rawBody:new TextEncoder().encode(JSON.stringify({reference:"12345678901234567"})),headers:{}});
 assert.equal(result.verified,true);
});
