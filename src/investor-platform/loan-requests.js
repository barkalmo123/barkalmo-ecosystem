import {evaluateInvestorBorrowingEligibility} from "./borrower-eligibility.js";
const fail=(code,message)=>Object.assign(new Error(message),{code});
/**
 * Creates a validated loan-application intent. Caller must persist it through an
 * authenticated server repository; account identity and principal must be server-derived.
 * This never approves, originates or disburses credit.
 */
export function createInvestorLoanRequest({
 accountId,requestId,requestedLoanMinor,purpose,termDays,
 qualifyingInvestedPrincipalMinor,investorStatus,investmentStatus,investmentVerified,
 investorSince,policy,requestedAt=new Date().toISOString()
}={}){
 if(typeof accountId!=="string"||!accountId.trim()||typeof requestId!=="string"||!requestId.trim())throw fail("INVALID_LOAN_REQUEST_IDENTITY","Authenticated account and request identifiers are required.");
 if(typeof purpose!=="string"||purpose.trim().length<10||purpose.trim().length>2000)throw fail("INVALID_LOAN_PURPOSE","Provide a purpose between 10 and 2,000 characters.");
 if(!Number.isSafeInteger(termDays)||termDays<1||termDays>3650)throw fail("INVALID_LOAN_TERM","Requested term must be between 1 and 3,650 days.");
 const eligibility=evaluateInvestorBorrowingEligibility({requestedLoanMinor,qualifyingInvestedPrincipalMinor,investorStatus,investmentStatus,investmentVerified,investorSince,policy,assessedAt:requestedAt});
 if(!eligibility.eligible)return Object.freeze({accepted:false,requestId,accountId,decision:"not_eligible",blockers:eligibility.blockers,loanLimit:eligibility.loanLimit,loanApproved:false,fundsDisbursed:false,classification:"loan_request_precheck"});
 return Object.freeze({
  accepted:true,requestId,accountId,requestedLoanMinor,termDays,purpose:purpose.trim(),
  currency:policy.currency,policyId:policy.planId,policyVersion:policy.version,
  loanAnnualRateBps:policy.loanAnnualRateBps??0,loanDayCount:policy.loanDayCount??365,
  loanLimit:eligibility.loanLimit,decision:"submitted_for_credit_review",
  status:"pending_review",submittedAt:new Date(requestedAt).toISOString(),
  loanApproved:false,fundsDisbursed:false,requiresHumanCreditDecision:true,
  classification:"loan_application_intent"
 });
}
