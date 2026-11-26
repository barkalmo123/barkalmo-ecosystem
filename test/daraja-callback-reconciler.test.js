import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {reconcileDarajaCallback} from "../src/commerce/daraja-callback-reconciler.js";

const token="a".repeat(64),tokenHash=createHash("sha256").update(token).digest("hex");
const request={search:"?token="+token};
const payload={Body:{stkCallback:{CheckoutRequestID:"ws_CO_123",MerchantRequestID:"merchant_req_123",ResultCode:0,ResultDesc:"Success",CallbackMetadata:{Item:[{Name:"Amount",Value:2500},{Name:"MpesaReceiptNumber",Value:"QAB12CDEF3"},{Name:"TransactionDate",Value:20261126220000}]}}}};

test("Daraja callback verifies its per-attempt URL token and settles matching order",async()=>{
 const calls=[];
 const client={query:async(sql)=>{calls.push(sql);if(sql.includes("select payment_attempt_id,tenant_id,order_id,amount_minor,currency,status"))return {rows:[{payment_attempt_id:"attempt-1",tenant_id:"tenant-1",order_id:"order-1",amount_minor:250000,currency:"KES",status:"pending"}]};if(sql.includes("select order_id,payment_status,total_minor,currency"))return {rows:[{order_id:"order-1",payment_status:"pending",total_minor:250000,currency:"KES"}]};return {rows:[]};},release(){}};
 const pool={query:async(sql,values)=>{calls.push(sql);if(sql.includes("select payment_attempt_id as id"))return {rows:[{id:"attempt-1",tenantId:"tenant-1",orderId:"order-1",amountMinor:250000,currency:"KES",merchantRequestId:"merchant_req_123",status:"pending"}]};return {rows:[]};},connect:async()=>client};
 let id=0;await reconcileDarajaCallback({pool,request,payload,idFactory:()=>("row-"+(++id))});
 assert.ok(calls.some(x=>x.includes("set payment_status='paid'")));
 assert.ok(calls.some(x=>x.includes("insert into commerce.ledger_entries")));
 assert.ok(calls.includes("commit"));
});

test("Daraja callback with a missing or invalid token is ignored without touching storage",async()=>{
 let queries=0;const pool={query:async()=>{queries++;return {rows:[]};},connect:async()=>{throw new Error("must not connect");}};
 await reconcileDarajaCallback({pool,request:{search:""},payload,idFactory:()=> "unused"});
 await reconcileDarajaCallback({pool,request:{search:"?token="+("b".repeat(64))},payload,idFactory:()=> "unused"});
 assert.equal(queries,0);
});
