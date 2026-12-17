import {settlePrincipalHoldAtDueDate} from "./loan-repayment-controls.js";

const fail=(code,message)=>Object.assign(new Error(message),{code});
const safeMinor=(value,name)=>{const n=typeof value==="string"&&/^\d+$/.test(value)?Number(value):value;if(!Number.isSafeInteger(n)||n<0)throw fail("INVALID_"+name.toUpperCase(),name+" must be a non-negative safe integer in minor units.");return n;};
const isoDay=(value,name)=>{const d=new Date(value);if(!value||Number.isNaN(d.getTime()))throw fail("INVALID_"+name.toUpperCase(),name+" must be a valid date.");return d.toISOString().slice(0,10);};

/** Read-only view of contractual principal-hold settlement at or after due date. */
export function buildDueDateSettlementPreview({loans=[],asOf=new Date().toISOString()}={}){
 if(!Array.isArray(loans))throw fail("INVALID_LOANS","Loans must be an array.");
 const asOfDate=isoDay(asOf,"asOf");
 return Object.freeze(loans.map(row=>{
  const dueDate=isoDay(row.agreementDueAt,"agreementDueAt");
  const heldPrincipalMinor=safeMinor(row.heldPrincipalMinor??0,"heldPrincipalMinor");
  const outstandingPrincipalMinor=safeMinor(row.outstandingPrincipalMinor,"outstandingPrincipalMinor");
  const outstandingInterestMinor=safeMinor(row.outstandingInterestMinor??0,"outstandingInterestMinor");
  const preview=settlePrincipalHoldAtDueDate({heldPrincipalMinor,outstandingLoanMinor:outstandingPrincipalMinor,dueDate,asOfDate});
  return Object.freeze({
   loanId:String(row.loanId),accountId:String(row.accountId),currency:String(row.currency).toUpperCase(),
   agreementDueAt:new Date(row.agreementDueAt).toISOString(),
   status:row.status,heldPrincipalMinor,outstandingPrincipalMinor,outstandingInterestMinor,
   due:preview.due,principalApplicationPreviewMinor:preview.appliedToLoanMinor,
   remainingPrincipalAfterPreviewMinor:preview.remainingLoanMinor,
   potentialReleaseToSavingsMinor:preview.releasedToSavingsMinor,
   remainingInterestMinor:outstandingInterestMinor,
   loanWouldBeSettled:preview.loanSettled===true&&outstandingInterestMinor===0,
   holdWouldRemainActive:preview.holdRemainsActive,
   classification:"read_only_due_date_settlement_preview_no_ledger_posting_or_money_movement"
  });
 }));
}
