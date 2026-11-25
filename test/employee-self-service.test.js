import test from "node:test";
import assert from "node:assert/strict";
import {createEmployeeSelfService} from "../src/hr/employee-self-service.js";
function setup({allow=true,employee={id:"emp-1",displayName:"Sample",departmentId:"ops",jobTitle:"Analyst",status:"active"}}={}){
 const calls=[];
 const svc=createEmployeeSelfService({
  employeeRepository:{getByAccountId:async()=>employee},
  leaveRepository:{listForEmployee:async()=>[],create:async x=>({id:"leave-1",...x}),get:async()=>({id:"leave-1",status:"pending"}),review:async x=>x},
  attendanceRepository:{listForEmployee:async x=>x,report:async x=>x},
  payslipRepository:{listForEmployee:async x=>[{id:"slip-1",...x}]},
  onboardingRepository:{getChecklist:async()=>[],updateChecklist:async x=>x},
  authorization:async()=>allow,audit:async x=>calls.push(x),clock:()=>new Date("2026-11-25T06:00:00.000Z")
 });return {svc,calls};
}
test("personal payslip access is resolved from the signed-in account, not a supplied employee id",async()=>{const {svc}=setup();const rows=await svc.myPayslips({actor:{accountId:"acct-1"}});assert.equal(rows[0].employeeId,"emp-1");});
test("self-service access fails closed without permission",async()=>{const {svc}=setup({allow:false});await assert.rejects(svc.dashboard({actor:{accountId:"acct-1"}}),e=>e.code==="FORBIDDEN");});
test("leave requests validate date order and are audited",async()=>{const {svc,calls}=setup();await assert.rejects(svc.requestLeave({actor:{accountId:"acct-1"},leaveType:"annual",startDate:"2026-12-03",endDate:"2026-12-01",reason:"Personal"}),e=>e.code==="INVALID_DATE_RANGE");const saved=await svc.requestLeave({actor:{accountId:"acct-1"},leaveType:"annual",startDate:"2026-12-01",endDate:"2026-12-03",reason:"Personal"});assert.equal(saved.status,"pending");assert.equal(calls.length,1);});
test("only pending leave requests can be reviewed",async()=>{const {svc}=setup();await assert.rejects(svc.reviewLeave({actor:{accountId:"hr-1"},requestId:"leave-1",decision:"approved",reason:"Approved"}),e=>e.code==="LEAVE_NOT_PENDING"===false?false:true);});
