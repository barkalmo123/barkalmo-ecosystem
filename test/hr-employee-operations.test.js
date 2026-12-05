import test from "node:test";
import assert from "node:assert/strict";
import {createEmployeeOperations} from "../src/hr/employee-operations.js";

function setup({employee=null,updated=null}={}){
 const calls=[];
 const savedEmployee=employee||{id:"emp-1",displayName:"A User",departmentId:"dep-1",jobTitle:"Analyst",employmentType:"full_time",status:"onboarding",version:1};
 const employeeRepository={
  async create({employee}){calls.push(["create",employee]);return {id:"emp-new",...employee};},
  async get(){return savedEmployee;},
  async linkAccount(input){calls.push(["linkAccount",input]);return {...savedEmployee,accountId:input.accountId,version:savedEmployee.version+1};},
  async list(){return [savedEmployee];},
  async transferDepartment(input){calls.push(["transfer",input]);return updated;},
  async updateLifecycle(input){calls.push(["lifecycle",input]);return updated;}
 };
 const departmentRepository={async get(){return {id:"dep-1",status:"active"};}};
 const payrollRepository={async createDraft(){},async get(){},async submitForApproval(){},async recordApprovedPayment(){}};
 const service=createEmployeeOperations({
  employeeRepository,departmentRepository,payrollRepository,
  authorization:async()=>true,audit:async event=>calls.push(["audit",event]),
  directoryScopeResolver:async()=>({allDepartments:true}),
  clock:()=>new Date("2026-11-26T00:00:00.000Z")
 });
 return {service,calls};
}
const actor={accountId:"account-1"};
test("employee creation accepts only approved HR fields and forces onboarding state",async()=>{
 const {service,calls}=setup();
 const result=await service.addEmployee({actor,reason:"Approved recruitment",employee:{
  displayName:"  Alex User ",departmentId:"dep-1",jobTitle:"Analyst",employmentType:"full_time",
  employeeNumber:"EMP-01",startDate:"2026-12-01"
 }});
 assert.equal(result.displayName,"Alex User");
 assert.equal(result.status,"onboarding");
 assert.equal(calls[0][1].status,"onboarding");
 assert.equal(calls[0][1].accountId,undefined);
});
test("employee creation rejects identity links and sensitive or unrecognized fields",async()=>{
 const {service}=setup();
 await assert.rejects(()=>service.addEmployee({actor,reason:"Approved",employee:{
  displayName:"Alex",departmentId:"dep-1",jobTitle:"Analyst",employmentType:"full_time",accountId:"other-account"
 }}),{code:"INVALID_EMPLOYEE"});
 await assert.rejects(()=>service.addEmployee({actor,reason:"Approved",employee:{
  displayName:"Alex",departmentId:"dep-1",jobTitle:"Analyst",employmentType:"full_time",salaryMinor:900000
 }}),{code:"INVALID_EMPLOYEE"});
});
test("employee creation validates employment type and calendar date",async()=>{
 const {service}=setup();
 await assert.rejects(()=>service.addEmployee({actor,reason:"Approved",employee:{
  displayName:"Alex",departmentId:"dep-1",jobTitle:"Analyst",employmentType:"permanent"
 }}),{code:"INVALID_EMPLOYEE"});
 await assert.rejects(()=>service.addEmployee({actor,reason:"Approved",employee:{
  displayName:"Alex",departmentId:"dep-1",jobTitle:"Analyst",employmentType:"full_time",startDate:"2026-02-30"
 }}),{code:"INVALID_EMPLOYEE"});
});
test("employment status changes require optimistic version and audit reason",async()=>{
 const {service}=setup();
 await assert.rejects(()=>service.changeEmploymentStatus({actor,employeeId:"emp-1",status:"active",effectiveAt:"2026-11-26",reason:"Activate"}),{code:"INVALID_CHANGE"});
});
test("stale lifecycle update returns a conflict instead of a misleading not-found",async()=>{
 const {service}=setup({updated:null});
 await assert.rejects(()=>service.changeEmploymentStatus({actor,employeeId:"emp-1",status:"active",effectiveAt:"2026-11-26",reason:"Activate",expectedVersion:1}),{code:"EMPLOYEE_VERSION_CONFLICT"});
});
test("stale department transfer returns a version conflict",async()=>{
 const {service}=setup({updated:null});
 await assert.rejects(()=>service.transferDepartment({actor,employeeId:"emp-1",departmentId:"dep-2",managerEmployeeId:null,reason:"Reorganisation",expectedVersion:1}),{code:"EMPLOYEE_VERSION_CONFLICT"});
});
test("directory output never exposes sensitive compensation or identity fields",async()=>{
 const secretEmployee={id:"emp-1",departmentId:"dep-1",displayName:"Alex",salaryMinor:500000,nationalId:"123",bankAccount:"secret",taxPin:"secret",personalEmail:"private@example.com"};
 const {service}=setup({employee:secretEmployee});
 const [result]=await service.directory({actor});
 for(const key of ["salaryMinor","nationalId","bankAccount","taxPin","personalEmail"])assert.equal(key in result,false);
});

test("employee creation rejects an inactive reporting manager",async()=>{
 const {service}=setup();
 await assert.rejects(()=>service.addEmployee({actor,reason:"Approved",employee:{
  displayName:"Alex",departmentId:"dep-1",jobTitle:"Analyst",employmentType:"full_time",managerEmployeeId:"manager-1"
 }}),{code:"INVALID_MANAGER"});
});
