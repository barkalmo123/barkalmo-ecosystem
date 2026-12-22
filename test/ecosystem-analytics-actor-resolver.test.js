import test from "node:test";
import assert from "node:assert/strict";
import {createTrustedAnalyticsActorResolver} from "../src/analytics/analytics-actor-resolver.js";
const deps=overrides=>({
 resolveAccess:async()=>({capabilities:["analytics:ecosystem:read","analytics:analysis:upload"],roles:[{key:"data-analyst"}]}),
 resolveDepartmentScope:async()=>({allDepartments:false,departmentIds:["analytics"]}),
 resolveModuleScope:async()=>({moduleIds:["business-commerce","academy"]}),
 ...overrides
});
test("builds actor from trusted capabilities and independently resolved scopes",async()=>{const resolve=createTrustedAnalyticsActorResolver(deps());const actor=await resolve({accountId:"staff-001"});assert.equal(actor.isSuperAdmin,false);assert.deepEqual(actor.capabilities,["analytics:ecosystem:read","analytics:analysis:upload"]);assert.deepEqual(actor.scope.moduleIds,["business-commerce","academy"]);assert.deepEqual(actor.scope.departmentIds,["analytics"]);});
test("department membership without explicit analytics grants does not grant analytics",async()=>{const resolve=createTrustedAnalyticsActorResolver(deps({resolveAccess:async()=>({capabilities:["hr:employees:read"],roles:[{key:"data-analyst"}]})}));const actor=await resolve({accountId:"staff-001"});assert.deepEqual(actor.capabilities,[]);});
test("recognizes superadmin only from trusted role and dashboard capability",async()=>{const resolve=createTrustedAnalyticsActorResolver(deps({resolveAccess:async()=>({capabilities:["admin:dashboard:read"],roles:[{key:"super-admin"}]})}));assert.equal((await resolve({accountId:"admin-001"})).isSuperAdmin,true);});
test("fails closed if module scope cannot be resolved",async()=>{const resolve=createTrustedAnalyticsActorResolver(deps({resolveModuleScope:async()=>null}));await assert.rejects(()=>resolve({accountId:"staff-001"}),{code:"ACCESS_CONTEXT_UNAVAILABLE"});});
test("requires verified account identity",async()=>{const resolve=createTrustedAnalyticsActorResolver(deps());await assert.rejects(()=>resolve({}),{code:"AUTH_REQUIRED"});});

test("represents trusted global department scope explicitly",async()=>{const resolve=createTrustedAnalyticsActorResolver(deps({resolveDepartmentScope:async()=>({allDepartments:true,departmentIds:[]})}));const actor=await resolve({accountId:"staff-global"});assert.deepEqual(actor.scope.departmentIds,["*"]);});
