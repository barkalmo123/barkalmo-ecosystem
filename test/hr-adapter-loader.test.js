import test from "node:test";
import assert from "node:assert/strict";
import {loadBuiltInHrDispatchers} from "../src/platform/hr-adapter-loader.js";

test("built-in HR adapter stays disabled without its dedicated database URL",async()=>{
 let calls=0;
 const result=await loadBuiltInHrDispatchers({env:{},createAdapter:async()=>{calls++;return {dispatchers:{hrEmployeeOperations:async()=>new Response()}};}});
 assert.deepEqual(result,{dispatchers:{},services:{}});
 assert.equal(calls,0);
});

test("configured first-party HR adapter mounts its dispatchers",async()=>{
 const dispatch=async()=>new Response("hr");
 const pool={query:async()=>({rows:[]})};
 const platform={access:{}};
 const result=await loadBuiltInHrDispatchers({env:{BARKALMO_HR_DATABASE_URL:"postgres://dedicated/hr"},pool,platform,createAdapter:async args=>{
  assert.equal(args.pool,pool);assert.equal(args.platform,platform);
  return {dispatchers:{hrEmployeeOperations:dispatch,hrDomainOperations:dispatch},services:{recordDepartmentServicePayment:dispatch}};
 }});
 assert.equal(result.dispatchers.hrEmployeeOperations,dispatch);
 assert.equal(result.dispatchers.hrDomainOperations,dispatch);
 assert.equal(result.services.recordDepartmentServicePayment,dispatch);
});

test("existing external HR adapter is not mounted twice",async()=>{
 let calls=0;
 const result=await loadBuiltInHrDispatchers({env:{BARKALMO_HR_DATABASE_URL:"configured"},existing:{hrEmployeeOperations:async()=>new Response()},createAdapter:async()=>{calls++;return {dispatchers:{},services:{}};}});
 assert.deepEqual(result,{dispatchers:{},services:{}});
 assert.equal(calls,0);
});

test("incomplete dedicated HR database configuration fails closed without crashing API startup",async()=>{
 const warnings=[];
 const result=await loadBuiltInHrDispatchers({env:{BARKALMO_HR_DATABASE_URL:"configured"},createAdapter:async()=>{throw Object.assign(new Error("no CA"),{code:"HR_DATABASE_CA_REQUIRED"});},logger:{warn:(...args)=>warnings.push(args)}});
 assert.deepEqual(result,{dispatchers:{},services:{}});
 assert.equal(warnings.length,1);
 assert.equal(warnings[0][1].code,"HR_DATABASE_CA_REQUIRED");
});
