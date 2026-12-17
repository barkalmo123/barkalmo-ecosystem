import test from "node:test";
import assert from "node:assert/strict";
import {calculateLoanPrincipalHold,allocateLoanRepayment} from "../src/investor-platform/loan-repayment-controls.js";

test("loan principal hold reduces investable principal without debiting savings",()=>{
 const result=calculateLoanPrincipalHold({availablePrincipalMinor:100000,existingHoldsMinor:10000,outstandingLoanMinor:60000});
 assert.equal(result.newHoldMinor,60000);
 assert.equal(result.totalHeldMinor,70000);
 assert.equal(result.availableForFurtherInvestmentMinor,30000);
 assert.equal(result.classification,"principal_encumbrance_not_cash_movement");
});

test("hold is limited to unencumbered principal",()=>{
 const result=calculateLoanPrincipalHold({availablePrincipalMinor:100000,existingHoldsMinor:80000,outstandingLoanMinor:50000});
 assert.equal(result.newHoldMinor,20000);
 assert.equal(result.availableForFurtherInvestmentMinor,0);
});

test("repayment fully settles loan and makes hold release eligible",()=>{
 const result=allocateLoanRepayment({receivedAmountMinor:50000,outstandingAmountMinor:50000});
 assert.equal(result.remainingLoanMinor,0);
 assert.equal(result.loanSettled,true);
 assert.equal(result.principalHoldReleaseEligible,true);
 assert.equal(result.savingsCreditMinor,0);
});

test("overpayment is rejected without explicit savings-credit consent",()=>{
 assert.throws(()=>allocateLoanRepayment({receivedAmountMinor:60000,outstandingAmountMinor:50000}),{code:"OVERPAYMENT_CONSENT_REQUIRED"});
});

test("consented overpayment settles debt first and credits only excess to savings",()=>{
 const result=allocateLoanRepayment({receivedAmountMinor:60000,outstandingAmountMinor:50000,overpaymentToSavingsConsent:true});
 assert.equal(result.appliedToLoanMinor,50000);
 assert.equal(result.savingsCreditMinor,10000);
 assert.equal(result.remainingLoanMinor,0);
 assert.equal(result.overpaymentConsentCaptured,true);
});

test("partial repayment does not release principal hold",()=>{
 const result=allocateLoanRepayment({receivedAmountMinor:20000,outstandingAmountMinor:50000});
 assert.equal(result.remainingLoanMinor,30000);
 assert.equal(result.principalHoldReleaseEligible,false);
});
