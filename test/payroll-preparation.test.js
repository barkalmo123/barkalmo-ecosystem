import {test} from "node:test";
import assert from "node:assert/strict";
import {createPayrollPreparation} from "../src/hr/payroll-preparation.js";
function setup({attendance="approved",leave="approved",role=true,departments=["d1"],draftStatus="draft"}={}){
 const calls=[];
 const svc=createPayrollPreparation({
  employeeRepository:{get:async({employeeId})=>({id:employeeId,status:"active",departmentId:"d1"})},
  compensationRepository:{getEffectiveForEmployee:async()=>({baseGrossMinor:100000,currency:"KES"})},
  attendanceApprovalRepository:{getApprovedPayrollInput:async()=>({approvalStatus:attendance,approvalReference:"att-1"})},
  leaveRepository:{getPayrollImpact:async()=>({approvalStatus:leave,approvalReference:"leave-1"})},
  payslipRepository:{createForPayrollEntry:async({snapshot})=>({id:"slip-"+snapshot.employeeId,...snapshot})},
  payrollRepository:{createDraft:async x=>(calls.push(x),{id:"p1",status:"draft",version:1,...x}),get:async()=>({id:"p1",createdBy:"u1",status:draftStatus,version:1,payPeriod:"2026-11",entries:[{employeeId:"e1",departmentId:"d1",payPeriod:"2026-11",currency:"KES",grossMinor:112000,deductionsMinor:12000,netMinor:100000,earningLines:[{code:"allowance",amountMinor:12000}],deductionLines:[{code:"company-tax",amountMinor:12000}],companyRulesetId:"rules-1",attendanceReference:"att-1",leaveReference:"leave-1"}]}),reviewDraft:async x=>x,submitForApproval:async x=>x},
  companyPayrollCalculator:{calculate:async()=>({grossMinor:112000,deductionsMinor:12000,currency:"KES",deductionLines:[{code:"company-tax",amountMinor:12000}],earningLines:[{code:"allowance",amountMinor:12000}],employerCostLines:[],employerCostsMinor:0,calculationVersion:"company-rules-v1",companyRulesetId:"rules-1"})},
  authorization:async()=>role,scopeResolver:async()=>({allDepartments:false,departmentIds:departments}),audit:async()=>{},clock:()=>new Date("2026-11-25T09:00:00Z")
 });
 return {svc,calls};
}
test("prepares payroll only from approved attendance and leave using company rules",async()=>{const {svc,calls}=setup();const d=await svc.prepareDraft({actor:{accountId:"u1"},payPeriod:"2026-11",employeeIds:["e1"],reason:"monthly payroll"});assert.equal(d.id,"p1");assert.equal(calls[0].entries[0].grossMinor,112000);assert.equal(calls[0].entries[0].netMinor,100000);assert.equal(calls[0].entries[0].companyRulesetId,"rules-1");assert.equal(calls[0].entries[0].earningLines[0].code,"allowance");});
test("blocks unapproved attendance",async()=>{const {svc}=setup({attendance:"pending"});await assert.rejects(()=>svc.prepareDraft({actor:{accountId:"u1"},payPeriod:"2026-11",employeeIds:["e1"],reason:"test"}),{code:"ATTENDANCE_NOT_APPROVED"});});
test("blocks unapproved leave reconciliation",async()=>{const {svc}=setup({leave:"pending"});await assert.rejects(()=>svc.prepareDraft({actor:{accountId:"u1"},payPeriod:"2026-11",employeeIds:["e1"],reason:"test"}),{code:"LEAVE_NOT_RECONCILED"});});
test("denies unauthorized payroll preparation",async()=>{const {svc}=setup({role:false});await assert.rejects(()=>svc.prepareDraft({actor:{accountId:"u1"},payPeriod:"2026-11",employeeIds:["e1"],reason:"test"}),{code:"FORBIDDEN"});});
test("blocks finance submission when an approved draft contains another department",async()=>{const {svc}=setup({departments:["d2"],draftStatus:"approved"});await assert.rejects(()=>svc.submitApprovedDraft({actor:{accountId:"u1"},payrollId:"p1",reason:"Finance handoff",expectedVersion:1}),{code:"FORBIDDEN"});});

test("preparer cannot review their own payroll draft; an independent reviewer can",async()=>{const {svc}=setup();await assert.rejects(()=>svc.reviewDraft({actor:{accountId:"u1"},payrollId:"p1",decision:"approved",reason:"Self approval",expectedVersion:1}),{code:"SELF_REVIEW_NOT_ALLOWED"});const reviewed=await svc.reviewDraft({actor:{accountId:"u2"},payrollId:"p1",decision:"approved",reason:"Independent review",expectedVersion:1});assert.equal(reviewed.reviewedBy,"u2");});

test("publishes immutable employee payslips only from an approved in-scope payroll",async()=>{
 const {svc}=setup({draftStatus:"approved"});
 const result=await svc.publishApprovedPayslips({actor:{accountId:"u2"},payrollId:"p1",reason:"Publish approved payslips",expectedVersion:1});
 assert.equal(result.publishedCount,1);
 assert.equal(result.payslips[0].employeeId,"e1");
 assert.equal(result.payslips[0].status,"published");
});
test("does not publish payslips from a draft awaiting review or finance submission",async()=>{
 const {svc}=setup({draftStatus:"draft"});
 await assert.rejects(()=>svc.publishApprovedPayslips({actor:{accountId:"u2"},payrollId:"p1",reason:"Not approved",expectedVersion:1}),{code:"PAYROLL_NOT_APPROVED"});
});
test("does not publish payslips outside the reviewer's department scope",async()=>{
 const {svc}=setup({departments:["d2"],draftStatus:"approved"});
 await assert.rejects(()=>svc.publishApprovedPayslips({actor:{accountId:"u2"},payrollId:"p1",reason:"Out of scope",expectedVersion:1}),{code:"FORBIDDEN"});
});
