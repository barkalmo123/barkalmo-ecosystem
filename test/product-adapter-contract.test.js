import test from "node:test";
import assert from "node:assert/strict";
import {validateProductAdapters,loadProductDispatchers} from "../src/platform/product-adapter-contract.js";

test("product adapter contract permits only approved dispatcher names",()=>{
 const fn=async()=>new Response();
 assert.deepEqual(Object.keys(validateProductAdapters({dispatchers:{adminAccountAdministration:fn,hrEmployeeOperations:fn,hrWorkforcePlanning:fn,careers:fn}})).sort(),["adminAccountAdministration","careers","hrEmployeeOperations","hrWorkforcePlanning"]);
 assert.throws(()=>validateProductAdapters({dispatchers:{unknownProduct:fn}}),/Unapproved product dispatchers/);
 assert.throws(()=>validateProductAdapters({dispatchers:{companyFinance:{}}}),/must be a function/);
 assert.throws(()=>validateProductAdapters({}),/dispatchers object/);
});

test("product adapters remain disabled unless a server-side module is explicitly configured",async()=>{
 assert.deepEqual(await loadProductDispatchers({env:{}}),{});
});

test("configured product adapter path must be absolute",async()=>{
 await assert.rejects(loadProductDispatchers({env:{BARKALMO_PRODUCT_ADAPTER_MODULE:"./unsafe.js"}}),/must be absolute/);
});
