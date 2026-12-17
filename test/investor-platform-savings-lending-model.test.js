import test from "node:test";
import assert from "node:assert/strict";
import {projectDailyAccrual,buildLoanRepaymentSchedule,allocateRealizedEarnings} from "../src/investor-platform/savings-lending-model.js";

test("daily accrual is a projection in minor units and makes no ledger mutation",()=>{
 const result=projectDailyAccrual({principalMinor:100000,annualRateBps:1200,days:30});
 assert.equal(result.projectedAccrualMinor,986);
 assert.equal(result.classification,"projection_only");
});
test("daily accrual rejects invalid amounts and excessive rates",()=>{
 assert.throws(()=>projectDailyAccrual({principalMinor:0,annualRateBps:100}),{code:"INVALID_PRINCIPALMINOR"});
 assert.throws(()=>projectDailyAccrual({principalMinor:100,annualRateBps:100001}),{code:"RATE_OUT_OF_RANGE"});
});
test("loan schedule is reducing balance and closes principal at term",()=>{
 const result=buildLoanRepaymentSchedule({principalMinor:100000,annualRateBps:1200,termMonths:6,firstDueDate:"2027-01-15"});
 assert.equal(result.status,"assessment_only");
 assert.equal(result.schedule.length,6);
 assert.equal(result.schedule.at(-1).remainingPrincipalMinor,0);
 assert.equal(result.schedule.at(-1).dueDate,"2027-06-15");
});
test("loan schedule rejects missing date and excessive term",()=>{
 assert.throws(()=>buildLoanRepaymentSchedule({principalMinor:100,annualRateBps:100,termMonths:6}),{code:"INVALID_FIRST_DUE_DATE"});
 assert.throws(()=>buildLoanRepaymentSchedule({principalMinor:100,annualRateBps:100,termMonths:121,firstDueDate:"2027-01-01"}),{code:"TERMS_OUT_OF_RANGE"});
});
test("realized earnings are allocated by principal-days with exact conservation",()=>{
 const result=allocateRealizedEarnings({realizedNetEarningsMinor:101,participants:[{accountId:"a",principalMinor:1000,days:30},{accountId:"b",principalMinor:2000,days:30}]});
 assert.equal(result.totalAllocatedMinor,101);
 assert.equal(result.allocations.reduce((s,x)=>s+x.amountMinor,0),101);
 assert.deepEqual(result.allocations.map(x=>x.amountMinor),[33,68]);
 assert.ok(result.allocations.every(x=>x.classification==="realized_allocation"));
});
test("earnings allocation rejects duplicate accounts",()=>{
 assert.throws(()=>allocateRealizedEarnings({realizedNetEarningsMinor:10,participants:[{accountId:"a",principalMinor:10,days:1},{accountId:"a",principalMinor:20,days:1}]}),{code:"INVALID_ACCOUNT"});
});
