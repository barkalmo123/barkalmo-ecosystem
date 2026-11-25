import test from "node:test";
import assert from "node:assert/strict";
import { createPostgresCheckoutRepository } from "../src/commerce/postgres-checkout-repository.js";

function fakePool({ failOn } = {}) {
  const calls=[];
  let released=false;
  const client={
    async query(sql,params=[]) {
      calls.push({sql:String(sql).trim(),params});
      if(failOn && String(sql).trim().toLowerCase()===failOn) throw new Error("simulated database failure");
      return {rows:[]};
    },
    release(){released=true;}
  };
  return {pool:{connect:async()=>client},calls,isReleased:()=>released};
}
const policy={
  quoteShipping:async()=>({amountMinor:0,currency:"KES"}),
  calculateTax:async()=>({amountMinor:0,currency:"KES"})
};

test("wraps repository work in one PostgreSQL transaction and releases the client",async()=>{
  const db=fakePool();
  const repo=createPostgresCheckoutRepository({pool:db.pool,...policy});
  const result=await repo.transaction(async tx=>tx.quoteShipping({currency:"KES"}));
  assert.equal(result.currency,"KES");
  assert.equal(db.calls[0].sql.toLowerCase(),"begin");
  assert.equal(db.calls.at(-1).sql.toLowerCase(),"commit");
  assert.equal(db.isReleased(),true);
});

test("rolls back and releases the client when repository work fails",async()=>{
  const db=fakePool();
  const repo=createPostgresCheckoutRepository({pool:db.pool,...policy});
  await assert.rejects(repo.transaction(async()=>{throw new Error("expected failure");}),/expected failure/);
  assert.equal(db.calls.at(-1).sql.toLowerCase(),"rollback");
  assert.equal(db.isReleased(),true);
});

test("stores only a token hash and returns the one-time tracking token",async()=>{
  const db=fakePool();
  const repo=createPostgresCheckoutRepository({
    pool:db.pool,...policy,idFactory:()=>"grant-identifier",
    now:()=>new Date("2026-01-01T00:00:00Z")
  });
  const result=await repo.transaction(tx=>tx.createTrackingGrant({
    tenantId:"tenant-001",orderId:"order-001",customerId:"customer-001"
  }));
  assert.equal(typeof result.token,"string");
  assert.ok(result.token.length>=40);
  const insert=db.calls.find(x=>x.sql.includes("insert into commerce.order_tracking_grants"));
  assert.ok(insert);
  assert.match(insert.params[4],/^[a-f0-9]{64}$/);
  assert.notEqual(insert.params[4],result.token);
  assert.equal(result.expiresAt,"2026-01-08T00:00:00.000Z");
});
