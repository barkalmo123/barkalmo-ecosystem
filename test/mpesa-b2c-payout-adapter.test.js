import test from "node:test";
import assert from "node:assert/strict";
import {createCompanyPayoutAdapter} from "../src/finance/mpesa-b2c-payout-adapter.js";
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json"}});
const baseEnv={BARKALMO_MPESA_MODE:"sandbox",BARKALMO_MPESA_CONSUMER_KEY:"key",BARKALMO_MPESA_CONSUMER_SECRET:"secret",BARKALMO_MPESA_INITIATOR_NAME:"initiator",BARKALMO_MPESA_SECURITY_CREDENTIAL:"encrypted-credential",BARKALMO_MPESA_B2C_SHORTCODE:"600123",BARKALMO_MPESA_B2C_RESULT_URL:"https://barkalmo.co.ke/v1/finance/payout-provider-callback/mpesa",BARKALMO_MPESA_B2C_TIMEOUT_URL:"https://barkalmo.co.ke/v1/finance/payout-provider-callback/mpesa"};
const resolver={resolve:async()=>({phoneNumber:"0712345678",countryCode:"KE",currency:"KES"})};
const successVerifier={verifySettlement:async()=>({verified:true,status:"paid",reference:"BK0123456789abcdef",transactionId:"QWE123",amountMinor:125000,currency:"KES",paidAt:"2026-12-02T10:00:00.000Z",evidenceReference:"safaricom-status-query:QWE123"})};
function callback(resultCode=0){return new TextEncoder().encode(JSON.stringify({Result:{ResultCode:resultCode,OriginatorConversationID:"BK0123456789abcdef",ConversationID:"AG_123",TransactionID:"QWE123"}}));}
test("M-Pesa B2C remains not ready without independently configured settlement verification",async()=>{
 const adapter=await createCompanyPayoutAdapter({env:baseEnv,beneficiaryResolver:resolver});
 const health=await adapter.healthCheck();assert.equal(health.configured,false);assert.equal(health.transfersEnabled,false);
 await assert.rejects(()=>adapter.initiate({idempotencyKey:"payout-1",beneficiaryToken:"vault",amountMinor:125000,currency:"KES"}),{code:"MPESA_NOT_CONFIGURED"});
});
test("M-Pesa B2C sends whole-KES salary request and returns pending only",async()=>{
 const calls=[];
 const fetchImpl=async(url,options)=>{calls.push({url,options});if(String(url).includes("/oauth/"))return json({access_token:"token",expires_in:"3599"});const payload=JSON.parse(options.body);return json({ResponseCode:"0",ConversationID:"AG_123",OriginatorConversationID:payload.OriginatorConversationID});};
 const adapter=await createCompanyPayoutAdapter({env:baseEnv,fetchImpl,beneficiaryResolver:resolver,settlementVerifier:successVerifier});
 const health=await adapter.healthCheck();assert.equal(health.configured,true);assert.equal(health.transfersEnabled,false);
 const result=await adapter.initiate({idempotencyKey:"payout-1",beneficiaryToken:"vault",amountMinor:125000,currency:"KES"});
 assert.equal(result.status,"pending");assert.match(result.reference,/^BK[0-9a-f]{16}$/);assert.equal(calls.length,2);
 const body=JSON.parse(calls[1].options.body);assert.equal(body.Amount,"1250");assert.equal(body.PartyB,"254712345678");assert.equal(body.CommandID,"SalaryPayment");assert.equal(body.SecurityCredential,"encrypted-credential");
});
test("M-Pesa callback only becomes paid after independent verifier reconciliation",async()=>{
 let called=0;const verifier={verifySettlement:async input=>(called++,assert.equal(input.transactionId,"QWE123"),successVerifier.verifySettlement(input))};
 const adapter=await createCompanyPayoutAdapter({env:baseEnv,beneficiaryResolver:resolver,settlementVerifier:verifier});
 const result=await adapter.verifyCallback({rawBody:callback(),headers:{}});
 assert.equal(called,1);assert.equal(result.status,"paid");assert.equal(result.evidenceReference,"safaricom-status-query:QWE123");
});
test("M-Pesa rejects failure callbacks and mismatched independent settlement evidence",async()=>{
 const adapter=await createCompanyPayoutAdapter({env:baseEnv,beneficiaryResolver:resolver,settlementVerifier:successVerifier});
 await assert.rejects(()=>adapter.verifyCallback({rawBody:callback(2001),headers:{}}),{code:"MPESA_PAYMENT_FAILED"});
 const mismatch={verifySettlement:async()=>({...await successVerifier.verifySettlement(),reference:"OTHER"})};
 const unsafe=await createCompanyPayoutAdapter({env:baseEnv,beneficiaryResolver:resolver,settlementVerifier:mismatch});
 await assert.rejects(()=>unsafe.verifyCallback({rawBody:callback(),headers:{}}),{code:"PROVIDER_SETTLEMENT_NOT_VERIFIED"});
});
test("M-Pesa rejects fractional KES and amounts outside B2C limits",async()=>{
 const fetchImpl=async()=>json({access_token:"token",expires_in:"3599"});
 const adapter=await createCompanyPayoutAdapter({env:baseEnv,fetchImpl,beneficiaryResolver:resolver,settlementVerifier:successVerifier});
 await assert.rejects(()=>adapter.initiate({idempotencyKey:"payout-1",beneficiaryToken:"vault",amountMinor:10050,currency:"KES"}),{code:"MPESA_AMOUNT_UNSUPPORTED"});
 await assert.rejects(()=>adapter.initiate({idempotencyKey:"payout-1",beneficiaryToken:"vault",amountMinor:999,currency:"KES"}),{code:"MPESA_AMOUNT_UNSUPPORTED"});
});

test("M-Pesa callback verifier can be ready in central service without HR beneficiary resolver",async()=>{
 const adapter=await createCompanyPayoutAdapter({env:baseEnv,settlementVerifier:successVerifier});
 assert.equal((await adapter.healthCheck()).configured,false);
 assert.equal((await adapter.verificationHealthCheck()).configured,true);
 const result=await adapter.verifyCallback({rawBody:callback(),headers:{}});
 assert.equal(result.status,"paid");
});

test("M-Pesa verification readiness requires the transaction-status credentials",async()=>{
 const env={...baseEnv};delete env.BARKALMO_MPESA_SECURITY_CREDENTIAL;
 const adapter=await createCompanyPayoutAdapter({env,settlementVerifier:successVerifier});
 assert.equal((await adapter.verificationHealthCheck()).configured,false);
 await assert.rejects(()=>adapter.verifyCallback({rawBody:callback(),headers:{}}),{code:"PROVIDER_SETTLEMENT_NOT_VERIFIED"});
});
