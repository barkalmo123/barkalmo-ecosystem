const fail=(code,message)=>Object.assign(new Error(message),{code});
const nonNegative=(v,name)=>{const n=typeof v==="string"&&/^\\d+$/.test(v)?Number(v):v;if(!Number.isSafeInteger(n)||n<0)throw fail("INVALID_"+name.toUpperCase(),name+" must be a non-negative safe integer.");return n;};
const positive=(v,name)=>{const n=nonNegative(v,name);if(n===0)throw fail("INVALID_"+name.toUpperCase(),name+" must be positive.");return n;};
const DAY_MS=86400000;

/**
 * Builds a draft allocation from posted borrower interest. Each repayment is
 * allocated only across verified principal that existed before that repayment,
 * weighted by principal-minor-units × elapsed whole days. This prevents later
 * contributions from sharing interest realized before they were invested.
 */
export function buildRealizedEarningsAllocation({periodStart,periodEnd,currency="KES",distributionShareBps,repayments,investments}={}) {
 const start=new Date(periodStart),end=new Date(periodEnd);
 if(!periodStart||!periodEnd||!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||end<=start)throw fail("INVALID_PERIOD","A valid increasing earnings period is required.");
 const code=String(currency).toUpperCase();if(!/^[A-Z]{3}$/.test(code))throw fail("INVALID_CURRENCY","Currency must be an ISO 4217 code.");
 const share=nonNegative(distributionShareBps,"distributionShareBps");if(share>10000)throw fail("SHARE_OUT_OF_RANGE","Distribution share cannot exceed 100%.");
 if(!Array.isArray(repayments)||!repayments.length||!Array.isArray(investments)||!investments.length)throw fail("MISSING_EARNINGS_INPUTS","Verified repayments and investments are required.");

 const seen=new Set();
 const sources=repayments.map(r=>{
  const id=String(r?.id||"").trim(),at=new Date(r?.recordedAt),amount=positive(r?.appliedToInterestMinor,"appliedToInterestMinor");
  if(!id||seen.has(id)||!Number.isFinite(at.getTime())||at<start||at>end||String(r.currency||"").toUpperCase()!==code)throw fail("INVALID_REALIZED_SOURCE","Each source must be a unique, in-period, currency-matched posted repayment.");
  seen.add(id);return {id,at,amount};
 }).sort((a,b)=>a.at.getTime()-b.at.getTime()||a.id.localeCompare(b.id));

 const eligibleInvestments=[];
 for(const investment of investments){
  if(investment?.verificationStatus!=="verified"||String(investment.currency||"").toUpperCase()!==code)continue;
  const accountId=String(investment.accountId||"").trim(),amount=positive(investment.principalMinor,"principalMinor"),verifiedAt=new Date(investment.verifiedAt||investment.createdAt);
  if(!accountId||!Number.isFinite(verifiedAt.getTime()))throw fail("INVALID_INVESTMENT","Verified investment account and date are required.");
  eligibleInvestments.push({accountId,amount,verifiedAt});
 }

 let grossRealized=0,distributable=0,shareRemainder=0n;
 const totals=new Map();
 for(const source of sources){
  grossRealized+=source.amount;
  if(!Number.isSafeInteger(grossRealized))throw fail("AMOUNT_OUT_OF_RANGE","Realized interest exceeds supported safe amount.");
  const weights=new Map();
  for(const investment of eligibleInvestments){
   if(investment.verifiedAt>=source.at)continue;
   const from=Math.max(start.getTime(),investment.verifiedAt.getTime());
   const days=Math.floor((source.at.getTime()-from)/DAY_MS);
   if(days<=0)continue;
   const weight=BigInt(investment.amount)*BigInt(days);
   weights.set(investment.accountId,(weights.get(investment.accountId)||0n)+weight);
  }
  if(!weights.size)throw fail("NO_ELIGIBLE_PRINCIPAL_FOR_SOURCE","Every realized-interest repayment must have verified principal invested before it was recorded.");

  // Carry fractional basis points across chronologically ordered repayments so
  // the batch total equals floor(total realized interest × share / 10,000).
  const numerator=BigInt(source.amount)*BigInt(share)+shareRemainder;
  const sourcePool=Number(numerator/10000n);
  shareRemainder=numerator%10000n;
  distributable+=sourcePool;
  if(!Number.isSafeInteger(distributable))throw fail("AMOUNT_OUT_OF_RANGE","Distributable amount exceeds supported safe amount.");

  const totalWeight=[...weights.values()].reduce((a,b)=>a+b,0n),pool=BigInt(sourcePool);
  const parts=[...weights.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([accountId,weight],index)=>{
   const portion=pool*weight;return {accountId,weight,amountMinor:Number(portion/totalWeight),remainder:portion%totalWeight,index};
  });
  let left=sourcePool-parts.reduce((sum,p)=>sum+p.amountMinor,0);
  const ranked=[...parts].sort((a,b)=>a.remainder===b.remainder?a.index-b.index:(a.remainder>b.remainder?-1:1));
  for(let i=0;i<left;i++)ranked[i].amountMinor++;
  for(const part of parts){
   const current=totals.get(part.accountId)||{weight:0n,amountMinor:0};
   current.weight+=part.weight;current.amountMinor+=part.amountMinor;totals.set(part.accountId,current);
  }
 }
 const allocations=[...totals.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([accountId,value])=>Object.freeze({
  accountId,principalDays:value.weight.toString(),amountMinor:value.amountMinor,classification:"realized_interest_allocation"
 }));
 return Object.freeze({currency:code,periodStart:start.toISOString(),periodEnd:end.toISOString(),grossRealizedInterestMinor:grossRealized,distributionShareBps:share,distributableMinor:distributable,allocations:Object.freeze(allocations),totalAllocatedMinor:allocations.reduce((s,a)=>s+a.amountMinor,0),sourceRepaymentIds:Object.freeze(sources.map(s=>s.id)),status:"draft_only",externalMoneyMovement:false});
}
