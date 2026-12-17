import test from "node:test";
import assert from "node:assert/strict";
import {calculateLoanPrincipalHold,settlePrincipalHoldAtDueDate,calculateTimeBasedLoanInterest,calculateLoanInterestForPeriod,allocateLoanRepayment} from "../src/investor-platform/loan-repayment-controls.js";

test("loan principal hold reduces investable principal without debiting savings",()=>{
 const result=calculateLoanPrincipalHold({availablePrincipalMinor:100000,existingHoldsMinor:10000,outstandingLoanMinor:60000});
 assert.equal(result.newHoldMinor,60000);
 assert.equal(result.totalHeldMinor,70000);
 assert.equal(result.availableForFurtherInvestmentMinor,30000);
 assert.equal(result.status,"held_until_agreement_due_date");
 assert.equal(result.classification,"principal_encumbrance_not_cash_movement");
});

test("hold is limited to unencumbered principal",()=>{
 const result=calculateLoanPrincipalHold({availablePrincipalMinor:100000,existingHoldsMinor:80000,outstandingLoanMinor:50000});
 assert.equal(result.newHoldMinor,20000);
 assert.equal(result.availableForFurtherInvestmentMinor,0);
});

test("held principal remains reserved before the contractual due date",()=>{
 const result=settlePrincipalHoldAtDueDate({heldPrincipalMinor:60000,outstandingLoanMinor:80000,dueDate:"2027-06-30",asOfDate:"2027-06-29"});
 assert.equal(result.due,false);
 assert.equal(result.appliedToLoanMinor,0);
 assert.equal(result.heldPrincipalMinor,60000);
 assert.equal(result.remainingLoanMinor,80000);
 assert.equal(result.holdRemainsActive,true);
});

test("held principal is applied against outstanding loan at due date and surplus is released",()=>{
 const result=settlePrincipalHoldAtDueDate({heldPrincipalMinor:60000,outstandingLoanMinor:45000,dueDate:"2027-06-30",asOfDate:"2027-06-30"});
 assert.equal(result.appliedToLoanMinor,45000);
 assert.equal(result.remainingLoanMinor,0);
 assert.equal(result.releasedToSavingsMinor,15000);
 assert.equal(result.holdRemainsActive,false);
 assert.equal(result.loanSettled,true);
});

test("due-date principal application leaves any unpaid loan balance outstanding",()=>{
 const result=settlePrincipalHoldAtDueDate({heldPrincipalMinor:20000,outstandingLoanMinor:50000,dueDate:"2027-06-30",asOfDate:"2027-07-01"});
 assert.equal(result.appliedToLoanMinor,20000);
 assert.equal(result.remainingLoanMinor,30000);
 assert.equal(result.releasedToSavingsMinor,0);
});

test("loan interest is proportional to principal and elapsed days",()=>{
 const oneDay=calculateTimeBasedLoanInterest({outstandingPrincipalMinor:100000,annualRateBps:1200,elapsedDays:1});
 const doubledPrincipal=calculateTimeBasedLoanInterest({outstandingPrincipalMinor:200000,annualRateBps:1200,elapsedDays:1});
 const doubledDays=calculateTimeBasedLoanInterest({outstandingPrincipalMinor:100000,annualRateBps:1200,elapsedDays:3});
 assert.equal(oneDay.interestMinor,33);
 assert.equal(doubledPrincipal.interestMinor,66);
 assert.equal(doubledDays.interestMinor,99);
 assert.equal(oneDay.method,"simple_daily_interest_on_outstanding_principal");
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

test("loan interest is calculated from exact elapsed agreement dates",()=>{
 const result=calculateLoanInterestForPeriod({outstandingPrincipalMinor:100000,annualRateBps:1200,fromDate:"2027-01-01T00:00:00.000Z",toDate:"2027-01-11T00:00:00.000Z",dayCount:365});
 assert.equal(result.elapsedDays,10);
 assert.equal(result.interestMinor,329);
 assert.throws(()=>calculateLoanInterestForPeriod({outstandingPrincipalMinor:100000,annualRateBps:1200,fromDate:"2027-01-11",toDate:"2027-01-01"}),{code:"INVALID_INTEREST_PERIOD"});
});
