import test from "node:test";
import assert from "node:assert/strict";
import {evaluateInvestorBorrowingEligibility,calculateInvestorLoanLimit} from "../src/investor-platform/borrower-eligibility.js";
import {validateInvestorPlanPolicy} from "../src/investor-platform/investor-plan-policy.js";

const base={
 requestedLoanMinor:50000,
 qualifyingInvestedPrincipalMinor:100000,
 investorStatus:"verified",
 investmentStatus:"active",
 investmentVerified:true,
 loanToInvestmentBps:7500,
 minimumInvestmentMinor:10000,
 minimumInvestorDays:30,
 investorSince:"2027-01-01T00:00:00Z",
 assessedAt:"2027-03-15T00:00:00Z"
};

test("verified active investors qualify only up to the configured principal percentage",()=>{
 const result=evaluateInvestorBorrowingEligibility(base);
 assert.equal(result.eligible,true);
 assert.equal(result.maximumLoanMinor,75000);
 assert.equal(result.loanApproved,false);
 assert.equal(result.fundsDisbursed,false);
 assert.equal(result.projectedAccrualsIncluded,false);
});
test("non-investors and unverified investments cannot borrow",()=>{
 const result=evaluateInvestorBorrowingEligibility({...base,investorStatus:"pending",investmentVerified:false});
 assert.equal(result.eligible,false);
 assert.ok(result.blockers.includes("INVESTOR_NOT_VERIFIED"));
 assert.ok(result.blockers.includes("INVESTMENT_NOT_VERIFIED"));
});
test("requested borrowing above the invested-principal percentage is blocked",()=>{
 const result=evaluateInvestorBorrowingEligibility({...base,requestedLoanMinor:75001});
 assert.ok(result.blockers.includes("LOAN_TO_INVESTMENT_LIMIT_EXCEEDED"));
});
test("projected earnings cannot be supplied as qualifying principal",()=>{
 const result=evaluateInvestorBorrowingEligibility({...base,qualifyingInvestedPrincipalMinor:9000,minimumInvestmentMinor:10000});
 assert.ok(result.blockers.includes("MINIMUM_INVESTMENT_NOT_MET"));
});
test("minimum investor tenure is enforced",()=>{
 const result=evaluateInvestorBorrowingEligibility({...base,investorSince:"2027-03-01T00:00:00Z"});
 assert.ok(result.blockers.includes("MINIMUM_INVESTOR_TENURE_NOT_MET"));
});
test("invalid percentages and statuses are rejected",()=>{
 assert.throws(()=>evaluateInvestorBorrowingEligibility({...base,loanToInvestmentBps:0}),{code:"INVALID_LOANTOINVESTMENTBPS"});
 assert.throws(()=>evaluateInvestorBorrowingEligibility({...base,investmentStatus:"pending"}),{code:"INVALID_INVESTMENT_STATUS"});
});

test("versioned plan policy controls the borrowing percentage and minimum investment",()=>{
 const policy=validateInvestorPlanPolicy({planId:"investor-credit",currency:"KES",minimumContributionMinor:1000,maximumContributionMinor:1000000,loanToInvestmentBps:6000,minimumQualifyingInvestmentMinor:20000,minimumInvestorDays:45,status:"active"});
 const result=evaluateInvestorBorrowingEligibility({...base,requestedLoanMinor:60000,policy});
 assert.equal(result.maximumLoanMinor,60000);
 assert.equal(result.eligible,true);
 assert.equal(result.loanToInvestmentBps,6000);
});

test("Super Admin formula applies percentage, minimum and maximum caps",()=>{const r=calculateInvestorLoanLimit({qualifyingInvestedPrincipalMinor:200000,loanLimitFormula:{type:"investment_percentage",percentageBps:8000,minimumLoanMinor:10000,maximumLoanMinor:120000}});assert.equal(r.percentageLimitMinor,160000);assert.equal(r.effectiveLoanLimitMinor,120000);});
test("formula minimum blocks a below-minimum calculated cap",()=>{const r=calculateInvestorLoanLimit({qualifyingInvestedPrincipalMinor:5000,loanLimitFormula:{type:"investment_percentage",percentageBps:5000,minimumLoanMinor:5000,maximumLoanMinor:100000}});assert.equal(r.effectiveLoanLimitMinor,0);});
test("plan policy validates the Super Admin formula",()=>{const p=validateInvestorPlanPolicy({planId:"credit",currency:"KES",minimumContributionMinor:1000,maximumContributionMinor:1000000,loanLimitFormula:{type:"investment_percentage",percentageBps:6500,minimumLoanMinor:5000,maximumLoanMinor:250000},status:"active"});assert.equal(p.loanLimitFormula.percentageBps,6500);assert.equal(p.loanLimitFormula.maximumLoanMinor,250000);});
