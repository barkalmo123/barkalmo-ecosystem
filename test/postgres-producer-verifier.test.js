import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {createPostgresProducerVerifier} from "../src/audit/postgres-producer-verifier.js";
const secret="test-only-secret-that-is-longer-than-thirty-two-characters";
const rawBody=new TextEncoder().encode('{"idempotencyKey":"evt-00000001"}');
const now=Date.parse("2026-11-25T12:00:00.000Z");
const timestamp=String(Math.floor(now/1000));
const signature="v1="+createHmac("sha256",secret).update(timestamp).update(".").update(rawBody).digest("hex");
function fixture(row={product_id:"hr",active:true,key_version:2,revoked_at:null}){const calls=[];const pool={query:async(sql,values)=>(calls.push({sql,values}),{rows:row?[row]:[]})};return {calls,verify:createPostgresProducerVerifier({pool,resolveSecret:async()=>secret,clock:()=>now})};}
test("verifies registered active producer with exact raw-body HMAC",async()=>{const {verify}=fixture();const result=await verify({producerId:"hr-service",timestamp,signature,rawBody});assert.deepEqual(result,{verified:true,producerId:"hr-service",productId:"hr",keyVersion:2});});
test("rejects stale producer timestamps",async()=>{const {verify}=fixture();await assert.rejects(verify({producerId:"hr-service",timestamp:String(Number(timestamp)-600),signature,rawBody}),{code:"PRODUCER_UNVERIFIED"});});
test("rejects invalid HMAC",async()=>{const {verify}=fixture();await assert.rejects(verify({producerId:"hr-service",timestamp,signature:"v1="+"0".repeat(64),rawBody}),{code:"PRODUCER_UNVERIFIED"});});
test("rejects revoked or inactive producers",async()=>{const {verify}=fixture({product_id:"hr",active:false,key_version:2,revoked_at:null});await assert.rejects(verify({producerId:"hr-service",timestamp,signature,rawBody}),{code:"PRODUCER_UNVERIFIED"});});
test("loads producer metadata from the private registry",async()=>{const {verify,calls}=fixture();await verify({producerId:"hr-service",timestamp,signature,rawBody});assert.equal(calls[0].values[0],"hr-service");assert.match(calls[0].sql,/audit_private\.producer_registry/);});
