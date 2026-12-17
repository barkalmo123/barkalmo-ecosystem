import {validateInvestorPlanPolicy} from "./investor-plan-policy.js";
const fail=(code,message)=>Object.assign(new Error(message),{code});
const integer=(value,name,{min=0,max=Number.MAX_SAFE_INTEGER}={})=>{if(!Number.isSafeInteger(value)||value<min||value>max)throw fail("INVALID_"+name.toUpperCase(),name+" is outside the supported integer range.");return value;};
export function calculateInvestorLoanLimit({qualifyingInvestedPrincipalMinor,loanLimitFormula,loanToInvestmentBps}={}){
 integer(qualifyingInvestedPrincipalMinor,"qualifyingInvestedPrincipalMinor");
 const formula=loanLimitFormula??{type:"investment_percentage",percentageBps:loanToInvestmentBps};
 if(!formula||formula.type!=="investment_percentage")throw fail("INVALID_LOAN_LIMIT_FORMULA","Unsupported loan limit formula.");
 const percentageBps=integer(formula.percentageBps,"percentageBps",{min:1,max:50000});
 const minimumLoanMinor=integer(formula.minimumLoanMinor??0,"minimumLoanMinor");
 const maximumLoanMinor=integer(formula.maximumLoanMinor??Number.MAX_SAFE_INTEGER,"maximumLoanMinor",{min:1});
 if(minimumLoanMinor>maximumLoanMinor)throw fail("INVALID_LOAN_LIMIT_FORMULA","Formula minimum cannot exceed maximum.");
 const percentageLimitMinor=Number((BigInt(qualifyingInvestedPrincipalMinor)*BigInt(percentageBps))/10000n);
 const cappedLimitMinor=Math.min(maximumLoanMinor,percentageLimitMinor);
 return Object.freeze({formulaType:"investment_percentage",percentageBps,qualifyingInvestedPrincipalMinor,percentageLimitMinor,configuredMaximumLoanMinor:maximumLoanMinor,minimumLoanMinor,effectiveLoanLimitMinor:cappedLimitMinor<minimumLoanMinor?0:cappedLimitMinor,currencyUnit:"minor",classification:"formula_calculated_limit"});
}
export function evaluateInvestorBorrowingEligibility({requestedLoanMinor,qualifyingInvestedPrincipalMinor,investorStatus,investmentStatus,investmentVerified=false,loanToInvestmentBps,loanLimitFormula,minimumInvestmentMinor=1,minimumInvestorDays=0,investorSince,policy=null,assessedAt=new Date().toISOString()}={}){
 integer(requestedLoanMinor,"requestedLoanMinor",{min:1});integer(qualifyingInvestedPrincipalMinor,"qualifyingInvestedPrincipalMinor");
 if(policy){const p=validateInvestorPlanPolicy(policy);loanLimitFormula=p.loanLimitFormula;loanToInvestmentBps=p.loanToInvestmentBps;minimumInvestmentMinor=p.minimumQualifyingInvestmentMinor;minimumInvestorDays=p.minimumInvestorDays;policy=p;}
 integer(minimumInvestmentMinor,"minimumInvestmentMinor",{min:1});if(!loanLimitFormula)integer(loanToInvestmentBps,"loanToInvestmentBps",{min:1,max:50000});integer(minimumInvestorDays,"minimumInvestorDays",{max:3650});
 if(!["verified","active","pending","unverified","suspended","rejected"].includes(investorStatus))throw fail("INVALID_INVESTOR_STATUS","Investor status is not recognized.");
 if(!["active","locked","pending","unverified","closed","suspended"].includes(investmentStatus))throw fail("INVALID_INVESTMENT_STATUS","Investment status is not recognized.");
 const assessed=new Date(assessedAt);if(!assessedAt||Number.isNaN(assessed.getTime()))throw fail("INVALID_ASSESSED_AT","A valid assessment timestamp is required.");
 const blockers=[];if(policy&&policy.status!=="active")blockers.push("PLAN_NOT_ACTIVE");if(!["verified","active"].includes(investorStatus))blockers.push("INVESTOR_NOT_VERIFIED");if(investmentStatus!=="active")blockers.push("INVESTMENT_NOT_ACTIVE");if(investmentVerified!==true)blockers.push("INVESTMENT_NOT_VERIFIED");if(qualifyingInvestedPrincipalMinor<minimumInvestmentMinor)blockers.push("MINIMUM_INVESTMENT_NOT_MET");
 let investorAgeDays=null;if(minimumInvestorDays>0){const since=new Date(investorSince);if(!investorSince||Number.isNaN(since.getTime()))blockers.push("INVESTOR_TENURE_UNVERIFIED");else{investorAgeDays=Math.max(0,Math.floor((assessed.getTime()-since.getTime())/86400000));if(investorAgeDays<minimumInvestorDays)blockers.push("MINIMUM_INVESTOR_TENURE_NOT_MET");}}
 const loanLimit=calculateInvestorLoanLimit({qualifyingInvestedPrincipalMinor,loanLimitFormula,loanToInvestmentBps}),maximumLoanMinor=loanLimit.effectiveLoanLimitMinor;if(requestedLoanMinor>maximumLoanMinor)blockers.push("LOAN_TO_INVESTMENT_LIMIT_EXCEEDED");
 return Object.freeze({eligible:blockers.length===0,decision:blockers.length===0?"eligible_for_credit_review":"ineligible",blockers:Object.freeze(blockers),requestedLoanMinor,qualifyingInvestedPrincipalMinor,loanToInvestmentBps:loanLimit.percentageBps,loanLimit,maximumLoanMinor,investorAgeDays,classification:"eligibility_assessment_only",projectedAccrualsIncluded:false,loanApproved:false,fundsDisbursed:false});
}
