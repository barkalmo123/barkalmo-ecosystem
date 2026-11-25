import test from "node:test";
import assert from "node:assert/strict";
import {validateProductAdapters,loadProductDispatchers,PRODUCT_DISPATCHER_ALLOWLIST} from "../src/platform/product-adapter-contract.js";
import {ecosystemDispatcherMap} from "../src/gateway/ecosystem-routes.js";

test("product adapter contract permits only approved dispatcher names",()=>{
 const fn=async()=>new Response();
 assert.deepEqual(Object.keys(validateProductAdapters({dispatchers:{adminAccountAdministration:fn,hrEmployeeOperations:fn,hrWorkforcePlanning:fn,careers:fn}})).sort(),["adminAccountAdministration","careers","hrEmployeeOperations","hrWorkforcePlanning"]);
 assert.throws(()=>validateProductAdapters({dispatchers:{unknownProduct:fn}}),/Unapproved product dispatchers/);
 assert.throws(()=>validateProductAdapters({dispatchers:{companyFinance:{}}}),/must be a function/);
 assert.throws(()=>validateProductAdapters({}),/dispatchers object/);
});

test("every product route dispatcher is covered by the explicit adapter allowlist",()=>{
 const builtIn=new Set(["adminDashboard","adminWorkspace","adminRolePermissions","identityAdministration","auditSecurity"]);
 const routeDispatchers=new Set(Object.values(ecosystemDispatcherMap));
 for(const dispatcher of routeDispatchers) if(!builtIn.has(dispatcher)) assert.ok(PRODUCT_DISPATCHER_ALLOWLIST.includes(dispatcher),`Missing allowlist entry: ${dispatcher}`);
 for(const dispatcher of PRODUCT_DISPATCHER_ALLOWLIST) assert.ok(routeDispatchers.has(dispatcher),`Unused allowlist entry: ${dispatcher}`);
});

test("product adapters remain disabled unless a server-side module is explicitly configured",async()=>{
 assert.deepEqual(await loadProductDispatchers({env:{}}),{});
});

test("configured product adapter path must be absolute",async()=>{
 await assert.rejects(loadProductDispatchers({env:{BARKALMO_PRODUCT_ADAPTER_MODULE:"./unsafe.js"}}),/must be absolute/);
});
