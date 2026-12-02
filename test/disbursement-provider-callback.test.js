import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {createDisbursementProviderCallback} from "../src/finance/disbursement-provider-callback.js";
const now=new Date("2026-12-02T10:00:00.000Z");
const event={eventId:"evt-1",reference:"payout-1",status:"paid",amountMinor:12500,currency:"KES",paidAt:now.toISOString()};
function setup(){const calls=[];const repository={recordVerifiedPayment:async x=>{calls.push(x);return {status:"verified_paid",id:"d1"};}};const handler=createDisbursementProviderCallback({repository,provider:"mpesa",secret:"test-secret",clock:()=>now});const rawBody=new TextEncoder().encode(JSON.stringify(event));const signature=createHmac("sha256","test-secret").update(rawBody).digest("hex");return {handler,calls,rawBody,headers:{"x-provider-signature":"sha256="+signature}};}
test("valid signed event is normalized and handed to atomic repository verifier",async()=>{const x=setup();const r=await x.handler.handle({rawBody:x.rawBody,headers:x.headers});assert.equal(r.status,"verified_paid");assert.equal(x.calls[0].provider,"mpesa");assert.equal(x.calls[0].providerEventId,"evt-1");});
test("invalid signature fails closed",async()=>{const x=setup();await assert.rejects(()=>x.handler.handle({rawBody:x.rawBody,headers:{"x-provider-signature":"0".repeat(64)}}),{code:"INVALID_PROVIDER_SIGNATURE"});assert.equal(x.calls.length,0);});
test("missing provider verifier secret cannot be constructed",()=>{assert.throws(()=>createDisbursementProviderCallback({repository:{recordVerifiedPayment(){}},provider:"mpesa"}),TypeError);});
test("stale callback fails closed",async()=>{const x=setup();const stale={...event,paidAt:"2020-01-01T00:00:00Z"};const body=new TextEncoder().encode(JSON.stringify(stale));const sig=createHmac("sha256","test-secret").update(body).digest("hex");await assert.rejects(()=>x.handler.handle({rawBody:body,headers:{"x-provider-signature":sig}}),{code:"STALE_PROVIDER_EVENT"});});
test("provider callback body rejects incomplete normalized event",async()=>{const x=setup();const body=new TextEncoder().encode(JSON.stringify({eventId:"e",status:"paid"}));const sig=createHmac("sha256","test-secret").update(body).digest("hex");await assert.rejects(()=>x.handler.handle({rawBody:body,headers:{"x-provider-signature":sig}}),{code:"INVALID_PROVIDER_EVENT"});});
