import test from "node:test";
import assert from "node:assert/strict";
import {validateProductAdapters,loadProductDispatchers,PRODUCT_DISPATCHER_ALLOWLIST} from "../src/platform/product-adapter-contract.js";
import {ecosystemDispatcherMap} from "../src/gateway/ecosystem-routes.js";
const pool={query:async()=>({rows:[]})};

test("product adapter contract permits only approved dispatcher names",()=>{
 const fn=async()=>new Response();
 assert.deepEqual(Object.keys(validateProductAdapters({dispatchers:{adminAccountAdministration:fn,hrEmployeeOperations:fn,hrWorkforcePlanning:fn,careers:fn}})).sort(),["adminAccountAdministration","careers","hrEmployeeOperations","hrWorkforcePlanning"]);
 assert.throws(()=>validateProductAdapters({dispatchers:{unknownProduct:fn}}),/Unapproved product dispatchers/);
 assert.throws(()=>validateProductAdapters({dispatchers:{companyFinance:{}}}),/must be a function/);
 assert.throws(()=>validateProductAdapters({}),/dispatchers object/);
});

test("every product route dispatcher is covered by the explicit adapter allowlist",()=>{
 const builtIn=new Set(["adminDashboard","adminWorkspace","adminRolePermissions","identityAdministration","connectCentralPayments","auditSecurity","aiAdmin","aiConversations","academyBilling","codeStudioRuntime","servicePricing","paymentProviderSettings","rideBooking","rideDriver","customerCare","integrationReadiness","publicCompanyTeam","companySocialLinks","companyPartners"]);
 const routeDispatchers=new Set(Object.values(ecosystemDispatcherMap));
 for(const dispatcher of routeDispatchers)if(!builtIn.has(dispatcher))assert.ok(PRODUCT_DISPATCHER_ALLOWLIST.includes(dispatcher),`Missing allowlist entry: ${dispatcher}`);
 for(const dispatcher of PRODUCT_DISPATCHER_ALLOWLIST)assert.ok(routeDispatchers.has(dispatcher),`Unused allowlist entry: ${dispatcher}`);
});

test("product adapters remain disabled unless a server-side module is explicitly configured",async()=>{
 assert.deepEqual(await loadProductDispatchers({env:{},pool}),{});
});

test("configured product adapter path must be absolute",async()=>{
 await assert.rejects(loadProductDispatchers({env:{BARKALMO_PRODUCT_ADAPTER_MODULE:"./unsafe.js"},pool}),/must be absolute/);
});

test("multiple product modules receive the same shared pool and merge approved dispatchers",async()=>{
 const fnA=async()=>new Response("a"),fnB=async()=>new Response("b");
 const modules=new Map([
  ["file:///srv/barkalmo/hr.js",{createProductAdapters:async({env,platform,pool:received})=>{assert.equal(env.NODE_ENV,"test");assert.equal(platform.access,true);assert.equal(received,pool);return {dispatchers:{hrEmployeeOperations:fnA}};}}],
  ["file:///srv/barkalmo/careers.js",{createProductAdapters:async({pool:received})=>{assert.equal(received,pool);return {dispatchers:{careers:fnB}};}}]
 ]);
 const loaded=await loadProductDispatchers({
  env:{NODE_ENV:"test",BARKALMO_PRODUCT_ADAPTER_MODULES:'["/srv/barkalmo/hr.js","/srv/barkalmo/careers.js"]'},
  platform:{access:true},pool,importModule:async url=>modules.get(url)
 });
 assert.deepEqual(Object.keys(loaded).sort(),["careers","hrEmployeeOperations"]);
 assert.equal(loaded.hrEmployeeOperations,fnA);assert.equal(loaded.careers,fnB);
});

test("independent product modules cannot claim the same dispatcher",async()=>{
 const factory=async()=>({createProductAdapters:async()=>({dispatchers:{careers:async()=>new Response()}})});
 await assert.rejects(()=>loadProductDispatchers({env:{BARKALMO_PRODUCT_ADAPTER_MODULES:'["/srv/one.js","/srv/two.js"]'},pool,importModule:factory}),/Duplicate product dispatcher ownership/);
});

test("module list configuration rejects malformed, empty and relative paths",async()=>{
 await assert.rejects(()=>loadProductDispatchers({env:{BARKALMO_PRODUCT_ADAPTER_MODULES:"not-json"},pool}),/JSON array/);
 await assert.rejects(()=>loadProductDispatchers({env:{BARKALMO_PRODUCT_ADAPTER_MODULES:"[]"},pool}),/non-empty/);
 await assert.rejects(()=>loadProductDispatchers({env:{BARKALMO_PRODUCT_ADAPTER_MODULES:'["./hr.js"]'},pool}),/absolute/);
 await assert.rejects(()=>loadProductDispatchers({env:{BARKALMO_PRODUCT_ADAPTER_MODULE:"/a.js",BARKALMO_PRODUCT_ADAPTER_MODULES:'["/b.js"]'},pool}),/either/);
});
