import test from "node:test";
import assert from "node:assert/strict";
import {createProductAdapters} from "../src/hr/product-adapter.js";
function setup(health){
 const state={ended:false};
 const pool={query:async()=>({rows:[health]}),end:async()=>{state.ended=true;}};
 const platform={access:{resolveAccess:async()=>({capabilities:[]}),resolveDepartmentScope:async()=>({allDepartments:true,departmentIds:[]})}};
 return {pool,platform,state};
}
const ready={department_schema:true,employee_schema:true,audit_schema:true,onboarding_schema:true,documents_schema:true,equipment_schema:true,exit_schema:true,domain_records_schema:true,team_work_idempotency_schema:true,hr_role_membership:true,schema_usage:true,employee_access:true,onboarding_access:true,exit_access:true,domain_records_access:true,team_work_idempotency_access:true,audit_append_access:true,rls_enabled:true};
test("HR adapter mounts against its dedicated database pool only after schema, RLS and least-privilege checks pass",async()=>{
 const {pool,platform}=setup(ready);
 const result=await createProductAdapters({platform,env:{},hrPoolFactory:()=>pool});
 assert.equal(typeof result.dispatchers.hrEmployeeOperations,"function");
});
test("HR adapter fails closed and closes its dedicated pool when schema readiness fails",async()=>{
 const {pool,platform,state}=setup({...ready,onboarding_schema:false});
 const result=await createProductAdapters({platform,env:{},hrPoolFactory:()=>pool});
 assert.deepEqual(result.dispatchers,{});
 assert.equal(state.ended,true);
});

test("HR adapter fails closed until persistent offline-update idempotency storage is ready",async()=>{
 const {pool,platform,state}=setup({...ready,team_work_idempotency_schema:false});
 const result=await createProductAdapters({platform,env:{},hrPoolFactory:()=>pool});
 assert.deepEqual(result.dispatchers,{});
 assert.equal(state.ended,true);
});
