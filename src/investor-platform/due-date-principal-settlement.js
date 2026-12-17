const fail=(code,message)=>Object.assign(new Error(message),{code});
const minor=(v,n)=>{const x=typeof v==="string"&&/^\d+$/.test(v)?Number(v):v;if(!Number.isSafeInteger(x)||x<0)throw fail("INVALID_"+n.toUpperCase(),n+" must be a non-negative safe integer in minor units.");return x;};
export function buildDueDatePrincipalSettlement({loan,holds=[],asOf=new Date().toISOString()}={}){
 if(!loan||!Array.isArray(holds))throw fail("INVALID_SETTLEMENT_INPUT","A loan and hold list are required.");
 if(!["active","defaulted"].includes(loan.status))throw fail("LOAN_NOT_SETTLEABLE","Only active or defaulted loans can be settled.");
 const due=new Date(loan.agreementDueAt),now=new Date(asOf);
 if(!loan.agreementDueAt||Number.isNaN(due.getTime())||Number.isNaN(now.getTime()))throw fail("INVALID_DUE_DATE","A valid contractual due date and settlement time are required.");
 if(now<due)throw fail("NOT_YET_DUE","Principal holds cannot be applied before the contractual due date.");
 const principal=minor(loan.outstandingPrincipalMinor,"outstandingPrincipalMinor"),currency=String(loan.currency||"").toUpperCase();
 if(!/^[A-Z]{3}$/.test(currency))throw fail("INVALID_CURRENCY","Loan currency must be a three-letter currency code.");
 let held=0;
 for(const h of holds){if(h.status!=="active"||String(h.loanId)!==String(loan.id)||String(h.accountId)!==String(loan.accountId)||String(h.currency).toUpperCase()!==currency)throw fail("HOLD_OWNERSHIP_MISMATCH","Every active hold must belong to this loan, investor and currency.");held+=minor(h.heldPrincipalMinor,"heldPrincipalMinor");if(!Number.isSafeInteger(held))throw fail("AMOUNT_OUT_OF_RANGE","Total held principal exceeds the supported safe amount.");}
 if(held===0)throw fail("NO_ACTIVE_PRINCIPAL_HOLD","No active principal hold is available for due-date settlement.");
 const applied=Math.min(held,principal),released=held-applied,interest=minor(loan.outstandingInterestMinor??0,"outstandingInterestMinor");
 return Object.freeze({loanId:String(loan.id),accountId:String(loan.accountId),currency,heldPrincipalMinor:held,appliedToPrincipalMinor:applied,releasedToSavingsMinor:released,remainingPrincipalMinor:principal-applied,outstandingInterestMinor:interest,loanSettled:principal-applied===0&&interest===0,dueAt:due.toISOString(),settledAt:now.toISOString(),idempotencyKey:"due-date-settlement:"+String(loan.id),classification:"contractual_due_date_principal_hold_settlement_internal_ledger_only"});
}