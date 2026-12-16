import test from "node:test";
import assert from "node:assert/strict";
import { createPostgresSubscriptionLifecycleWorker } from "../src/billing/postgres-subscription-lifecycle-worker.js";

test("lifecycle worker enforces due cancellations, expiries and grace suspensions in one bounded batch",async()=>{
 const calls=[];
 const pool={query:async(sql,values)=>{calls.push({sql,values});return {rows:[
  {subscription_id:"a",status:"cancelled"},
  {subscription_id:"b",status:"expired"},
  {subscription_id:"c",status:"suspended"}
 ]};}};
 const now=new Date("2026-12-16T12:00:00.000Z");
 const worker=createPostgresSubscriptionLifecycleWorker({pool,clock:()=>now,batchSize:25});
 const result=await worker.runOnce();
 assert.deepEqual(result,{processed:3,cancelled:1,expired:1,suspended:1});
 assert.equal(calls.length,1);
 assert.equal(calls[0].values[0],now.toISOString());
 assert.equal(calls[0].values[1],25);
 assert.match(calls[0].sql,/for update skip locked/i);
 assert.match(calls[0].sql,/cancel_at_period_end/i);
 assert.match(calls[0].sql,/grace_ends_at/i);
});

test("lifecycle worker validates dependencies and bounds",()=>{
 assert.throws(()=>createPostgresSubscriptionLifecycleWorker(),/pool/i);
 assert.throws(()=>createPostgresSubscriptionLifecycleWorker({pool:{query(){}},batchSize:0}),/batchSize/i);
});
