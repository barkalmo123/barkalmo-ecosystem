import test from "node:test";
import assert from "node:assert/strict";
import {buildRealizedEarningsAllocation} from "../src/investor-platform/realized-earnings-allocation.js";

const period={periodStart:"2027-01-01T00:00:00.000Z",periodEnd:"2027-02-01T00:00:00.000Z",currency:"KES",distributionShareBps:5000};
const repayments=[{id:"r1",recordedAt:"2027-01-10T00:00:00.000Z",appliedToInterestMinor:1000,currency:"KES"}];
const investments=[
 {accountId:"a",principalMinor:10000,currency:"KES",verificationStatus:"verified",verifiedAt:"2027-01-01T00:00:00.000Z"},
 {accountId:"b",principalMinor:10000,currency:"KES",verificationStatus:"verified",verifiedAt:"2027-01-16T00:00:00.000Z"},
 {accountId:"c",principalMinor:50000,currency:"KES",verificationStatus:"pending",createdAt:"2027-01-01T00:00:00.000Z"}
];
test("allocates only verified realized interest by verified principal-days and conserves minor units",()=>{
 const result=buildRealizedEarningsAllocation({...period,repayments,investments});
 assert.equal(result.grossRealizedInterestMinor,1000);
 assert.equal(result.distributableMinor,500);
 assert.equal(result.totalAllocatedMinor,500);
 assert.deepEqual(result.allocations.map(x=>x.accountId),["a","b"]);
 assert.ok(result.allocations.every(x=>x.classification==="realized_interest_allocation"));
 assert.equal(result.externalMoneyMovement,false);
});
test("rejects duplicate repayment sources and periods outside batch window",()=>{
 assert.throws(()=>buildRealizedEarningsAllocation({...period,repayments:[...repayments,...repayments],investments}),{code:"INVALID_REALIZED_SOURCE"});
 assert.throws(()=>buildRealizedEarningsAllocation({...period,repayments:[{...repayments[0],recordedAt:"2026-12-01T00:00:00Z"}],investments}),{code:"INVALID_REALIZED_SOURCE"});
});
test("rejects invalid share and no eligible principal",()=>{
 assert.throws(()=>buildRealizedEarningsAllocation({...period,distributionShareBps:10001,repayments,investments}),{code:"SHARE_OUT_OF_RANGE"});
 assert.throws(()=>buildRealizedEarningsAllocation({...period,repayments,investments:[]}),{code:"MISSING_EARNINGS_INPUTS"});
});
