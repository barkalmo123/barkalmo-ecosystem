import test from "node:test";
import assert from "node:assert/strict";
import {buildDueDateSettlementPreview} from "../src/investor-platform/due-date-settlement-preview.js";

test("before agreement due date the entire principal hold remains reserved",()=>{
 const [r]=buildDueDateSettlementPreview({asOf:"2026-12-17T10:00:00Z",loans:[{loanId:"loan-1",accountId:"acct-1",currency:"KES",agreementDueAt:"2026-12-20T10:00:00Z",status:"active",heldPrincipalMinor:"12000",outstandingPrincipalMinor:"9000",outstandingInterestMinor:"400"}]});
 assert.equal(r.due,false);assert.equal(r.principalApplicationPreviewMinor,0);assert.equal(r.potentialReleaseToSavingsMinor,0);assert.equal(r.holdWouldRemainActive,true);
});

test("at due date preview applies only outstanding principal and shows excess release",()=>{
 const [r]=buildDueDateSettlementPreview({asOf:"2026-12-20T10:00:00Z",loans:[{loanId:"loan-2",accountId:"acct-2",currency:"KES",agreementDueAt:"2026-12-20T00:00:00Z",status:"active",heldPrincipalMinor:"12000",outstandingPrincipalMinor:"9000",outstandingInterestMinor:"400"}]});
 assert.equal(r.due,true);assert.equal(r.principalApplicationPreviewMinor,9000);assert.equal(r.remainingPrincipalAfterPreviewMinor,0);assert.equal(r.potentialReleaseToSavingsMinor,3000);assert.equal(r.remainingInterestMinor,400);assert.equal(r.loanWouldBeSettled,false);assert.equal(r.classification,"read_only_due_date_settlement_preview_no_ledger_posting_or_money_movement");
});

test("a partial hold leaves a principal balance after due date",()=>{
 const [r]=buildDueDateSettlementPreview({asOf:"2026-12-22T00:00:00Z",loans:[{loanId:"loan-3",accountId:"acct-3",currency:"KES",agreementDueAt:"2026-12-20T00:00:00Z",status:"defaulted",heldPrincipalMinor:2500,outstandingPrincipalMinor:8000,outstandingInterestMinor:0}]});
 assert.equal(r.principalApplicationPreviewMinor,2500);assert.equal(r.remainingPrincipalAfterPreviewMinor,5500);assert.equal(r.potentialReleaseToSavingsMinor,0);
});

test("invalid dates and unsafe amounts fail closed",()=>{
 assert.throws(()=>buildDueDateSettlementPreview({loans:[{loanId:"x",accountId:"a",currency:"KES",agreementDueAt:"bad",heldPrincipalMinor:0,outstandingPrincipalMinor:1}]}),{code:"INVALID_AGREEMENTDUEAT"});
 assert.throws(()=>buildDueDateSettlementPreview({loans:[{loanId:"x",accountId:"a",currency:"KES",agreementDueAt:"2026-12-20",heldPrincipalMinor:"9007199254740992",outstandingPrincipalMinor:1}]}),{code:"INVALID_HELDPRINCIPALMINOR"});
});
