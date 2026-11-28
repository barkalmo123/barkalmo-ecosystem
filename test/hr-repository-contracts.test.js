import test from "node:test";
import assert from "node:assert/strict";
import {assertHrRepositoryBundle,createHrRepositoryBundle} from "../src/hr/repository-contracts.js";
const fn=async()=>{};
const base={
 employeeRepository:{create:fn,get:fn,list:fn,updateLifecycle:fn,transferDepartment:fn,getByAccountId:fn},
 departmentRepository:{create:fn,get:fn,list:fn,update:fn,archive:fn},
 payrollRepository:{createDraft:fn,get:fn,submitForApproval:fn,recordApprovedPayment:fn},
 paymentStatusRepository:{listForEmployees:fn},payrollAmountRepository:{listForPeriod:fn},
 auditRepository:{append:fn}
};
test("HR repository bundle validates mandatory core adapters",()=>{assert.equal(assertHrRepositoryBundle(base),true);assert.ok(Object.isFrozen(createHrRepositoryBundle(base)));});
test("missing repository methods fail at composition time",()=>{assert.throws(()=>assertHrRepositoryBundle({...base,payrollRepository:{get:fn}}),/createDraft, submitForApproval, recordApprovedPayment/);});
test("self-service composition requires leave, attendance, payslip and onboarding adapters",()=>{assert.throws(()=>assertHrRepositoryBundle(base,{selfService:true}),/leaveRepository/);const full={...base,leaveRepository:{create:fn,get:fn,listForEmployee:fn,listForDepartments:fn,review:fn},attendanceRepository:{listForEmployee:fn,report:fn},payslipRepository:{listForEmployee:fn},onboardingRepository:{getChecklist:fn,updateChecklist:fn}};assert.equal(assertHrRepositoryBundle(full,{selfService:true}),true);});
test("bundle validator rejects arrays and null",()=>{assert.throws(()=>assertHrRepositoryBundle(null),/bundle is required/);assert.throws(()=>assertHrRepositoryBundle([]),/bundle is required/);});
