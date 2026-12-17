const fail=(code,message)=>Object.assign(new Error(message),{code});
const nonNegative=(v,name)=>{const n=typeof v==="string"&&/^\\d+$/.test(v)?Number(v):v;if(!Number.isSafeInteger(n)||n<0)throw fail("INVALID_"+name.toUpperCase(),name+" must be a non-negative safe integer.");return n;};
const positive=(v,name)=>{const n=nonNegative(v,name);if(n===0)throw fail("INVALID_"+name.toUpperCase(),name+" must be positive.");return n;};

/**
 * Builds a draft allocation solely from reconciled borrower interest actually
 * received and verified investment principal-days. This function has no I/O.
 */
export function buildRealizedEarningsAllocation({periodStart,periodEnd,currency="KES",distributionShareBps,repayments,investments}={}) {
 const start=new Date(periodStart),end=new Date(periodEnd);
 if(!periodStart||!periodEnd||!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||end<=start)throw fail("INVALID_PERIOD","A valid increasing earnings period is required.");
 const code=String(currency).toUpperCase();if(!/^[A-Z]{3}$/.test(code))throw fail("INVALID_CURRENCY","Currency must be an ISO 4217 code.");
 const share=nonNegative(distributionShareBps,"distributionShareBps");if(share>10000)throw fail("SHARE_OUT_OF_RANGE","Distribution share cannot exceed 100%.");
 if(!Array.isArray(repayments)||!repayments.length||!Array.isArray(investments)||!investments.length)throw fail("MISSING_EARNINGS_INPUTS","Verified repayments and investments are required.");
 const seenRepayments=new Set();
 const realized=repayments.reduce((sum,r)=>{
  const id=String(r?.id||"").trim(),at=new Date(r?.recordedAt),amount=positive(r?.appliedToInterestMinor,"appliedToInterestMinor");
  if(!id||seenRepayments.has(id)||!Number.isFinite(at.getTime())||at<start||at>end||String(r.currency||"").toUpperCase()!==code)throw fail("INVALID_REALIZED_SOURCE","Each source must be a unique, in-period, currency-matched posted repayment.");
  seenRepayments.add(id);return sum+amount;
 },0);
 if(!Number.isSafeInteger(realized))throw fail("AMOUNT_OUT_OF_RANGE","Realized interest exceeds supported safe amount.");
 const distributable=Number((BigInt(realized)*BigInt(share))/10000n);
 if(!Number.isSafeInteger(distributable))throw fail("AMOUNT_OUT_OF_RANGE","Distributable amount exceeds supported safe amount.");
 const principals=new Map();
 for(const investment of investments){
  if(investment?.verificationStatus!=="verified"||String(investment.currency||"").toUpperCase()!==code)continue;
  const accountId=String(investment.accountId||"").trim(),amount=positive(investment.principalMinor,"principalMinor"),created=new Date(investment.verifiedAt||investment.createdAt);
  if(!accountId||!Number.isFinite(created.getTime()))throw fail("INVALID_INVESTMENT","Verified investment account and date are required.");
  const from=Math.max(start.getTime(),created.getTime()),days=Math.floor((end.getTime()-from)/86400000);
  if(days<=0)continue;
  const current=principals.get(accountId)||0n;
  principals.set(accountId,current+BigInt(amount)*BigInt(days));
 }
 if(!principals.size)throw fail("NO_ELIGIBLE_PRINCIPAL","No verified principal-days exist for this period.");
 const totalWeight=[...principals.values()].reduce((a,b)=>a+b,0n),pool=BigInt(distributable);
 const parts=[...principals.entries()].map(([accountId,weight],index)=>{const numerator=pool*weight;return {accountId,weight,amountMinor:Number(numerator/totalWeight),remainder:numerator%totalWeight,index};});
 let remainder=distributable-parts.reduce((sum,p)=>sum+p.amountMinor,0);
 const ranked=[...parts].sort((a,b)=>a.remainder===b.remainder?a.index-b.index:(a.remainder>b.remainder?-1:1));
 for(let i=0;i<remainder;i++)ranked[i].amountMinor++;
 const allocations=parts.map(p=>Object.freeze({accountId:p.accountId,principalDays:p.weight.toString(),amountMinor:p.amountMinor,classification:"realized_interest_allocation"}));
 return Object.freeze({currency:code,periodStart:start.toISOString(),periodEnd:end.toISOString(),grossRealizedInterestMinor:realized,distributionShareBps:share,distributableMinor:distributable,allocations:Object.freeze(allocations),totalAllocatedMinor:allocations.reduce((s,a)=>s+a.amountMinor,0),sourceRepaymentIds:Object.freeze([...seenRepayments]),status:"draft_only",externalMoneyMovement:false});
}
