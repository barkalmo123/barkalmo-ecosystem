import test from "node:test";
import assert from "node:assert/strict";
import {createEmployeeOperations} from "../src/hr/employee-operations.js";
function setup({permissions=["hr:employees:manage","hr:employees:read","hr:compensation:read","hr:payroll:draft:create","hr:payroll:submit-for-approval","hr:payroll:approve","hr:vacancies:manage","team:collaboration:use"]}={}) {
 const calls=[];
 const employees=new Map();
 const employeeRepository={
  async create({employee}){const saved={...employee,id:"emp_1",nationalId:"secret",bankAccount:"secret",salaryMinor:90000};employees.set(saved.id,saved);return saved;},
  async get({employeeId}){return employees.get(employeeId)||null;},
  async list(){return [...employees.values()];},
  async updateLifecycle({employeeId,patch}){const e=employees.get(employeeId);const saved={...e,...patch,version:e.version+1};employees.set(employeeId,saved);return saved;}
 };
 const payrollRepository={
  async createDraft(x){calls.push(["draft",x]);return {id:"pay_1",entries:x.entries};},
  async get(){return null;},async submitForApproval(x){calls.push(["submit",x]);return {id:x.payrollId,status:"pending_approval"};},
  async recordApprovedPayment(x){calls.push(["approve",x]);return {id:x.payrollId,status:"paid"};}
 };
 const service=createEmployeeOperations({employeeRepository,payrollRepository,authorization:async({actor,permission})=>permissions.includes(permission),audit:async e=>calls.push(["audit",e]),careersAdapter:{publishOrUpdate:async x=>({vacancyId:"vac_1",mode:x.mode})},collaborationAdapter:{createWorkItem:async x=>({id:"task_1",title:x.workItem.title})},directoryScopeResolver:async()=>({allDepartments:true}),clock:()=>new Date("2026-08-01T00:00:00Z")});
 return {service,calls,employees};
}
const actor={accountId:"admin_1"};
test("employee creation requires reason and removes sensitive fields from response",async()=>{const {service}=setup();await assert.rejects(()=>service.addEmployee({actor,employee:{displayName:"A",departmentId:"ops",jobTitle:"Analyst",employmentType:"full_time"}}),e=>e.code==="INVALID_EMPLOYEE");const e=await service.addEmployee({actor,employee:{displayName:"A",departmentId:"ops",jobTitle:"Analyst",employmentType:"full_time"},reason:"New hire"});assert.equal(e.status,"onboarding");assert.equal("nationalId" in e,false);assert.equal("bankAccount" in e,false);assert.equal("salaryMinor" in e,false);});
test("directory permission is enforced",async()=>{const {service}=setup({permissions:[]});await assert.rejects(()=>service.directory({actor}),e=>e.code==="FORBIDDEN");});
test("employment transitions require valid lifecycle",async()=>{const {service}=setup();const e=await service.addEmployee({actor,employee:{displayName:"A",departmentId:"ops",jobTitle:"Analyst",employmentType:"full_time"},reason:"Hire"});const active=await service.changeEmploymentStatus({actor,employeeId:e.id,status:"active",effectiveAt:"2026-08-03",reason:"Onboarding complete",expectedVersion:1});assert.equal(active.status,"active");await assert.rejects(()=>service.changeEmploymentStatus({actor,employeeId:e.id,status:"onboarding",effectiveAt:"2026-08-04",reason:"bad",expectedVersion:2}),e=>e.code==="INVALID_TRANSITION");});
test("payroll validates amounts and separates approval permission",async()=>{const {service,calls}=setup();await assert.rejects(()=>service.createPayrollDraft({actor,payPeriod:"2026-08",entries:[{employeeId:"emp_1",grossMinor:100,deductionsMinor:200,currency:"KES"}],reason:"Payroll"}),e=>e.code==="INVALID_PAYROLL_ENTRY");const p=await service.createPayrollDraft({actor,payPeriod:"2026-08",entries:[{employeeId:"emp_1",grossMinor:10000,deductionsMinor:1000,currency:"KES"}],reason:"Monthly payroll"});assert.equal(p.entries[0].netMinor,9000);assert.equal(calls[0][1].entries[0].netMinor,9000);});
test("payroll approval requires separate permission",async()=>{const {service}=setup({permissions:["hr:payroll:draft:create"]});await assert.rejects(()=>service.approvePayrollPayment({actor,payrollId:"p",approvalReason:"Approved"}),e=>e.code==="FORBIDDEN");});
test("vacancy sync requires hiring permission and audit reason for manual changes",async()=>{const {service}=setup();const vacancy={requisitionId:"req_1",title:"Engineer",departmentId:"tech"};await assert.rejects(()=>service.publishVacancy({actor,vacancy,mode:"manual"}),e=>e.code==="AUDIT_REASON_REQUIRED");const result=await service.publishVacancy({actor,vacancy,mode:"automatic"});assert.equal(result.vacancyId,"vac_1");});
test("team work item delegates to collaboration adapter",async()=>{const {service}=setup();const task=await service.createTeamWorkItem({actor,workItem:{title:"Launch",teamId:"team_1",projectId:"proj_1"}});assert.equal(task.id,"task_1");});

test("recording payroll payment requires provider evidence",async()=>{const {service,calls}=setup();await assert.rejects(()=>service.approvePayrollPayment({actor,payrollId:"pay_1",approvalReason:"Approved"}),e=>e.code==="PAYMENT_EVIDENCE_REQUIRED");const result=await service.approvePayrollPayment({actor,payrollId:"pay_1",approvalReason:"Verified transfer",providerReference:"mpesa_ref_123",paidAt:"2026-08-31T12:00:00Z",expectedVersion:2});assert.equal(result.status,"paid");assert.equal(calls.find(x=>x[0]==="approve")[1].providerReference,"mpesa_ref_123");assert.equal(calls.find(x=>x[0]==="approve")[1].paidAt,"2026-08-31T12:00:00.000Z");await assert.rejects(()=>service.approvePayrollPayment({actor,payrollId:"pay_1",approvalReason:"Approved",providerReference:"ref",paidAt:"not-a-date"}),e=>e.code==="INVALID_PAYMENT_DATE");});
