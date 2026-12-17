const fail=(code,message)=>Object.assign(new Error(message),{code});
const amount=(v,name)=>{if(!Number.isSafeInteger(v)||v<0)throw fail("INVALID_"+name.toUpperCase(),name+" must be a non-negative safe integer in minor currency units.");return v;};
const dateOnly=(value,name)=>{if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value)){throw fail("INVALID_"+name.toUpperCase(),name+" must be an ISO date (YYYY-MM-DD).");}const d=new Date(value+"T00:00:00.000Z");if(Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==value)throw fail("INVALID_"+name.toUpperCase(),name+" must be a real calendar date.");return value;};

/**
 * Reserves available verified savings principal as security for an active loan.
 * The hold is not a withdrawal, repayment or second investment. It remains
 * unavailable for reinvestment until the contractual due date.
 */
export function calculateLoanPrincipalHold({availablePrincipalMinor,outstandingLoanMinor,existingHoldsMinor=0}={}){
 const available=amount(availablePrincipalMinor,"availablePrincipalMinor");
 const outstanding=amount(outstandingLoanMinor,"outstandingLoanMinor");
 const held=amount(existingHoldsMinor,"existingHoldsMinor");
 if(held>available)throw fail("HOLDS_EXCEED_PRINCIPAL","Existing active holds cannot exceed verified available principal.");
 const unencumbered=available-held;
 const holdMinor=Math.min(unencumbered,outstanding);
 return Object.freeze({
  verifiedPrincipalMinor:available,existingHoldsMinor:held,newHoldMinor:holdMinor,
  totalHeldMinor:held+holdMinor,availableForFurtherInvestmentMinor:unencumbered-holdMinor,
  loanOutstandingMinor:outstanding,status:holdMinor===0?"no_hold_required":"held_until_agreement_due_date",
  classification:"principal_encumbrance_not_cash_movement"
 });
}

/**
 * At/after the contractual due date, applies reserved principal against the
 * then-outstanding loan. Any unused held amount is released back to savings.
 * Before the due date, no principal is applied and the full hold remains.
 */
export function settlePrincipalHoldAtDueDate({heldPrincipalMinor,outstandingLoanMinor,dueDate,asOfDate}={}){
 const held=amount(heldPrincipalMinor,"heldPrincipalMinor");
 const outstanding=amount(outstandingLoanMinor,"outstandingLoanMinor");
 const due=dateOnly(dueDate,"dueDate"),asOf=dateOnly(asOfDate,"asOfDate");
 if(asOf<due)return Object.freeze({due:false,appliedToLoanMinor:0,remainingLoanMinor:outstanding,heldPrincipalMinor:held,releasedToSavingsMinor:0,holdRemainsActive:held>0});
 const applied=Math.min(held,outstanding);
 const remainingHeld=held-applied;
 return Object.freeze({due:true,appliedToLoanMinor:applied,remainingLoanMinor:outstanding-applied,heldPrincipalMinor:0,releasedToSavingsMinor:remainingHeld,holdRemainsActive:false,loanSettled:outstanding-applied===0,classification:"contractual_due_date_principal_settlement_instruction"});
}

/**
 * Simple daily interest on the outstanding loan amount. Each repayment reduces
 * the balance for subsequent accrual periods; callers calculate each period
 * between balance-changing ledger events. No compounding is silently applied.
 */
export function calculateTimeBasedLoanInterest({outstandingPrincipalMinor,annualRateBps,elapsedDays,dayCount=365}={}){
 const principal=amount(outstandingPrincipalMinor,"outstandingPrincipalMinor");
 const rate=amount(annualRateBps,"annualRateBps");
 const days=amount(elapsedDays,"elapsedDays");
 const basis=amount(dayCount,"dayCount");
 if(rate>100000||basis===0)throw fail("INTEREST_TERMS_OUT_OF_RANGE","Interest rate or day-count basis is outside supported limits.");
 const numerator=BigInt(principal)*BigInt(rate)*BigInt(days);
 const denominator=BigInt(basis)*10000n;
 const interest=Number((numerator+denominator/2n)/denominator);
 return Object.freeze({outstandingPrincipalMinor:principal,annualRateBps:rate,elapsedDays:days,dayCount:basis,interestMinor:interest,totalDueMinor:principal+interest,method:"simple_daily_interest_on_outstanding_principal",classification:"calculation_instruction_not_ledger_posting"});
}

/**
 * Allocates a received repayment to outstanding debt first. Excess is rejected
 * unless the investor explicitly consents to credit it to savings.
 */
export function allocateLoanRepayment({receivedAmountMinor,outstandingAmountMinor,overpaymentToSavingsConsent=false}={}){
 const received=amount(receivedAmountMinor,"receivedAmountMinor");
 const outstanding=amount(outstandingAmountMinor,"outstandingAmountMinor");
 if(received===0)throw fail("EMPTY_REPAYMENT","A positive repayment amount is required.");
 if(outstanding<=0)throw fail("INVALID_OUTSTANDING_AMOUNT","Outstanding loan amount must be a positive safe integer.");
 if(typeof overpaymentToSavingsConsent!=="boolean")throw fail("INVALID_OVERPAYMENT_CONSENT","Overpayment consent must be an explicit boolean.");
 const excess=Math.max(0,received-outstanding);
 if(excess>0&&!overpaymentToSavingsConsent)throw fail("OVERPAYMENT_CONSENT_REQUIRED","The payment exceeds the outstanding amount. Explicit consent is required to credit the excess to savings.");
 const applied=Math.min(received,outstanding),savingsCredit=excess>0?excess:0,remaining=outstanding-applied;
 return Object.freeze({receivedAmountMinor:received,appliedToLoanMinor:applied,savingsCreditMinor:savingsCredit,remainingLoanMinor:remaining,loanSettled:remaining===0,principalHoldReleaseEligible:remaining===0,overpaymentConsentCaptured:excess>0&&overpaymentToSavingsConsent,classification:"repayment_allocation_instruction_not_payment_execution"});
}

/** Calculates simple interest from exact agreement timestamps, rounded down to full elapsed days. */
export function calculateLoanInterestForPeriod({outstandingPrincipalMinor,annualRateBps,fromDate,toDate,dayCount=365}={}){
 const from=new Date(fromDate),to=new Date(toDate);
 if(!fromDate||!toDate||Number.isNaN(from.getTime())||Number.isNaN(to.getTime())||to<from)throw fail("INVALID_INTEREST_PERIOD","A valid non-negative interest period is required.");
 const elapsedDays=Math.floor((Date.UTC(to.getUTCFullYear(),to.getUTCMonth(),to.getUTCDate())-Date.UTC(from.getUTCFullYear(),from.getUTCMonth(),from.getUTCDate()))/86400000);
 return calculateTimeBasedLoanInterest({outstandingPrincipalMinor,annualRateBps,elapsedDays,dayCount});
}
