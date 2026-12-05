import test from "node:test";
import assert from "node:assert/strict";
import {createEmployeeExitService} from "../src/hr/employee-exit.js";
function setup({failRevoke=false,productAccess=true,blockRootAdmin=false,permissions=["hr:employee-exit:request","hr:employee-exit:approve","hr:employee-exit:clearance","hr:employee-exit:process"]}={}){
 const cases=new Map(),employees=new Map([["e1",{id:"e1",status:"active",version:1,departmentId:"ops",jobTitle:"Analyst"}]]),audits=[],revocations=[];
 const exitRepository={
  async create({exitCase}){const c={...exitCase,id:"x1"};cases.set(c.id,c);return c;},
  async get({exitCaseId}){return cases.get(exitCaseId)||null;},
  async update({exitCaseId,expectedVersion,patch}){const c=cases.get(exitCaseId);if(!c||c.version!==expectedVersion)return null;const n={...c,...patch,version:c.version+1};cases.set(exitCaseId,n);return n;},
  async listDue(){return [...cases.values()];}
 };
 const employeeRepository={
  async get({employeeId}){return employees.get(employeeId)||null;},
  async updateLifecycle({employeeId,expectedVersion,patch}){const e=employees.get(employeeId);if(!e||e.version!==expectedVersion)return null;const n={...e,...patch,version:e.version+1};employees.set(employeeId,n);return n;}
 };
 const service=createEmployeeExitService({exitRepository,employeeRepository,authorization:async({permission})=>permissions.includes(permission),audit:async x=>audits.push(x),identityRevocationAdapter:{async assertExitEligible(){if(blockRootAdmin)throw Object.assign(new Error("root handoff required"),{code:"ROOT_ADMIN_HANDOFF_REQUIRED"});},async revokeAllSessions(x){revocations.push(x);if(failRevoke)throw Object.assign(new Error("offline"),{code:"TEMPORARY"});}},productAccessAdapter:productAccess?{async revokeEmployeeMemberships(){}}:null,clock:()=>new Date("2026-12-01T00:00:00Z")});
 return {service,cases,employees,audits,revocations};
}
const actor={accountId:"hr1"};
async function approvedCase(s){const c=await s.service.requestExit({actor,employeeId:"e1",type:"resignation",requestedEffectiveAt:"2026-12-01T00:00:00Z",noticePeriodDays:0,reason:"Resignation submitted",replacementRequired:true,expectedVersion:1});return s.service.approveExit({actor,exitCaseId:c.id,decision:"approve",reason:"Approved by HR",expectedVersion:c.version});}
test("exit request validates notice period and permissions",async()=>{const s=setup();await assert.rejects(()=>s.service.requestExit({actor,employeeId:"e1",type:"resignation",requestedEffectiveAt:"2026-12-01",noticePeriodDays:10,reason:"notice",expectedVersion:1}),e=>e.code==="NOTICE_PERIOD_NOT_MET");const denied=setup({permissions:[]});await assert.rejects(()=>denied.service.requestExit({actor,employeeId:"e1",type:"resignation",requestedEffectiveAt:"2026-12-01",reason:"x",expectedVersion:1}),e=>e.code==="FORBIDDEN");});
test("exit cannot process before effective date and requires reviews",async()=>{const s=setup();const c=await approvedCase(s);await assert.rejects(()=>s.service.processEffectiveExit({actor,exitCaseId:c.id,expectedVersion:c.version}),e=>e.code==="CLEARANCE_INCOMPLETE");});
test("effective exit records employee status and idempotent revocation request; careers remains draft-only",async()=>{const s=setup();let c=await approvedCase(s);for(const key of ["handover","outstanding_leave_review"])c=await s.service.updateClearance({actor,exitCaseId:c.id,itemKey:key,status:"complete",reason:"Reviewed",expectedVersion:c.version});c=await s.service.recordFinalPayrollReview({actor,exitCaseId:c.id,status:"reviewed",reason:"Final pay checked",expectedVersion:c.version});c=await s.service.updateClearance({actor,exitCaseId:c.id,itemKey:"final_payroll_review",status:"complete",reason:"Finance review complete",expectedVersion:c.version});const done=await s.service.processEffectiveExit({actor,exitCaseId:c.id,expectedVersion:c.version});assert.equal(done.status,"effective");assert.equal(done.revocation.status,"completed");assert.equal(done.careers.status,"approval_required");assert.equal(s.employees.get("e1").status,"resigned");assert.equal(s.revocations[0].idempotencyKey,"employee-exit:x1");});
test("revocation failures are surfaced for retry and no false completion",async()=>{const s=setup({failRevoke:true});let c=await approvedCase(s);for(const key of ["handover","outstanding_leave_review","final_payroll_review"])c=await s.service.updateClearance({actor,exitCaseId:c.id,itemKey:key,status:"complete",reason:"Checked",expectedVersion:c.version});c=await s.service.recordFinalPayrollReview({actor,exitCaseId:c.id,status:"not_due",reason:"No final payment due",expectedVersion:c.version});const done=await s.service.processEffectiveExit({actor,exitCaseId:c.id,expectedVersion:c.version});assert.equal(done.revocation.status,"retry_required");});
test("stale exit case version is rejected by repository contract",async()=>{const s=setup();const c=await approvedCase(s);const stale=await s.service.updateClearance({actor,exitCaseId:c.id,itemKey:"handover",status:"complete",reason:"Done",expectedVersion:1});assert.equal(stale,null);});

test("exit cannot report access revocation complete without product membership revocation",async()=>{
 const s=setup({productAccess:false});let c=await approvedCase(s);
 for(const key of ["handover","outstanding_leave_review","final_payroll_review"])c=await s.service.updateClearance({actor,exitCaseId:c.id,itemKey:key,status:"complete",reason:"Checked",expectedVersion:c.version});
 c=await s.service.recordFinalPayrollReview({actor,exitCaseId:c.id,status:"not_due",reason:"No final payment due",expectedVersion:c.version});
 const done=await s.service.processEffectiveExit({actor,exitCaseId:c.id,expectedVersion:c.version});
 assert.equal(done.revocation.status,"retry_required");
});

test("Super Admin handoff blocks employee exit before employment status changes",async()=>{
 const s=setup({blockRootAdmin:true});let c=await approvedCase(s);
 for(const key of ["handover","outstanding_leave_review","final_payroll_review"])c=await s.service.updateClearance({actor,exitCaseId:c.id,itemKey:key,status:"complete",reason:"Checked",expectedVersion:c.version});
 c=await s.service.recordFinalPayrollReview({actor,exitCaseId:c.id,status:"not_due",reason:"No final payment due",expectedVersion:c.version});
 await assert.rejects(()=>s.service.processEffectiveExit({actor,exitCaseId:c.id,expectedVersion:c.version}),error=>error.code==="ROOT_ADMIN_HANDOFF_REQUIRED");
 assert.equal(s.employees.get("e1").status,"active");
 assert.equal(s.cases.get(c.id).status,"approved");
});
