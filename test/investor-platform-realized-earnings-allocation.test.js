import test from "node:test";
import assert from "node:assert/strict";
import {buildRealizedEarningsAllocation} from "../src/investor-platform/realized-earnings-allocation.js";

const period={periodStart:"2027-01-01T00:00:00.000Z",periodEnd:"2027-02-01T00:00:00.000Z",currency:"KES",distributionShareBps:5000};
const investments=[
 {accountId:"a",principalMinor:10000,currency:"KES",verificationStatus:"verified",verifiedAt:"2027-01-01T00:00:00.000Z"},
 {accountId:"b",principalMinor:10000,currency:"KES",verificationStatus:"verified",verifiedAt:"2027-01-16T00:00:00.000Z"},
 {accountId:"c",principalMinor:50000,currency:"KES",verificationStatus:"pending",createdAt:"2027-01-01T00:00:00.000Z"}
];
test("allocates each repayment only among principal verified before that repayment",()=>{
 const result=buildRealizedEarningsAllocation({...period,repayments:[{id:"r1",recordedAt:"2027-01-10T00:00:00.000Z",appliedToInterestMinor:1000,currency:"KES"}],investments});
 assert.equal(result.grossRealizedInterestMinor,1000);
 assert.equal(result.distributableMinor,500);
 assert.equal(result.totalAllocatedMinor,500);
 assert.deepEqual(result.allocations.map(x=>x.accountId),["a"]);
 assert.equal(result.allocations[0].amountMinor,500);
 assert.equal(result.externalMoneyMovement,false);
});
test("later contributions participate only in repayments realized after verification",()=>{
 const result=buildRealizedEarningsAllocation({...period,repayments:[
  {id:"r1",recordedAt:"2027-01-10T00:00:00.000Z",appliedToInterestMinor:1000,currency:"KES"},
  {id:"r2",recordedAt:"2027-01-25T00:00:00.000Z",appliedToInterestMinor:1000,currency:"KES"}
 ],investments});
 assert.equal(result.distributableMinor,1000);
 assert.equal(result.totalAllocatedMinor,1000);
 const amounts=Object.fromEntries(result.allocations.map(x=>[x.accountId,x.amountMinor]));
 assert.equal(amounts.a,864);
 assert.equal(amounts.b,136);
 assert.equal(amounts.c,undefined);
});
test("carries fractional basis points across sources and conserves minor units",()=>{
 const result=buildRealizedEarningsAllocation({...period,distributionShareBps:3333,repayments:[
  {id:"r1",recordedAt:"2027-01-10T00:00:00.000Z",appliedToInterestMinor:1,currency:"KES"},
  {id:"r2",recordedAt:"2027-01-25T00:00:00.000Z",appliedToInterestMinor:2,currency:"KES"}
 ],investments});
 assert.equal(result.distributableMinor,0);
 assert.equal(result.totalAllocatedMinor,0);
 assert.equal(result.grossRealizedInterestMinor,3);
});
test("rejects duplicate repayment sources and periods outside batch window",()=>{
 const source={id:"r1",recordedAt:"2027-01-10T00:00:00.000Z",appliedToInterestMinor:1000,currency:"KES"};
 assert.throws(()=>buildRealizedEarningsAllocation({...period,repayments:[source,source],investments}),{code:"INVALID_REALIZED_SOURCE"});
 assert.throws(()=>buildRealizedEarningsAllocation({...period,repayments:[{...source,recordedAt:"2026-12-01T00:00:00Z"}],investments}),{code:"INVALID_REALIZED_SOURCE"});
});
test("rejects invalid share and a repayment with no eligible verified principal",()=>{
 const source={id:"r1",recordedAt:"2027-01-10T00:00:00.000Z",appliedToInterestMinor:1000,currency:"KES"};
 assert.throws(()=>buildRealizedEarningsAllocation({...period,distributionShareBps:10001,repayments:[source],investments}),{code:"SHARE_OUT_OF_RANGE"});
 assert.throws(()=>buildRealizedEarningsAllocation({...period,repayments:[source],investments:[]}),{code:"MISSING_EARNINGS_INPUTS"});
 assert.throws(()=>buildRealizedEarningsAllocation({...period,repayments:[source],investments:[{...investments[1]}]}),{code:"NO_ELIGIBLE_PRINCIPAL_FOR_SOURCE"});
});
