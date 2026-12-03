import test from "node:test";
import assert from "node:assert/strict";
import {createDepartmentServicePayments} from "../src/hr/department-service-payments.js";
function setup({scope={allDepartments:false,departmentIds:["d1"]},employee={id:"e1",departmentId:"d1",status:"active"},allowed=true}={}){
 const rows=[{paymentId:"p1",serviceKey:"data",serviceName:"Data analysis",departmentId:"d1",employeeId:"e1",amountMinor:120000,currency:"KES",provider:"mpesa",providerReference:"R1",paidAt:"2026-12-02T09:00:00Z",sourceReference:"svc-1"},{paymentId:"p2",serviceKey:"web",serviceName:"Web development",departmentId:"d2",employeeId:"e2",amountMinor:50000,currency:"KES",provider:"paystack",providerReference:"R2",paidAt:"2026-12-02T20:00:00Z",sourceReference:"svc-2"}];
 const audits=[];
 const repository={async insertConfirmed(p){const row={...p,paymentId:"p3"};rows.push(row);return row;},async listForEmployee({employeeId,departmentId}){return rows.filter(r=>r.employeeId===employeeId&&r.departmentId===departmentId);},async listForDepartments({departmentIds}){return rows.filter(r=>!departmentIds||departmentIds.includes(r.departmentId));}};
 const service=createDepartmentServicePayments({repository,employeeResolver:async()=>employee,departmentScopeResolver:async()=>scope,authorization:async()=>allowed,audit:async x=>audits.push(x)});
 return {service,rows,audits};
}
const actor={accountId:"u1"};
test("only provider-verified confirmed payments can be recorded",async()=>{const {service}=setup();await assert.rejects(()=>service.recordConfirmed({verifiedPayment:{verified:false}}),{code:"UNVERIFIED_PAYMENT"});const p=await service.recordConfirmed({verifiedPayment:{verified:true,provider:"mpesa",providerReference:"X1",serviceKey:"data",serviceName:"Data",departmentId:"d1",sourceReference:"receipt-1",amountMinor:100,currency:"KES",paidAt:"2026-12-02T10:00:00Z"}});assert.equal(p.departmentId,"d1");});
test("employee sees only their own assigned service payments with no hour cutoff",async()=>{const {service}=setup();const p=await service.myDailyPayments({actor});assert.equal(p.length,1);assert.equal(p[0].paymentId,"p1");});
test("head of department view is restricted to assigned departments and summarizes totals",async()=>{const {service}=setup();const r=await service.departmentDailyPayments({actor});assert.equal(r.payments.length,1);assert.equal(r.totals[0].amountMinor,120000);});
test("department cannot request another department's payments",async()=>{const {service}=setup();await assert.rejects(()=>service.departmentDailyPayments({actor,departmentId:"d2"}),{code:"FORBIDDEN"});});
test("finance/global scope can see all departments when authorized",async()=>{const {service}=setup({scope:{allDepartments:true,departmentIds:[]}});const r=await service.departmentDailyPayments({actor});assert.equal(r.payments.length,2);});
test("missing payment permission is denied",async()=>{const {service}=setup({allowed:false});await assert.rejects(()=>service.myDailyPayments({actor}),{code:"FORBIDDEN"});});

test("employee daily payments include verified services paid outside daytime hours",async()=>{
 const {service}=setup({scope:{allDepartments:false,departmentIds:["d2"]},employee:{id:"e2",departmentId:"d2",status:"active"}});
 const rows=await service.myDailyPayments({actor,from:"2026-12-02T00:00:00Z",to:"2026-12-02T23:59:59Z"});
 assert.equal(rows.length,1);assert.equal(rows[0].paymentId,"p2");assert.equal(rows[0].paidAt,"2026-12-02T20:00:00Z");
});

test("verified service payment derives employee and department from the HR account mapping",async()=>{
 const {service,rows}=setup({employee:{id:"employee-real",departmentId:"dept-real",status:"active"}});
 const p=await service.recordConfirmed({verifiedPayment:{verified:true,provider:"paystack",providerReference:"txn-real",serviceKey:"cyber-doc",serviceName:"Document support",employeeAccountId:"assigned-account",sourceReference:"cyber:request-1",amountMinor:12500,currency:"KES",paidAt:"2026-12-03T08:00:00Z"}});
 assert.equal(p.employeeId,"employee-real");assert.equal(p.departmentId,"dept-real");
 assert.equal(rows.at(-1).employeeId,"employee-real");assert.equal(rows.at(-1).departmentId,"dept-real");
});
test("verified service payment rejects a conflicting department supplied alongside HR employee mapping",async()=>{
 const {service}=setup({employee:{id:"employee-real",departmentId:"dept-real",status:"active"}});
 await assert.rejects(()=>service.recordConfirmed({verifiedPayment:{verified:true,provider:"paystack",providerReference:"txn-conflict",serviceKey:"cyber-doc",serviceName:"Document support",employeeAccountId:"assigned-account",departmentId:"dept-other",sourceReference:"cyber:request-2",amountMinor:12500,currency:"KES",paidAt:"2026-12-03T08:00:00Z"}}),{code:"EMPLOYEE_DEPARTMENT_MISMATCH"});
});
