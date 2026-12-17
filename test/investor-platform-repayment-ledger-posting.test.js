import test from "node:test";
import assert from "node:assert/strict";
import {buildVerifiedRepaymentLedgerPosting} from "../src/investor-platform/repayment-ledger-posting.js";
const evidence={id:"evidence-1",loanId:"loan-1",accountId:"account-1",status:"verified",externalReference:"MPESA-123456",verifiedExternalReference:"MPESA-123456",currency:"KES",receivedAmountMinor:"7500",overpaymentConsent:false};
const loan={id:"loan-1",accountId:"account-1",currency:"KES",outstandingPrincipalMinor:"10000",outstandingInterestMinor:"1500",status:"active"};
test("recalculates current balance interest-first then principal",()=>{const r=buildVerifiedRepaymentLedgerPosting({evidence,loan});assert.equal(r.appliedToInterestMinor,1500);assert.equal(r.appliedToPrincipalMinor,6000);assert.equal(r.remainingPrincipalMinor,4000);assert.equal(r.remainingInterestMinor,0);});
test("only verified evidence can post",()=>{assert.throws(()=>buildVerifiedRepaymentLedgerPosting({evidence:{...evidence,status:"pending_reconciliation"},loan}),{code:"EVIDENCE_NOT_VERIFIED"});});
test("prevents posting an evidence record twice",()=>{assert.throws(()=>buildVerifiedRepaymentLedgerPosting({evidence:{...evidence,ledgerPostedAt:"2026-12-17T00:00:00Z"},loan}),{code:"EVIDENCE_ALREADY_POSTED"});});
test("enforces loan ownership and currency",()=>{assert.throws(()=>buildVerifiedRepaymentLedgerPosting({evidence,loan:{...loan,accountId:"other"} }),{code:"LOAN_OWNERSHIP_MISMATCH"});assert.throws(()=>buildVerifiedRepaymentLedgerPosting({evidence,loan:{...loan,currency:"USD"}}),{code:"CURRENCY_MISMATCH"});});
test("requires explicit consent for excess and credits only excess to savings",()=>{assert.throws(()=>buildVerifiedRepaymentLedgerPosting({evidence:{...evidence,receivedAmountMinor:"13000"},loan}),{code:"OVERPAYMENT_CONSENT_REQUIRED"});const r=buildVerifiedRepaymentLedgerPosting({evidence:{...evidence,receivedAmountMinor:"13000",overpaymentConsent:true},loan});assert.equal(r.appliedToLoanMinor,11500);assert.equal(r.savingsCreditMinor,1500);assert.equal(r.loanSettled,true);});
test("does not permit mismatched verified transaction references",()=>{assert.throws(()=>buildVerifiedRepaymentLedgerPosting({evidence:{...evidence,verifiedExternalReference:"OTHER-123"},loan}),{code:"REFERENCE_NOT_VERIFIED"});});

test("rejects closed loans",()=>{assert.throws(()=>buildVerifiedRepaymentLedgerPosting({evidence,loan:{...loan,status:"settled"}}),{code:"LOAN_NOT_REPAYABLE"});});
