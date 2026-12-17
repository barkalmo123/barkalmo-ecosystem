import {validateInvestorPlanPolicy} from "./investor-plan-policy.js";
const fail=(code,message)=>Object.assign(new Error(message),{code});
const integer=(value,name,{min=0,max=Number.MAX_SAFE_INTEGER}={})=>{if(!Number.isSafeInteger(value)||value<min||value>max)throw fail("INVALID_"+name.toUpperCase(),name+" is outside the supported integer range.");return value;};

/**
 * Borrowing gate: only a verified investor with an active, verified investment
 * can qualify. The maximum request is a configurable percentage of invested
 * principal only; projected accruals and unrealized earnings are never counted.
 * This is an eligibility assessment, not loan approval or disbursement.
 */
export function evaluateInvestorBorrowingEligibility({
 requestedLoanMinor,
 qualifyingInvestedPrincipalMinor,
 investorStatus,
 investmentStatus,
 investmentVerified=false,
 loanToInvestmentBps,
 minimumInvestmentMinor=1,
 minimumInvestorDays=0,
 investorSince,
 policy=null,
 assessedAt=new Date().toISOString()
}={}){
 integer(requestedLoanMinor,"requestedLoanMinor",{min:1});
 integer(qualifyingInvestedPrincipalMinor,"qualifyingInvestedPrincipalMinor");
 if(policy){
  const validated=validateInvestorPlanPolicy(policy);
  loanToInvestmentBps=validated.loanToInvestmentBps;
  minimumInvestmentMinor=validated.minimumQualifyingInvestmentMinor;
  minimumInvestorDays=validated.minimumInvestorDays;
  policy=validated;
 }
 integer(minimumInvestmentMinor,"minimumInvestmentMinor",{min:1});
 integer(loanToInvestmentBps,"loanToInvestmentBps",{min:1,max:50000});
 integer(minimumInvestorDays,"minimumInvestorDays",{max:3650});
 if(!["verified","active"].includes(investorStatus))throw fail("INVALID_INVESTOR_STATUS","Investor status must be verified or active.");
 if(!["active","locked"].includes(investmentStatus))throw fail("INVALID_INVESTMENT_STATUS","Investment status must be active or locked.");
 const assessed=new Date(assessedAt);
 if(!assessedAt||Number.isNaN(assessed.getTime()))throw fail("INVALID_ASSESSED_AT","A valid assessment timestamp is required.");
 const blockers=[];
 if(policy&&policy.status!=="active")blockers.push("PLAN_NOT_ACTIVE");
 if(investorStatus!=="verified")blockers.push("INVESTOR_NOT_VERIFIED");
 if(investmentStatus!=="active")blockers.push("INVESTMENT_NOT_ACTIVE");
 if(investmentVerified!==true)blockers.push("INVESTMENT_NOT_VERIFIED");
 if(qualifyingInvestedPrincipalMinor<minimumInvestmentMinor)blockers.push("MINIMUM_INVESTMENT_NOT_MET");
 let investorAgeDays=null;
 if(minimumInvestorDays>0){
  const since=new Date(investorSince);
  if(!investorSince||Number.isNaN(since.getTime()))blockers.push("INVESTOR_TENURE_UNVERIFIED");
  else {investorAgeDays=Math.max(0,Math.floor((assessed.getTime()-since.getTime())/86400000));if(investorAgeDays<minimumInvestorDays)blockers.push("MINIMUM_INVESTOR_TENURE_NOT_MET");}
 }
 const maximumLoanMinor=Number((BigInt(qualifyingInvestedPrincipalMinor)*BigInt(loanToInvestmentBps))/10000n);
 if(requestedLoanMinor>maximumLoanMinor)blockers.push("LOAN_TO_INVESTMENT_LIMIT_EXCEEDED");
 return Object.freeze({
  eligible:blockers.length===0,
  decision:blockers.length===0?"eligible_for_credit_review":"ineligible",
  blockers:Object.freeze(blockers),
  requestedLoanMinor,
  qualifyingInvestedPrincipalMinor,
  loanToInvestmentBps,
  maximumLoanMinor,
  investorAgeDays,
  classification:"eligibility_assessment_only",
  projectedAccrualsIncluded:false,
  loanApproved:false,
  fundsDisbursed:false
 });
}
