const fail=(code,message)=>Object.assign(new Error(message),{code});
const amount=(v,name)=>{if(!Number.isSafeInteger(v)||v<0)throw fail("INVALID_"+name.toUpperCase(),name+" must be a non-negative safe integer in minor currency units.");return v;};

/**
 * Reserves available verified savings principal against an active loan.
 * A hold is an encumbrance, not a withdrawal, repayment or second investment.
 * It is released only when the linked loan is fully settled.
 */
export function calculateLoanPrincipalHold({availablePrincipalMinor,outstandingLoanMinor,existingHoldsMinor=0}={}){
 const available=amount(availablePrincipalMinor,"availablePrincipalMinor");
 const outstanding=amount(outstandingLoanMinor,"outstandingLoanMinor");
 const held=amount(existingHoldsMinor,"existingHoldsMinor");
 if(held>available)throw fail("HOLDS_EXCEED_PRINCIPAL","Existing active holds cannot exceed verified available principal.");
 const unencumbered=available-held;
 const holdMinor=Math.min(unencumbered,outstanding);
 return Object.freeze({
  verifiedPrincipalMinor:available,
  existingHoldsMinor:held,
  newHoldMinor:holdMinor,
  totalHeldMinor:held+holdMinor,
  availableForFurtherInvestmentMinor:unencumbered-holdMinor,
  loanOutstandingMinor:outstanding,
  status:holdMinor===0?"no_hold_required":"held_until_loan_settlement",
  classification:"principal_encumbrance_not_cash_movement"
 });
}

/**
 * Allocates a received repayment to the outstanding loan first.
 * Excess is rejected unless the borrower explicitly opts to move it to savings.
 * With consent, only the due amount settles the loan and the excess is a
 * separately identified savings credit; it is never silently retained.
 */
export function allocateLoanRepayment({receivedAmountMinor,outstandingAmountMinor,overpaymentToSavingsConsent=false}={}){
 const received=amount(receivedAmountMinor,"receivedAmountMinor");
 const outstanding=amount(outstandingAmountMinor,"outstandingAmountMinor");
 if(received===0)throw fail("EMPTY_REPAYMENT","A positive repayment amount is required.");
 if(!Number.isSafeInteger(outstanding)||outstanding<=0)throw fail("INVALID_OUTSTANDING_AMOUNT","Outstanding loan amount must be a positive safe integer.");
 if(typeof overpaymentToSavingsConsent!=="boolean")throw fail("INVALID_OVERPAYMENT_CONSENT","Overpayment consent must be an explicit boolean.");
 const excess=Math.max(0,received-outstanding);
 if(excess>0&&!overpaymentToSavingsConsent)throw fail("OVERPAYMENT_CONSENT_REQUIRED","The payment exceeds the outstanding amount. Explicit consent is required to credit the excess to savings.");
 const appliedToLoanMinor=Math.min(received,outstanding);
 const savingsCreditMinor=excess>0?excess:0;
 const remainingLoanMinor=outstanding-appliedToLoanMinor;
 return Object.freeze({
  receivedAmountMinor:received,
  appliedToLoanMinor,
  savingsCreditMinor,
  remainingLoanMinor,
  loanSettled:remainingLoanMinor===0,
  principalHoldReleaseEligible:remainingLoanMinor===0,
  overpaymentConsentCaptured:excess>0&&overpaymentToSavingsConsent,
  classification:"repayment_allocation_instruction_not_payment_execution"
 });
}
