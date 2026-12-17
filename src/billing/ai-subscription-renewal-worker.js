import { randomUUID } from "node:crypto";

const text=v=>typeof v==="string"&&v.trim().length>0;
const validNow=value=>value instanceof Date&&Number.isFinite(value.getTime());
export function createAiSubscriptionRenewalWorker({
 renewalRepository,recurringAdapter,authorizationVault,quoteResolver,subscriptionService,
 env=process.env,clock=()=>new Date(),batchSize=25,graceDays=Number(env.BARKALMO_AI_SUBSCRIPTION_GRACE_DAYS)
}={}){
 const enabled=env.BARKALMO_AI_RECURRING_CHARGES_ENABLED==="true";
 if(!Number.isInteger(batchSize)||batchSize<1||batchSize>100)throw new TypeError("batchSize must be between 1 and 100.");
 if(enabled){
  for(const [name,fn] of [["listDueCandidates",renewalRepository?.listDueCandidates],["reserveAttempt",renewalRepository?.reserveAttempt],["claimAttempts",renewalRepository?.claimAttempts],["getAuthorization",renewalRepository?.getAuthorization],["markChargeInitiated",renewalRepository?.markChargeInitiated],["markSucceeded",renewalRepository?.markSucceeded],["markFailed",renewalRepository?.markFailed],["releasePending",renewalRepository?.releasePending]])if(typeof fn!=="function")throw new TypeError("renewalRepository."+name+" is required.");
  if(typeof recurringAdapter?.charge!=="function"||typeof recurringAdapter?.verify!=="function")throw new TypeError("A Paystack recurring charge adapter is required.");
  if(typeof authorizationVault?.open!=="function")throw new TypeError("An authorization vault is required.");
  if(typeof quoteResolver?.resolve!=="function"||typeof subscriptionService?.applyVerifiedPayment!=="function"||typeof subscriptionService?.get!=="function"||typeof subscriptionService?.markPastDue!=="function")throw new TypeError("Trusted quote and subscription services are required.");
  if(!Number.isSafeInteger(graceDays)||graceDays<1||graceDays>30)throw new TypeError("A 1..30 day subscription grace period is required before recurring charges can be enabled.");
 }
 async function markPastDue(attempt){
  const current=await subscriptionService.get({accountId:attempt.accountId,subscriptionId:attempt.subscriptionId});
  if(current?.status==="active"){
   await subscriptionService.markPastDue({accountId:attempt.accountId,subscriptionId:attempt.subscriptionId,graceEndsAt:new Date(clock().getTime()+graceDays*86400000).toISOString()});
  }
 }
 async function verifyAndApply(attempt){
  const verified=await recurringAdapter.verify({
   reference:attempt.reference,amountMinor:attempt.amountMinor,currency:attempt.currency,
   accountId:attempt.accountId,subscriptionId:attempt.subscriptionId,attemptId:attempt.attemptId,periodEnd:attempt.periodEnd,providerAccountId:attempt.providerAccountId
  });
  if(verified.verified){
   const applied=await subscriptionService.applyVerifiedPayment({accountId:attempt.accountId,subscriptionId:attempt.subscriptionId,providerReference:verified.reference,paidAt:verified.paidAt});
   if(!applied)throw Object.assign(new Error("Verified renewal could not extend the subscription."),{code:"RENEWAL_ACTIVATION_FAILED"});
   await renewalRepository.markSucceeded({attemptId:attempt.attemptId,paidAt:verified.paidAt,providerTransactionId:verified.providerTransactionId});
   return "succeeded";
  }
  if(["failed","abandoned","reversed"].includes(verified.status)){
   await renewalRepository.markFailed({attemptId:attempt.attemptId,attemptNumber:attempt.attemptNumber,failureCode:"PAYSTACK_"+verified.status.toUpperCase()});
   await markPastDue(attempt);
   return "failed";
  }
  await renewalRepository.releasePending({attemptId:attempt.attemptId,authorizationUrl:attempt.authorizationUrl||null});
  return "pending";
 }
 return Object.freeze({
  enabled,
  async runOnce({limit=batchSize}={}){
   if(!enabled)return Object.freeze({enabled:false,discovered:0,claimed:0,succeeded:0,failed:0,pending:0});
   if(!Number.isInteger(limit)||limit<1||limit>100)throw new TypeError("limit must be between 1 and 100.");
   const now=clock();if(!validNow(now))throw new TypeError("clock must return a valid Date.");
   const candidates=await renewalRepository.listDueCandidates({now:now.toISOString(),limit});
   let reserved=0;
   for(const candidate of candidates){
    if(candidate.attempt&&!["failed"].includes(candidate.attempt.status))continue;
    const quote=await quoteResolver.resolve({accountId:candidate.accountId,planId:candidate.planId,interval:candidate.interval});
    if(!quote||quote.planId!==candidate.planId||quote.interval!==candidate.interval||!Number.isSafeInteger(quote.amountMinor)||quote.amountMinor<=0||typeof quote.currency!=="string"||!/^[A-Z]{3}$/.test(quote.currency))continue;
    const attempt=await renewalRepository.reserveAttempt({
     accountId:candidate.accountId,subscriptionId:candidate.subscriptionId,authorizationId:candidate.authorizationId,
     periodEnd:candidate.periodEnd,amountMinor:quote.amountMinor,currency:quote.currency,
     attemptId:randomUUID(),reference:"bai-renewal-"+randomUUID().replaceAll("-","")
    });
    if(attempt?.status==="reserved")reserved++;
   }
   const claimed=await renewalRepository.claimAttempts({now:now.toISOString(),limit});
   let succeeded=0,failed=0,pending=0;
   for(const attempt of claimed){
    try{
     if(!text(attempt.providerAccountId)){await renewalRepository.releasePending({attemptId:attempt.attemptId,authorizationUrl:attempt.authorizationUrl||null});pending++;continue;}
     await markPastDue(attempt);
     if(attempt.submittedAt){
      let outcome;
      try{outcome=await verifyAndApply(attempt);}
      catch(error){
       if(error?.code!=="PAYSTACK_TRANSACTION_NOT_FOUND")throw error;
       const envelope=await renewalRepository.getAuthorization({accountId:attempt.accountId,authorizationId:attempt.authorizationId});
       if(!envelope)throw Object.assign(new Error("Reusable card authorization is unavailable."),{code:"CARD_AUTHORIZATION_UNAVAILABLE"});
       const secret=authorizationVault.open({accountId:attempt.accountId,authorizationId:attempt.authorizationId,...envelope});
       const retry=await recurringAdapter.charge({reference:attempt.reference,authorizationCode:secret.authorizationCode,email:secret.email,amountMinor:attempt.amountMinor,currency:attempt.currency,accountId:attempt.accountId,subscriptionId:attempt.subscriptionId,attemptId:attempt.attemptId,periodEnd:attempt.periodEnd,providerAccountId:attempt.providerAccountId});
       if(retry.paused){await renewalRepository.releasePending({attemptId:attempt.attemptId,authorizationUrl:retry.authorizationUrl});pending++;continue;}
       outcome=await verifyAndApply(attempt);
      }
      if(outcome==="succeeded")succeeded++;else if(outcome==="failed")failed++;else pending++;
      continue;
     }
     const envelope=await renewalRepository.getAuthorization({accountId:attempt.accountId,authorizationId:attempt.authorizationId});
     if(!envelope)throw Object.assign(new Error("Reusable card authorization is unavailable."),{code:"CARD_AUTHORIZATION_UNAVAILABLE"});
     const secret=authorizationVault.open({accountId:attempt.accountId,authorizationId:attempt.authorizationId,...envelope});
     const initiated=await renewalRepository.markChargeInitiated({attemptId:attempt.attemptId});
     if(!initiated){pending++;continue;}
     const charge=await recurringAdapter.charge({
      reference:attempt.reference,authorizationCode:secret.authorizationCode,email:secret.email,
      amountMinor:attempt.amountMinor,currency:attempt.currency,accountId:attempt.accountId,
      subscriptionId:attempt.subscriptionId,attemptId:attempt.attemptId,periodEnd:attempt.periodEnd,providerAccountId:attempt.providerAccountId
     });
     if(charge.paused){
      await renewalRepository.releasePending({attemptId:attempt.attemptId,authorizationUrl:charge.authorizationUrl});
      pending++;continue;
     }
     const outcome=await verifyAndApply(attempt);
     if(outcome==="succeeded")succeeded++;else if(outcome==="failed")failed++;else pending++;
    }catch(error){
     await renewalRepository.releasePending({attemptId:attempt.attemptId,authorizationUrl:attempt.authorizationUrl||null});
     pending++;
    }
   }
   return Object.freeze({enabled:true,discovered:candidates.length,reserved,claimed:claimed.length,succeeded,failed,pending});
  }
 });
}
