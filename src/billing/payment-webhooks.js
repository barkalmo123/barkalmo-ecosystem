/**
 * Provider-neutral webhook inbox for Barkalmo subscription payments.
 * Signature verification and durable atomic idempotency are mandatory adapters.
 * Merchant payment events belong to the separate commerce financial boundary.
 */
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const record=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const PROVIDERS=new Set(["mpesa","paystack"]);
const TYPES=new Set(["subscription.payment_succeeded","subscription.payment_failed","subscription.refund_recorded"]);

export function createSubscriptionWebhookService({verifiers,inbox,subscriptionResolver,onVerifiedPayment,onPaymentFailure,clock=()=>new Date()}={}) {
 if(!record(verifiers)||!inbox||typeof subscriptionResolver!=="function"||
    typeof onVerifiedPayment!=="function"||typeof onPaymentFailure!=="function") {
   throw new TypeError("verifiers, inbox, subscriptionResolver, onVerifiedPayment and onPaymentFailure are required.");
 }
 if(typeof inbox.insertIfAbsent!=="function"||typeof inbox.markProcessed!=="function"||typeof inbox.markFailed!=="function") {
   throw new TypeError("Inbox must implement atomic insertIfAbsent, markProcessed and markFailed.");
 }
 for(const provider of PROVIDERS) if(!verifiers[provider]||typeof verifiers[provider].verify!=="function") {
   throw new TypeError("A signature verifier is required for "+provider+".");
 }
 async function processEvent(event) {
  const provider=event.provider;
  if(!event.subscriptionReference) fail("SUBSCRIPTION_REFERENCE_MISSING","Subscription reference is required.");
  const subscription=await subscriptionResolver({provider,subscriptionReference:event.subscriptionReference,providerReference:event.providerReference});
  if(!subscription||typeof subscription.accountId!=="string"||typeof subscription.subscriptionId!=="string") fail("SUBSCRIPTION_NOT_FOUND","Subscription could not be resolved.");
  const context=Object.freeze({accountId:subscription.accountId,subscriptionId:subscription.subscriptionId,provider,purpose:event.purpose||"barkalmo_subscription",eventId:event.eventId,providerReference:event.providerReference,amountMinor:event.amountMinor,currency:event.currency,occurredAt:event.occurredAt});
  if(event.type==="subscription.payment_succeeded") await onVerifiedPayment(context);
  else if(event.type==="subscription.payment_failed") await onPaymentFailure(context);
  else fail("UNSUPPORTED_EVENT_ACTION","Refund events are retained for reconciliation and require a separately approved refund workflow.");
 }
 return Object.freeze({
  async receive({provider,headers,rawBody}) {
   if(!PROVIDERS.has(provider)) fail("UNSUPPORTED_PROVIDER","Unsupported subscription payment provider.");
   if(!(rawBody instanceof Uint8Array)||rawBody.byteLength===0) fail("INVALID_BODY","Raw webhook bytes are required.");
   let event;
   try { event=await verifiers[provider].verify({headers,rawBody}); }
   catch { fail("SIGNATURE_INVALID","Webhook signature verification failed."); }
   if(!record(event)||event.provider!==provider||typeof event.eventId!=="string"||!event.eventId||
      !TYPES.has(event.type)||!record(event.data)) fail("INVALID_EVENT","Verified webhook event is not in the supported normalized format.");
   const occurredAt=new Date(event.occurredAt);
   if(!Number.isFinite(occurredAt.getTime())) fail("INVALID_EVENT_DATE","Verified event timestamp is invalid.");
   const safeEvent=Object.freeze({
    provider,purpose:event.purpose==="barkalmo_subscription_renewal"?"barkalmo_subscription_renewal":"barkalmo_subscription",eventId:event.eventId,type:event.type,occurredAt:occurredAt.toISOString(),
    providerReference:typeof event.providerReference==="string"?event.providerReference:null,
    subscriptionReference:typeof event.subscriptionReference==="string"?event.subscriptionReference:null,
    amountMinor:Number.isSafeInteger(event.amountMinor)&&event.amountMinor>=0?event.amountMinor:null,
    currency:typeof event.currency==="string"?event.currency.toUpperCase():null
   });
   const inserted=await inbox.insertIfAbsent({scope:"barkalmo_subscription",provider,eventId:event.eventId,event:safeEvent,receivedAt:clock().toISOString()});
   if(!inserted?.inserted) return Object.freeze({accepted:true,duplicate:true,eventId:event.eventId});
   try {
    await processEvent(safeEvent);
    await inbox.markProcessed({scope:"barkalmo_subscription",provider,eventId:event.eventId,processedAt:clock().toISOString()});
    return Object.freeze({accepted:true,duplicate:false,eventId:event.eventId,processed:true});
   } catch(error) {
    await inbox.markFailed({scope:"barkalmo_subscription",provider,eventId:event.eventId,failedAt:clock().toISOString(),reasonCode:typeof error?.code==="string"?error.code:"PROCESSING_FAILED"});
    throw error;
   }
  },
  async retryFailed({limit=25}={}) {
   if(typeof inbox.claimRetryable!=="function") throw new TypeError("Inbox retry claiming is not configured.");
   if(!Number.isInteger(limit)||limit<1||limit>100) throw new TypeError("Retry limit must be between 1 and 100.");
   const rows=await inbox.claimRetryable({scope:"barkalmo_subscription",limit,now:clock().toISOString()});
   let processed=0,failed=0;
   for(const row of rows||[]) {
    const event=row.event||row.event_payload;
    try {
     await processEvent(event);
     await inbox.markProcessed({scope:"barkalmo_subscription",provider:row.provider,eventId:row.event_id,processedAt:clock().toISOString()});
     processed++;
    } catch(error) {
     await inbox.markFailed({scope:"barkalmo_subscription",provider:row.provider,eventId:row.event_id,failedAt:clock().toISOString(),reasonCode:typeof error?.code==="string"?error.code:"PROCESSING_FAILED"});
     failed++;
    }
   }
   return Object.freeze({claimed:(rows||[]).length,processed,failed});
  }
 });
}
