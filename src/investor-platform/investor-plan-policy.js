const fail=(code,message)=>Object.assign(new Error(message),{code});
const int=(v,name,{min=0,max=Number.MAX_SAFE_INTEGER}={})=>{if(!Number.isSafeInteger(v)||v<min||v>max)throw fail("INVALID_"+name.toUpperCase(),name+" is outside the supported integer range.");return v;};
const date=(v,name)=>{const d=new Date(v);if(!v||Number.isNaN(d.getTime()))throw fail("INVALID_"+name.toUpperCase(),name+" must be a valid timestamp.");return d;};

/** Validates a versioned product policy. Rates are basis points; money is minor units. */
export function validateInvestorPlanPolicy(policy={}){
 if(!policy||typeof policy!=="object"||Array.isArray(policy))throw fail("INVALID_POLICY","A plan policy object is required.");
 if(typeof policy.planId!=="string"||!policy.planId.trim()||policy.planId.length>100)throw fail("INVALID_PLAN_ID","A plan ID is required.");
 if(!/^[A-Z]{3}$/.test(policy.currency||""))throw fail("INVALID_CURRENCY","Currency must be a three-letter uppercase code.");
 const minimumContributionMinor=int(policy.minimumContributionMinor,"minimumContributionMinor",{min:1});
 const maximumContributionMinor=int(policy.maximumContributionMinor,"maximumContributionMinor",{min:minimumContributionMinor});
 const annualRateBps=int(policy.annualRateBps??0,"annualRateBps",{max:100000});
 const minimumTermDays=int(policy.minimumTermDays??0,"minimumTermDays",{max:3650});
 const withdrawalNoticeDays=int(policy.withdrawalNoticeDays??0,"withdrawalNoticeDays",{max:3650});
 const withdrawalCooldownDays=int(policy.withdrawalCooldownDays??0,"withdrawalCooldownDays",{max:3650});
 const maximumWithdrawalPerRequestMinor=int(policy.maximumWithdrawalPerRequestMinor??maximumContributionMinor,"maximumWithdrawalPerRequestMinor",{min:1});
 const maximumWithdrawalsPerWindow=int(policy.maximumWithdrawalsPerWindow??1,"maximumWithdrawalsPerWindow",{min:1,max:100});
 const maximumWithdrawalPerWindowMinor=int(policy.maximumWithdrawalPerWindowMinor??maximumContributionMinor,"maximumWithdrawalPerWindowMinor",{min:1});
 const withdrawalWindowDays=int(policy.withdrawalWindowDays??30,"withdrawalWindowDays",{min:1,max:366});
 const legacyLoanToInvestmentBps=int(policy.loanToInvestmentBps??0,"loanToInvestmentBps",{max:50000});
 const loanAnnualRateBps=int(policy.loanAnnualRateBps??0,"loanAnnualRateBps",{max:100000});
 const loanDayCount=int(policy.loanDayCount??365,"loanDayCount",{min:1,max:366});
 const rawFormula=policy.loanLimitFormula??{type:"investment_percentage",percentageBps:legacyLoanToInvestmentBps};
 if(!rawFormula||typeof rawFormula!=="object"||Array.isArray(rawFormula)||rawFormula.type!=="investment_percentage")throw fail("INVALID_LOAN_LIMIT_FORMULA","Loan limit formula type must be investment_percentage.");
 const loanLimitFormula=Object.freeze({type:"investment_percentage",percentageBps:int(rawFormula.percentageBps??legacyLoanToInvestmentBps,"loanLimitFormula.percentageBps",{max:50000}),minimumLoanMinor:int(rawFormula.minimumLoanMinor??0,"loanLimitFormula.minimumLoanMinor"),maximumLoanMinor:int(rawFormula.maximumLoanMinor??Number.MAX_SAFE_INTEGER,"loanLimitFormula.maximumLoanMinor",{min:1})});
 if(loanLimitFormula.minimumLoanMinor>loanLimitFormula.maximumLoanMinor)throw fail("INVALID_LOAN_LIMIT_FORMULA","The formula minimum cannot exceed its maximum.");
 const loanToInvestmentBps=loanLimitFormula.percentageBps;
 const minimumQualifyingInvestmentMinor=int(policy.minimumQualifyingInvestmentMinor??minimumContributionMinor,"minimumQualifyingInvestmentMinor",{min:1});
 const minimumInvestorDays=int(policy.minimumInvestorDays??0,"minimumInvestorDays",{max:3650});
 return Object.freeze({planId:policy.planId.trim(),currency:policy.currency,minimumContributionMinor,maximumContributionMinor,annualRateBps,minimumTermDays,withdrawalNoticeDays,withdrawalCooldownDays,maximumWithdrawalPerRequestMinor,maximumWithdrawalsPerWindow,maximumWithdrawalPerWindowMinor,withdrawalWindowDays,loanToInvestmentBps,loanLimitFormula,minimumQualifyingInvestmentMinor,minimumInvestorDays,loanAnnualRateBps,loanDayCount,withdrawalsEnabled:policy.withdrawalsEnabled===true,version:int(policy.version??1,"version",{min:1}),status:policy.status==="active"?"active":"draft"});
}

/** Decision only. It never transfers funds, releases a hold or changes an account balance. */
export function evaluateWithdrawalEligibility({requestedMinor,availableMinor,policy,contributionStartedAt,requestedAt=new Date().toISOString(),lastWithdrawalAt=null,withdrawalsInWindow=0,amountWithdrawnInWindowMinor=0}={}){
 const p=validateInvestorPlanPolicy(policy);
 int(requestedMinor,"requestedMinor",{min:1});int(availableMinor,"availableMinor");int(withdrawalsInWindow,"withdrawalsInWindow");int(amountWithdrawnInWindowMinor,"amountWithdrawnInWindowMinor");
 const now=date(requestedAt,"requestedAt"),started=date(contributionStartedAt,"contributionStartedAt");
 const blockers=[];
 if(p.status!=="active")blockers.push("PLAN_NOT_ACTIVE");
 if(!p.withdrawalsEnabled)blockers.push("WITHDRAWALS_DISABLED");
 if(requestedMinor>availableMinor)blockers.push("INSUFFICIENT_AVAILABLE_BALANCE");
 if(requestedMinor>p.maximumWithdrawalPerRequestMinor)blockers.push("PER_REQUEST_LIMIT_EXCEEDED");
 if(now.getTime()<started.getTime()+p.minimumTermDays*86400000)blockers.push("MINIMUM_TERM_NOT_MET");
 if(lastWithdrawalAt){const last=date(lastWithdrawalAt,"lastWithdrawalAt");if(now.getTime()<last.getTime()+p.withdrawalCooldownDays*86400000)blockers.push("WITHDRAWAL_COOLDOWN");}
 if(withdrawalsInWindow>=p.maximumWithdrawalsPerWindow)blockers.push("WITHDRAWAL_FREQUENCY_LIMIT");
 if(amountWithdrawnInWindowMinor+requestedMinor>p.maximumWithdrawalPerWindowMinor)blockers.push("WITHDRAWAL_WINDOW_AMOUNT_LIMIT");
 return Object.freeze({eligible:blockers.length===0,decision:blockers.length===0?"eligible_for_authorized_review":"blocked",blockers:Object.freeze(blockers),requestedMinor,availableMinor,policyVersion:p.version,classification:"eligibility_only",fundsMoved:false});
}
