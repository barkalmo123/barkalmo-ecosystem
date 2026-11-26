import test from "node:test";
import assert from "node:assert/strict";
import {createProductAdapters} from "../src/hr/product-adapter.js";
function setup(health){
 const state={ended:false};
 class FakePool{
  constructor(options){this.options=options;}
  on(){}
  async query(){return {rows:[health]};}
  async end(){state.ended=true;}
 }
 const platform={access:{resolveAccess:async()=>({capabilities:[]}),resolveDepartmentScope:async()=>({allDepartments:true,departmentIds:[]})}};
 return {FakePool,platform,state};
}
const env={BARKALMO_HR_DATABASE_URL:"postgres://app:secret@hr.example.test/postgres",BARKALMO_HR_DATABASE_SSL_CA:"-----BEGIN CERTIFICATE-----\\ntest\\n-----END CERTIFICATE-----"};
test("HR adapter mounts employee operations only after schema and least-privilege checks pass",async()=>{
 const {FakePool,platform}=setup({employee_schema:true,onboarding_schema:true,exit_schema:true,least_privilege:true,employee_read:true,onboarding_read:true,exit_read:true});
 const result=await createProductAdapters({env,platform,Pool:FakePool});
 assert.equal(typeof result.dispatchers.hrEmployeeOperations,"function");
});
test("HR adapter fails closed without crashing the shared platform when the HR database is not ready",async()=>{
 const {FakePool,platform,state}=setup({employee_schema:true,onboarding_schema:false,exit_schema:false,least_privilege:true,employee_read:true,onboarding_read:false,exit_read:false});
 const result=await createProductAdapters({env,platform,Pool:FakePool});
 assert.deepEqual(result.dispatchers,{});
 assert.equal(state.ended,true);
});
