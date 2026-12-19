import test from "node:test";
import assert from "node:assert/strict";
import {createOfflineCompanyLeasePolicyService} from "../src/offline-company/lease-policy-service.js";

test("only a Superadmin lease-policy manager can read or update policy",async()=>{
 let current={maxLifetimeSeconds:86400,policyVersion:"policy-1",version:1};
 const writes=[];
 const repository={async getCurrent(){return current;},async update(input){writes.push(input);current={maxLifetimeSeconds:input.maxLifetimeSeconds,policyVersion:"policy-2",version:2};return current;}};
 const service=createOfflineCompanyLeasePolicyService({repository,authorize:async({permission})=>permission==="offline-company:lease-policy:manage",clock:()=>new Date("2026-12-20T12:00:00.000Z")});
 assert.equal((await service.get({actor:{accountId:"admin-1"}})).maxLifetimeSeconds,86400);
 const updated=await service.update({actor:{accountId:"admin-1"},maxLifetimeSeconds:3600,expectedVersion:1});
 assert.equal(updated.maxLifetimeSeconds,3600);
 assert.equal(writes[0].actorAccountId,"admin-1");
 assert.equal(writes[0].updatedAt,"2026-12-20T12:00:00.000Z");
});

test("rejects unauthorized policy changes and unsafe lease durations",async()=>{
 const repository={async getCurrent(){return null;},async update(){throw new Error("must not write");}};
 const denied=createOfflineCompanyLeasePolicyService({repository,authorize:async()=>false});
 await assert.rejects(()=>denied.get({actor:{accountId:"user-1"}}),{code:"FORBIDDEN"});
 const allowed=createOfflineCompanyLeasePolicyService({repository,authorize:async()=>true});
 await assert.rejects(()=>allowed.update({actor:{accountId:"admin-1"},maxLifetimeSeconds:299,expectedVersion:1}),{code:"INVALID_LEASE_POLICY"});
 await assert.rejects(()=>allowed.update({actor:{accountId:"admin-1"},maxLifetimeSeconds:86400,expectedVersion:0}),{code:"INVALID_POLICY_VERSION"});
});
