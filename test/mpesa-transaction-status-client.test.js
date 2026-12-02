import test from "node:test";
import assert from "node:assert/strict";
import {createMpesaTransactionStatusClient} from "../src/finance/mpesa-transaction-status-client.js";
const env={BARKALMO_MPESA_MODE:"sandbox",BARKALMO_MPESA_CONSUMER_KEY:"key",BARKALMO_MPESA_CONSUMER_SECRET:"secret",BARKALMO_MPESA_INITIATOR_NAME:"initiator",BARKALMO_MPESA_SECURITY_CREDENTIAL:"encrypted",BARKALMO_MPESA_B2C_SHORTCODE:"600123",BARKALMO_MPESA_STATUS_RESULT_URL:"https://barkalmo.co.ke/v1/finance/mpesa-status-result/secret",BARKALMO_MPESA_STATUS_TIMEOUT_URL:"https://barkalmo.co.ke/v1/finance/mpesa-status-timeout/secret"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json"}});
test("transaction status client submits an authenticated asynchronous query",async()=>{
 const calls=[];const client=createMpesaTransactionStatusClient({env,clock:()=>Date.parse("2026-12-02T12:00:00Z"),fetchImpl:async(url,options)=>{calls.push({url,options});if(String(url).includes("/oauth/"))return json({access_token:"token",expires_in:"3599"});return json({ResponseCode:"0",OriginatorConversationID:"query-origin-1",ConversationID:"query-conv-1"});}});
 assert.equal(client.configured,true);
 const result=await client.query({transactionId:"QWE1234567",correlationReference:"BK-disbursement-123"});
 assert.equal(result.status,"pending");assert.equal(result.queryConversationId,"query-conv-1");assert.equal(calls.length,2);
 const payload=JSON.parse(calls[1].options.body);assert.equal(payload.CommandID,"TransactionStatusQuery");assert.equal(payload.TransactionID,"QWE1234567");assert.equal(payload.PartyA,"600123");assert.equal(payload.IdentifierType,"4");assert.equal(payload.Occasion,"BK-disbursement-123");
 assert.ok(calls[1].url.endsWith("/mpesa/transactionstatus/v1/query"));
 const perAttempt=await client.query({transactionId:"QWE1234567",correlationReference:"BK-disbursement-123",resultUrl:"https://barkalmo.co.ke/v1/finance/mpesa-status-result/one-time",timeoutUrl:"https://barkalmo.co.ke/v1/finance/mpesa-status-timeout/one-time"});
 assert.equal(perAttempt.status,"pending");
 const secondPayload=JSON.parse(calls[3].options.body);assert.equal(secondPayload.ResultURL,"https://barkalmo.co.ke/v1/finance/mpesa-status-result/one-time");assert.equal(secondPayload.QueueTimeOutURL,"https://barkalmo.co.ke/v1/finance/mpesa-status-timeout/one-time");
});
test("transaction status client fails closed without status callback endpoints",async()=>{
 const client=createMpesaTransactionStatusClient({env:{...env,BARKALMO_MPESA_STATUS_RESULT_URL:""}});
 assert.equal(client.configured,false);
 await assert.rejects(()=>client.query({transactionId:"QWE1234567",correlationReference:"ref"}),{code:"MPESA_STATUS_QUERY_NOT_CONFIGURED"});
});
test("transaction status client rejects malformed receipts and non-accepted query acknowledgements",async()=>{
 const client=createMpesaTransactionStatusClient({env,fetchImpl:async(url)=>String(url).includes("/oauth/")?json({access_token:"token",expires_in:3599}):json({ResponseCode:"1",ResponseDescription:"Rejected"})});
 await assert.rejects(()=>client.query({transactionId:"bad!",correlationReference:"ref"}),{code:"MPESA_STATUS_QUERY_INVALID"});
 await assert.rejects(()=>client.query({transactionId:"QWE1234567",correlationReference:"ref"}),{code:"MPESA_STATUS_QUERY_REJECTED"});
});
