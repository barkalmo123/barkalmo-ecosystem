const fail=(code,message)=>Object.assign(new Error(message),{code});
const minor=(v,name)=>{const n=typeof v==="string"&&/^\d+$/.test(v)?Number(v):v;if(!Number.isSafeInteger(n)||n<0)throw fail("INVALID_"+name.toUpperCase(),name+" must be a non-negative safe integer in minor units.");return n;};

/** Recalculate allocation from current locked loan balances, not the stale submission preview. */
export function buildVerifiedRepaymentLedgerPosting({evidence,loan}={}){
 if(!evidence||evidence.status!=="verified")throw fail("EVIDENCE_NOT_VERIFIED","Only independently verified repayment evidence can be posted.");
 if(evidence.ledgerPostedAt)throw fail("EVIDENCE_ALREADY_POSTED","This evidence has already been posted to the ledger.");
 if(!["active","defaulted"].includes(loan?.status))throw fail("LOAN_NOT_REPAYABLE","Only active or defaulted loans can receive repayment ledger postings.");
 if(String(evidence.loanId)!==String(loan?.id)||String(evidence.accountId)!==String(loan?.accountId))throw fail("LOAN_OWNERSHIP_MISMATCH","Repayment evidence and loan ownership do not match.");
 const externalReference=String(evidence.externalReference||"").trim();
 if(!externalReference||externalReference!==String(evidence.verifiedExternalReference||"").trim())throw fail("REFERENCE_NOT_VERIFIED","The external transaction reference is not verified.");
 const currency=String(evidence.currency||"").toUpperCase();
 if(!/^[A-Z]{3}$/.test(currency)||currency!==String(loan.currency||"").toUpperCase())throw fail("CURRENCY_MISMATCH","Evidence and loan currencies must match.");
 const received=minor(evidence.receivedAmountMinor,"receivedAmountMinor");
 const principal=minor(loan.outstandingPrincipalMinor,"outstandingPrincipalMinor");
 const interest=minor(loan.outstandingInterestMinor,"outstandingInterestMinor");
 if(received===0||principal+interest===0)throw fail("NO_OUTSTANDING_DEBT","No positive repayment amount or outstanding debt is available.");
 const totalDue=principal+interest;
 if(!Number.isSafeInteger(totalDue))throw fail("AMOUNT_OUT_OF_RANGE","Outstanding debt exceeds the supported safe amount.");
 const excess=Math.max(0,received-totalDue);
 if(excess&&!evidence.overpaymentConsent)throw fail("OVERPAYMENT_CONSENT_REQUIRED","Explicit investor consent is required to credit excess to savings.");
 const applied=Math.min(received,totalDue);
 const appliedInterest=Math.min(applied,interest);
 const appliedPrincipal=applied-appliedInterest;
 return Object.freeze({
  receivedAmountMinor:received,appliedToLoanMinor:applied,
  appliedToInterestMinor:appliedInterest,appliedToPrincipalMinor:appliedPrincipal,
  savingsCreditMinor:excess,remainingInterestMinor:interest-appliedInterest,
  remainingPrincipalMinor:principal-appliedPrincipal,
  loanSettled:interest-appliedInterest===0&&principal-appliedPrincipal===0,
  overpaymentConsentCaptured:Boolean(excess&&evidence.overpaymentConsent),
  idempotencyKey:"evidence:"+String(evidence.id),
  classification:"verified_repayment_ledger_posting_instruction_no_external_money_movement"
 });
}
