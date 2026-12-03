import test from "node:test";
import assert from "node:assert/strict";
import {createEmployeeSelfService} from "../src/hr/employee-self-service.js";
function setup({allow=true,employee={id:"emp-1",displayName:"Sample",departmentId:"ops",jobTitle:"Analyst",status:"active"}}={}){
 const calls=[];
 const svc=createEmployeeSelfService({
  employeeRepository:{getByAccountId:async()=>employee},
  leaveRepository:{listForEmployee:async()=>[],create:async x=>({id:"leave-1",...x}),get:async()=>({id:"leave-1",status:"pending"}),review:async x=>x},
  attendanceRepository:{listForEmployee:async x=>x,report:async x=>x},
  payslipRepository:{listForEmployee:async x=>[{id:"slip-1",...x,payPeriod:"2026-11",grossMinor:12000,deductionsMinor:2000,netMinor:10000,createdBy:"internal-account",earningLines:[],deductionLines:[]}]},
  onboardingRepository:{getChecklist:async()=>[],updateChecklist:async x=>x},
  authorization:async()=>allow,audit:async x=>calls.push(x),clock:()=>new Date("2026-11-25T06:00:00.000Z")
 });return {svc,calls};
}
test("personal payslip access is resolved from the signed-in account, not a supplied employee id",async()=>{const {svc}=setup();const rows=await svc.myPayslips({actor:{accountId:"acct-1"}});assert.equal(rows[0].employeeId,"emp-1");assert.equal(rows[0].netMinor,10000);assert.equal("createdBy" in rows[0],false);});
test("self-service access fails closed without permission",async()=>{const {svc}=setup({allow:false});await assert.rejects(svc.dashboard({actor:{accountId:"acct-1"}}),e=>e.code==="FORBIDDEN");});
test("leave requests validate date order and are audited",async()=>{const {svc,calls}=setup();await assert.rejects(svc.requestLeave({actor:{accountId:"acct-1"},leaveType:"annual",startDate:"2026-12-03",endDate:"2026-12-01",reason:"Personal"}),e=>e.code==="INVALID_DATE_RANGE");const saved=await svc.requestLeave({actor:{accountId:"acct-1"},leaveType:"annual",startDate:"2026-12-01",endDate:"2026-12-03",reason:"Personal"});assert.equal(saved.status,"pending");assert.equal(calls.length,1);});
test("authorized HR can review a pending leave request",async()=>{const {svc,calls}=setup();const result=await svc.reviewLeave({actor:{accountId:"hr-1"},requestId:"leave-1",decision:"approved",reason:"Coverage confirmed",expectedVersion:1});assert.equal(result.decision,"approved");assert.equal(calls.length,1);});

test("employee attendance requires a valid ordered bounded date range",async()=>{const {svc}=setup();await assert.rejects(()=>svc.myAttendance({actor:{accountId:"acct-1"},from:"bad",to:"2026-11-25"}),e=>e.code==="INVALID_DATE_RANGE");await assert.rejects(()=>svc.myAttendance({actor:{accountId:"acct-1"},from:"2026-11-25",to:"2026-01-01"}),e=>e.code==="INVALID_DATE_RANGE");await assert.rejects(()=>svc.myAttendance({actor:{accountId:"acct-1"},from:"2024-01-01",to:"2026-11-25"}),e=>e.code==="INVALID_DATE_RANGE");});
test("leave reviewer must provide an optimistic version",async()=>{const {svc}=setup();await assert.rejects(()=>svc.reviewLeave({actor:{accountId:"hr-1"},requestId:"leave-1",decision:"approved",reason:"review"}),e=>e.code==="INVALID_LEAVE_DECISION");});
