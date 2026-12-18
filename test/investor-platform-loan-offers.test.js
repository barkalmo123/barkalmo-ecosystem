import test from "node:test";
import assert from "node:assert/strict";
import {prepareInvestorLoanOffer,decideInvestorLoanOffer} from "../src/investor-platform/loan-offers.js";

const application={id:"11111111-1111-4111-8111-111111111111",accountId:"investor-1",requestedAmountMinor:100000,loanLimitMinor:120000,currency:"KES",termDays:90,status:"accepted_for_credit_review"};

test("prepares a versioned offer with simple time-based interest and a maturity schedule",()=>{
 const result=prepareInvestorLoanOffer({application,amountMinor:80000,currency:"KES",annualInterestRateBps:1200,dayCountBasis:360,termDays:90,feeMinor:500,expiresAt:"2027-01-10T00:00:00.000Z",issuedAt:"2027-01-01T00:00:00.000Z"});
 assert.equal(result.accepted,true);
 assert.equal(result.offer.totalInterestMinor,2400);
 assert.equal(result.offer.totalRepayableMinor,82900);
 assert.equal(result.offer.installments[0].principalDueMinor,80000);
 assert.equal(result.offer.installments[0].interestDueMinor,2400);\n assert.equal(result.offer.installments[0].feeDueMinor,500);\n assert.equal(result.offer.installments[0].totalDueMinor,82900);
 assert.equal(result.moneyMovementPerformed,false);
});

test("rejects offers beyond the approved request or loan limit",()=>{
 const result=prepareInvestorLoanOffer({application,amountMinor:100001,currency:"KES",annualInterestRateBps:1200,termDays:90,expiresAt:"2027-01-10T00:00:00.000Z",issuedAt:"2027-01-01T00:00:00.000Z"});
 assert.equal(result.code,"INVALID_OFFER_AMOUNT");
});

test("requires a schedule to reconcile exactly to principal and time-based interest",()=>{
 const result=prepareInvestorLoanOffer({application,amountMinor:80000,currency:"KES",annualInterestRateBps:1200,dayCountBasis:360,termDays:90,expiresAt:"2027-01-10T00:00:00.000Z",issuedAt:"2027-01-01T00:00:00.000Z",installments:[{dueAt:"2027-02-01T00:00:00.000Z",principalDueMinor:40000,interestDueMinor:1000},{dueAt:"2027-04-01T00:00:00.000Z",principalDueMinor:40000,interestDueMinor:1400}]});
 assert.equal(result.accepted,true);
 assert.equal(result.offer.installments.length,2);
 const bad=prepareInvestorLoanOffer({application,amountMinor:80000,currency:"KES",annualInterestRateBps:1200,dayCountBasis:360,termDays:90,expiresAt:"2027-01-10T00:00:00.000Z",issuedAt:"2027-01-01T00:00:00.000Z",installments:[{dueAt:"2027-02-01T00:00:00.000Z",principalDueMinor:80000,interestDueMinor:1}]});
 assert.equal(bad.code,"REPAYMENT_SCHEDULE_TOTAL_MISMATCH");
});

test("only the intended investor can accept an unexpired offer",()=>{
 const prepared=prepareInvestorLoanOffer({application,amountMinor:80000,currency:"KES",annualInterestRateBps:1200,termDays:90,expiresAt:"2027-01-10T00:00:00.000Z",issuedAt:"2027-01-01T00:00:00.000Z"});
 const wrong=decideInvestorLoanOffer({offer:prepared.offer,accountId:"other",decision:"accept",now:"2027-01-02T00:00:00.000Z"});
 assert.equal(wrong.code,"LOAN_OFFER_ACCOUNT_MISMATCH");
 const accepted=decideInvestorLoanOffer({offer:prepared.offer,accountId:"investor-1",decision:"accept",now:"2027-01-02T00:00:00.000Z"});
 assert.equal(accepted.offer.status,"accepted");
 assert.equal(accepted.agreementCreated,false);\n assert.equal(accepted.agreementEligible,true);\n assert.equal(accepted.eligibleForDisbursement,false);
 assert.equal(accepted.disbursementAuthorized,false);
 assert.equal(accepted.moneyMovementPerformed,false);
});

test("expired and already-decided offers cannot be accepted twice",()=>{
 const prepared=prepareInvestorLoanOffer({application,amountMinor:80000,currency:"KES",annualInterestRateBps:1200,termDays:90,expiresAt:"2027-01-02T00:00:00.000Z",issuedAt:"2027-01-01T00:00:00.000Z"});
 assert.equal(decideInvestorLoanOffer({offer:prepared.offer,accountId:"investor-1",decision:"accept",now:"2027-01-03T00:00:00.000Z"}).code,"LOAN_OFFER_EXPIRED");
 const accepted=decideInvestorLoanOffer({offer:prepared.offer,accountId:"investor-1",decision:"accept",now:"2027-01-01T12:00:00.000Z"});
 assert.equal(decideInvestorLoanOffer({offer:accepted.offer,accountId:"investor-1",decision:"accept",now:"2027-01-01T13:00:00.000Z"}).code,"LOAN_OFFER_NOT_PENDING");
});
