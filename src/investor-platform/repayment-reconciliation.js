const fail=(code,message)=>Object.assign(new Error(message),{code});
const minor=(value,name,{positive=false}={})=>{if(!Number.isSafeInteger(value)||value<(positive?1:0))throw fail("INVALID_"+name.toUpperCase(),name+" must be a "+(positive?"positive":"non-negative")+" safe integer in minor currency units.");return value;};
const clean=(value,max)=>typeof value==="string"?value.trim().slice(0,max):"";

/** Prepare evidence only; this does not verify receipt or post a ledger entry. */
export function prepareRepaymentEvidenceSubmission(input={}){
 const receivedAmountMinor=minor(input.receivedAmountMinor,"receivedAmountMinor",{positive:true});
 const outstandingPrincipalMinor=minor(input.outstandingPrincipalMinor,"outstandingPrincipalMinor");
 const outstandingInterestMinor=minor(input.outstandingInterestMinor,"outstandingInterestMinor");
 const currency=clean(input.currency,3).toUpperCase();
 const externalReference=clean(input.externalReference,180);
 const evidenceReference=clean(input.evidenceReference,500);
 const idempotencyKey=clean(input.idempotencyKey,180);
 if(!/^[A-Z]{3}$/.test(currency))throw fail("INVALID_CURRENCY","A three-letter currency code is required.");
 if(externalReference.length<4)throw fail("INVALID_EXTERNAL_REFERENCE","A provider or bank transaction reference is required.");
 if(evidenceReference.length<8)throw fail("INVALID_EVIDENCE_REFERENCE","A traceable evidence reference is required.");
 if(idempotencyKey.length<8)throw fail("INVALID_IDEMPOTENCY_KEY","An idempotency key of at least eight characters is required.");
 if(typeof input.overpaymentToSavingsConsent!=="boolean")throw fail("INVALID_OVERPAYMENT_CONSENT","Explicit overpayment-to-savings consent must be recorded.");
 const totalDue=outstandingPrincipalMinor+outstandingInterestMinor;
 if(!Number.isSafeInteger(totalDue)||totalDue<=0)throw fail("NO_OUTSTANDING_DEBT","There is no outstanding debt to reconcile.");
 const excess=Math.max(0,receivedAmountMinor-totalDue);
 if(excess&&!input.overpaymentToSavingsConsent)throw fail("OVERPAYMENT_CONSENT_REQUIRED","The payment exceeds outstanding debt; explicit consent is required before the excess can be credited to savings.");
 const applied=Math.min(receivedAmountMinor,totalDue);
 const interest=Math.min(applied,outstandingInterestMinor);
 const principal=applied-interest;
 return Object.freeze({receivedAmountMinor,currency,externalReference,evidenceReference,idempotencyKey,appliedToLoanMinor:applied,appliedToInterestMinor:interest,appliedToPrincipalMinor:principal,savingsCreditMinor:excess,remainingInterestMinor:outstandingInterestMinor-interest,remainingPrincipalMinor:outstandingPrincipalMinor-principal,overpaymentConsentCaptured:Boolean(excess&&input.overpaymentToSavingsConsent),status:"pending_reconciliation",classification:"repayment_evidence_only_not_verified_funds_or_ledger_posting"});
}

/** Reviewer decision only; a verified result requires a separate ledger-posting action. */
export function decideRepaymentReconciliation({submission,decision,reviewerAccountId,verifiedExternalReference}={}){
 if(!submission||submission.status!=="pending_reconciliation")throw fail("SUBMISSION_NOT_REVIEWABLE","Only pending repayment evidence can be reviewed.");
 if(!["verified","rejected","information_requested"].includes(decision))throw fail("INVALID_RECONCILIATION_DECISION","Unsupported reconciliation decision.");
 const reviewer=clean(reviewerAccountId,128);
 if(reviewer.length<3)throw fail("REVIEWER_REQUIRED","A reviewer identity is required.");
 if(decision==="verified"&&clean(verifiedExternalReference,180)!==submission.externalReference)throw fail("REFERENCE_MISMATCH","Verified transaction reference must exactly match the submitted reference.");
 return Object.freeze({status:decision,reviewerAccountId:reviewer,ledgerPostingEligible:decision==="verified",moneyMovementPerformed:false,classification:decision==="verified"?"verified_evidence_ledger_posting_requires_separate_atomic_approval":"review_decision_without_ledger_posting"});
}
