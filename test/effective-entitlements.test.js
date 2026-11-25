import test from "node:test";
import assert from "node:assert/strict";
import { createEffectiveEntitlementService } from "../src/billing/effective-entitlements.js";

const free = {id:"free",products:{builder:{features:["site.preview"],quotas:{"site.preview":5}}}};
const pro = {id:"professional",products:{builder:{features:["site.preview","site.publish"],quotas:{"site.preview":null,"site.publish":20}}}};

function setup(subscription, {allowGraceAccess=false, now="2026-05-10T00:00:00Z"}={}) {
  const calls=[];
  const service=createEffectiveEntitlementService({
    subscriptionRepository:{async getCurrentForAccount(args){calls.push(args);return subscription;}},
    planResolver:{
      async resolve({planId}){return planId==="professional"?pro:null;},
      async resolveFree(){return free;}
    },
    usageResolver:{
      async getUsage(){return {builder:{"site.publish":3}};},
      async getUsageSummary(){return {builder:{"site.publish":3}};}
    },
    clock:()=>new Date(now),allowGraceAccess
  });
  return {service,calls};
}
const active={accountId:"a1",planId:"professional",interval:"month",status:"active",currentPeriodStart:"2026-05-01T00:00:00Z",currentPeriodEnd:"2026-06-01T00:00:00Z",version:4};

test("uses trusted active subscription plan for product entitlements",async()=>{
  const {service}=setup(active);
  const result=await service.authorizeFeature({accountId:"a1",productId:"builder",feature:"site.publish",requestedUnits:2});
  assert.equal(result.allowed,true);assert.equal(result.planId,"professional");assert.equal(result.source,"subscription");
});
test("falls back to Free when there is no subscription",async()=>{
  const {service}=setup(null);
  const result=await service.authorizeFeature({accountId:"a1",productId:"builder",feature:"site.publish"});
  assert.equal(result.allowed,false);assert.equal(result.reason,"FEATURE_NOT_INCLUDED");assert.equal(result.planId,"free");
});
test("does not grant a pending, suspended or expired subscription",async()=>{
  for(const status of ["pending","suspended","expired","cancelled"]){
    const {service}=setup({...active,status});
    const result=await service.authorizeFeature({accountId:"a1",productId:"builder",feature:"site.publish"});
    assert.equal(result.planId,"free",status);
  }
});
test("honours period-end cancellation until paid period expires",async()=>{
  const {service}=setup({...active,cancelAtPeriodEnd:true});
  const result=await service.authorizeFeature({accountId:"a1",productId:"builder",feature:"site.publish"});
  assert.equal(result.planId,"professional");
});
test("rejects expired billing periods and defaults to Free",async()=>{
  const {service}=setup({...active,currentPeriodEnd:"2026-05-09T00:00:00Z"});
  const result=await service.authorizeFeature({accountId:"a1",productId:"builder",feature:"site.publish"});
  assert.equal(result.planId,"free");
});
test("grace access is explicitly opt-in and bounded by grace deadline",async()=>{
  const pastDue={...active,status:"past_due",currentPeriodEnd:"2026-05-09T00:00:00Z",graceEndsAt:"2026-05-12T00:00:00Z"};
  const {service}=setup(pastDue,{allowGraceAccess:true});
  const result=await service.authorizeFeature({accountId:"a1",productId:"builder",feature:"site.publish"});
  assert.equal(result.planId,"professional");assert.equal(result.graceAccess,true);
  const denied=setup({...pastDue,graceEndsAt:"2026-05-09T00:00:00Z"},{allowGraceAccess:true});
  assert.equal((await denied.service.authorizeFeature({accountId:"a1",productId:"builder",feature:"site.publish"})).planId,"free");
});
test("fails closed when trusted plan resolution fails",async()=>{
  const {service}=setup({...active,planId:"missing"});
  await assert.rejects(()=>service.authorizeFeature({accountId:"a1",productId:"builder",feature:"site.publish"}),/Trusted paid plan/);
});
test("returns account plan entitlement summary",async()=>{
  const {service}=setup(null);
  const summary=await service.summary({accountId:"a1"});
  assert.equal(summary.planId,"free");assert.equal(summary.entitlements[0].feature,"site.preview");
});
