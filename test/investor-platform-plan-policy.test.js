import test from "node:test";
import assert from "node:assert/strict";
import {validateInvestorPlanPolicy,evaluateWithdrawalEligibility} from "../src/investor-platform/investor-plan-policy.js";

const policy=overrides=>({planId:"flexible-kes",currency:"KES",minimumContributionMinor:1000,maximumContributionMinor:1000000,annualRateBps:900,minimumTermDays:30,withdrawalNoticeDays:7,maximumWithdrawalPerRequestMinor:100000,maximumWithdrawalsPerWindow:2,withdrawalWindowDays:30,withdrawalsEnabled:true,version:2,status:"active",...overrides});

test("validates and freezes a versioned investor plan policy",()=>{
 const p=validateInvestorPlanPolicy(policy());
 assert.equal(p.status,"active");assert.equal(p.version,2);assert.ok(Object.isFrozen(p));
});
test("rejects invalid currency, rates and inverted contribution limits",()=>{
 assert.throws(()=>validateInvestorPlanPolicy(policy({currency:"KESX"})),{code:"INVALID_CURRENCY"});
 assert.throws(()=>validateInvestorPlanPolicy(policy({annualRateBps:100001})),{code:"INVALID_ANNUALRATEBPS"});
 assert.throws(()=>validateInvestorPlanPolicy(policy({minimumContributionMinor:2000000})),{code:"INVALID_MAXIMUMCONTRIBUTIONMINOR"});
});
test("eligible withdrawal is a decision only and explicitly moves no funds",()=>{
 const result=evaluateWithdrawalEligibility({requestedMinor:20000,availableMinor:50000,policy:policy(),contributionStartedAt:"2027-01-01T00:00:00Z",requestedAt:"2027-02-15T00:00:00Z",withdrawalsInWindow:0,amountWithdrawnInWindowMinor:0});
 assert.equal(result.eligible,true);assert.equal(result.fundsMoved,false);assert.equal(result.classification,"eligibility_only");
});
test("withdrawal is blocked when disabled, locked, over limit or unavailable",()=>{
 const result=evaluateWithdrawalEligibility({requestedMinor:200000,availableMinor:1000,policy:policy({withdrawalsEnabled:false}),contributionStartedAt:"2027-02-01T00:00:00Z",requestedAt:"2027-02-05T00:00:00Z",withdrawalsInWindow:2});
 assert.equal(result.eligible,false);
 assert.ok(result.blockers.includes("WITHDRAWALS_DISABLED"));
 assert.ok(result.blockers.includes("INSUFFICIENT_AVAILABLE_BALANCE"));
 assert.ok(result.blockers.includes("PER_REQUEST_LIMIT_EXCEEDED"));
 assert.ok(result.blockers.includes("MINIMUM_TERM_NOT_MET"));
 assert.ok(result.blockers.includes("WITHDRAWAL_FREQUENCY_LIMIT"));
});
test("withdrawal notice and rolling-window limits are evaluated independently",()=>{
 const result=evaluateWithdrawalEligibility({requestedMinor:5000,availableMinor:50000,policy:policy({maximumWithdrawalPerWindowMinor:100000,withdrawalCooldownDays:7}),contributionStartedAt:"2027-01-01T00:00:00Z",requestedAt:"2027-03-01T00:00:00Z",lastWithdrawalAt:"2027-02-27T00:00:00Z",withdrawalsInWindow:0,amountWithdrawnInWindowMinor:99000});
 assert.ok(result.blockers.includes("WITHDRAWAL_COOLDOWN"));
 assert.ok(result.blockers.includes("WITHDRAWAL_WINDOW_AMOUNT_LIMIT"));
});

test("validates versioned loan-to-investment percentage and borrower minimums",()=>{
 const p=validateInvestorPlanPolicy(policy({loanToInvestmentBps:7500,minimumQualifyingInvestmentMinor:25000,minimumInvestorDays:60}));
 assert.equal(p.loanToInvestmentBps,7500);
 assert.equal(p.minimumQualifyingInvestmentMinor,25000);
 assert.equal(p.minimumInvestorDays,60);
 assert.throws(()=>validateInvestorPlanPolicy(policy({loanToInvestmentBps:50001})),{code:"INVALID_LOANTOINVESTMENTBPS"});
});

test("validates Super Admin loan interest rate and day-count basis",()=>{
 const p=validateInvestorPlanPolicy(policy({loanAnnualRateBps:1250,loanDayCount:360}));
 assert.equal(p.loanAnnualRateBps,1250);
 assert.equal(p.loanDayCount,360);
 assert.throws(()=>validateInvestorPlanPolicy(policy({loanAnnualRateBps:100001})),{code:"INVALID_LOANANNUALRATEBPS"});
 assert.throws(()=>validateInvestorPlanPolicy(policy({loanDayCount:0})),{code:"INVALID_LOANDAYCOUNT"});
});
