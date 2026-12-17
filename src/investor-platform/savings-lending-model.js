const fail=(code,message)=>Object.assign(new Error(message),{code});
const positiveInt=(v,name)=>{if(!Number.isSafeInteger(v)||v<=0)throw fail("INVALID_"+name.toUpperCase(),name+" must be a positive safe integer.");return v;};
const nonNegativeInt=(v,name)=>{if(!Number.isSafeInteger(v)||v<0)throw fail("INVALID_"+name.toUpperCase(),name+" must be a non-negative safe integer.");return v;};
const roundDiv=(n,d)=>(n+d/2n)/d;

/** Projection only: this function never posts a ledger entry or promises a return. */
export function projectDailyAccrual({principalMinor,annualRateBps,days=1,dayCount=365}={}){
 positiveInt(principalMinor,"principalMinor");nonNegativeInt(annualRateBps,"annualRateBps");positiveInt(days,"days");positiveInt(dayCount,"dayCount");
 if(annualRateBps>100000)throw fail("RATE_OUT_OF_RANGE","Annual rate exceeds the supported calculation ceiling.");
 const numerator=BigInt(principalMinor)*BigInt(annualRateBps)*BigInt(days);
 const denominator=BigInt(dayCount)*10000n;
 return Object.freeze({principalMinor,annualRateBps,days,dayCount,projectedAccrualMinor:Number(roundDiv(numerator,denominator)),classification:"projection_only",currencyUnit:"minor"});
}

/** Builds a reducing-balance schedule for assessment; no loan is approved or disbursed. */
export function buildLoanRepaymentSchedule({principalMinor,annualRateBps,termMonths,firstDueDate}={}){
 positiveInt(principalMinor,"principalMinor");nonNegativeInt(annualRateBps,"annualRateBps");positiveInt(termMonths,"termMonths");
 if(termMonths>120||annualRateBps>100000)throw fail("TERMS_OUT_OF_RANGE","Loan term or rate exceeds the supported assessment limits.");
 const start=new Date(firstDueDate);
 if(!firstDueDate||Number.isNaN(start.getTime()))throw fail("INVALID_FIRST_DUE_DATE","A valid first due date is required.");
 const monthlyRate=annualRateBps/120000;
 const payment=monthlyRate===0?principalMinor/termMonths:principalMinor*monthlyRate/(1-Math.pow(1+monthlyRate,-termMonths));
 let balance=principalMinor;const schedule=[];
 for(let month=1;month<=termMonths;month++){
  const interest=Math.round(balance*monthlyRate),principal=Math.min(balance,Math.max(0,Math.round(payment-interest)));
  const paidPrincipal=month===termMonths?balance:principal;
  const installment=paidPrincipal+interest;balance-=paidPrincipal;
  const due=new Date(start);due.setUTCMonth(due.getUTCMonth()+month-1);
  schedule.push(Object.freeze({installment:month,dueDate:due.toISOString().slice(0,10),principalMinor:paidPrincipal,interestMinor:interest,totalMinor:installment,remainingPrincipalMinor:balance}));
 }
 return Object.freeze({principalMinor,annualRateBps,termMonths,status:"assessment_only",schedule:Object.freeze(schedule),totalRepaymentMinor:schedule.reduce((s,x)=>s+x.totalMinor,0)});
}

/** Allocates already-realized net earnings by principal-days; it does not create earnings. */
export function allocateRealizedEarnings({realizedNetEarningsMinor,participants}={}){
 nonNegativeInt(realizedNetEarningsMinor,"realizedNetEarningsMinor");
 if(!Array.isArray(participants)||!participants.length||participants.length>10000)throw fail("INVALID_PARTICIPANTS","A non-empty participant list is required.");
 const normalized=participants.map((p,i)=>({accountId:typeof p?.accountId==="string"?p.accountId.trim():"",principalMinor:positiveInt(p?.principalMinor,"principalMinor"),days:positiveInt(p?.days,"days"),index:i}));
 if(normalized.some(p=>!p.accountId)||new Set(normalized.map(p=>p.accountId)).size!==normalized.length)throw fail("INVALID_ACCOUNT","Participant account IDs must be non-empty and unique.");
 const totalWeight=normalized.reduce((s,p)=>s+BigInt(p.principalMinor)*BigInt(p.days),0n);
 const shares=normalized.map(p=>{
  const numerator=BigInt(realizedNetEarningsMinor)*BigInt(p.principalMinor)*BigInt(p.days);
  return {accountId:p.accountId,amountMinor:Number(numerator/totalWeight),remainder:numerator%totalWeight,index:p.index};
 });
 let remaining=realizedNetEarningsMinor-shares.reduce((sum,p)=>sum+p.amountMinor,0);
 const priority=[...shares].sort((a,b)=>a.remainder===b.remainder?a.index-b.index:(a.remainder>b.remainder?-1:1));
 for(let i=0;i<remaining;i++)priority[i].amountMinor++;
 const allocations=shares.sort((a,b)=>a.index-b.index).map(p=>Object.freeze({accountId:p.accountId,amountMinor:p.amountMinor,classification:"realized_allocation"}));
 const totalAllocatedMinor=allocations.reduce((sum,p)=>sum+p.amountMinor,0);
 return Object.freeze({realizedNetEarningsMinor,allocations:Object.freeze(allocations),totalAllocatedMinor});
}
