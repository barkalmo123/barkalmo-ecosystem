const isObject=value=>value&&typeof value==="object"&&!Array.isArray(value);
const integer=(value,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const instant=value=>{const n=Date.parse(value);return Number.isFinite(n)?n:null;};
const DAY=86400000;

function simpleInterestMinor(principalMinor,annualRateBps,termDays,dayCountBasis){
 const numerator=BigInt(principalMinor)*BigInt(annualRateBps)*BigInt(termDays);
 const denominator=BigInt(10000)*BigInt(dayCountBasis);
 const rounded=(numerator+(denominator/2n))/denominator;
 if(rounded>BigInt(Number.MAX_SAFE_INTEGER))throw new RangeError("Calculated interest exceeds the supported amount range.");
 return Number(rounded);
}

export function prepareInvestorLoanOffer({application,amountMinor,currency,annualInterestRateBps,dayCountBasis=365,termDays,feeMinor=0,expiresAt,installments,issuedAt=new Date().toISOString(),version=1}={}){
 if(!isObject(application)||application.status!=="accepted_for_credit_review")return{accepted:false,code:"APPLICATION_NOT_READY_FOR_OFFER"};
 const requested=Number(application.requestedAmountMinor),limit=Number(application.loanLimitMinor??application.loanLimitMinorAtRequest??application.requestedAmountMinor);
 const normalizedCurrency=String(currency||"").trim().toUpperCase();
 if(!integer(amountMinor,1)||!integer(requested,1)||!integer(limit,1)||amountMinor>requested||amountMinor>limit)return{accepted:false,code:"INVALID_OFFER_AMOUNT"};
 if(!/^[A-Z]{3}$/.test(normalizedCurrency)||normalizedCurrency!==String(application.currency||"").toUpperCase())return{accepted:false,code:"OFFER_CURRENCY_MISMATCH"};
 if(!integer(annualInterestRateBps,1,100000)||![360,365].includes(dayCountBasis)||!integer(termDays,1,3650)||!integer(feeMinor,0)||!integer(version,1))return{accepted:false,code:"INVALID_OFFER_TERMS"};
 if(integer(application.termDays,1,3650)&&termDays>application.termDays)return{accepted:false,code:"OFFER_TERM_EXCEEDS_REQUEST"};
 const issued=instant(issuedAt),expiry=instant(expiresAt);
 if(issued===null||expiry===null||expiry<=issued)return{accepted:false,code:"INVALID_OFFER_EXPIRY"};
 const dueAt=new Date(issued+termDays*DAY).toISOString();
 const totalInterestMinor=simpleInterestMinor(amountMinor,annualInterestRateBps,termDays,dayCountBasis);
 if(!Number.isSafeInteger(amountMinor+totalInterestMinor+feeMinor))return{accepted:false,code:"OFFER_TOTAL_OUT_OF_RANGE"};
 let schedule;
 if(installments===undefined||installments===null){
  schedule=[{installmentNumber:1,dueAt,principalDueMinor:amountMinor,interestDueMinor:totalInterestMinor,feeDueMinor:feeMinor,totalDueMinor:amountMinor+totalInterestMinor+feeMinor}];
 }else{
  if(!Array.isArray(installments)||installments.length<1||installments.length>termDays)return{accepted:false,code:"INVALID_REPAYMENT_SCHEDULE"};
  schedule=[];let principal=0,interest=0,fees=0,previous=issued;
  for(let i=0;i<installments.length;i++){
   const item=installments[i],date=instant(item?.dueAt),p=item?.principalDueMinor,ir=item?.interestDueMinor,f=item?.feeDueMinor??0;
   if(!isObject(item)||date===null||date<=previous||date>issued+termDays*DAY||!integer(p,0)||!integer(ir,0)||!integer(f,0)||p+ir+f<=0||!integer(p+ir+f,1))return{accepted:false,code:"INVALID_REPAYMENT_SCHEDULE"};
   previous=date;principal+=p;interest+=ir;fees+=f;
   if(!Number.isSafeInteger(principal)||!Number.isSafeInteger(interest)||!Number.isSafeInteger(fees))return{accepted:false,code:"INVALID_REPAYMENT_SCHEDULE"};
   schedule.push({installmentNumber:i+1,dueAt:new Date(date).toISOString(),principalDueMinor:p,interestDueMinor:ir,feeDueMinor:f,totalDueMinor:p+ir+f});
  }
  if(previous!==issued+termDays*DAY||principal!==amountMinor||interest!==totalInterestMinor||fees!==feeMinor)return{accepted:false,code:"REPAYMENT_SCHEDULE_TOTAL_MISMATCH"};
 }
 return{accepted:true,offer:{version,applicationId:application.id,accountId:application.accountId,amountMinor,currency:normalizedCurrency,annualInterestRateBps,dayCountBasis,termDays,feeMinor,totalInterestMinor,totalRepayableMinor:amountMinor+totalInterestMinor+feeMinor,issuedAt:new Date(issued).toISOString(),expiresAt:new Date(expiry).toISOString(),agreementDueAt:dueAt,installments:schedule,status:"pending_investor_response",acceptedAt:null,declinedAt:null},moneyMovementPerformed:false};
}

export function decideInvestorLoanOffer({offer,accountId,decision,now=new Date().toISOString()}={}){
 if(!isObject(offer)||!integer(offer.version,1))return{accepted:false,code:"INVALID_LOAN_OFFER"};
 if(!accountId||accountId!==offer.accountId)return{accepted:false,code:"LOAN_OFFER_ACCOUNT_MISMATCH"};
 if(offer.status!=="pending_investor_response")return{accepted:false,code:"LOAN_OFFER_NOT_PENDING"};
 const timestamp=instant(now),expiry=instant(offer.expiresAt);
 if(timestamp===null||expiry===null)return{accepted:false,code:"INVALID_LOAN_OFFER_DATES"};
 if(timestamp>expiry)return{accepted:false,code:"LOAN_OFFER_EXPIRED"};
 if(!["accept","decline"].includes(decision))return{accepted:false,code:"INVALID_LOAN_OFFER_DECISION"};
 const accepted=decision==="accept";
 return{accepted:true,offer:{...offer,status:accepted?"accepted":"declined",acceptedAt:accepted?new Date(timestamp).toISOString():null,declinedAt:accepted?null:new Date(timestamp).toISOString(),decisionVersion:offer.version},agreementCreated:false,agreementEligible:accepted,eligibleForDisbursement:false,disbursementAuthorized:false,moneyMovementPerformed:false};
}
