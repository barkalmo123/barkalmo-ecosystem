import { createHmac, timingSafeEqual } from "node:crypto";

const text=v=>typeof v==="string"&&v.length>0;
export function createPaystackSubscriptionWebhookVerifier({resolveSecretKey}={}) {
 if(typeof resolveSecretKey!=="function")throw new TypeError("A pinned-account Paystack secret resolver is required.");
 return Object.freeze({
  async verify({headers,rawBody}) {
   const signature=headers?.get?.("x-paystack-signature") || headers?.["x-paystack-signature"];
   if(!text(signature)||!(rawBody instanceof Uint8Array)||rawBody.byteLength===0)throw new Error("Invalid Paystack webhook signature.");
   let payload;try{payload=JSON.parse(Buffer.from(rawBody).toString("utf8"));}catch{throw new Error("Invalid Paystack webhook payload.");}
   if(payload?.event!=="charge.success" && payload?.event!=="charge.failed")throw new Error("Unsupported Paystack event.");
   const data=payload.data;
   if(!data||typeof data.reference!=="string"||!data.reference)throw new Error("Paystack event reference is missing.");
   const metadata=data.metadata||{};
   if(!["barkalmo_subscription","barkalmo_subscription_renewal"].includes(metadata.purpose)||typeof metadata.account_id!=="string"||typeof metadata.subscription_id!=="string")throw new Error("Not a Barkalmo AI subscription payment.");
   if(metadata.purpose==="barkalmo_subscription_renewal"&&(typeof metadata.renewal_attempt_id!=="string"||typeof metadata.period_end!=="string"))throw new Error("Recurring renewal metadata is incomplete.");
   const secretKey=await resolveSecretKey({reference:data.reference,purpose:metadata.purpose,currency:typeof data.currency==="string"?data.currency.toUpperCase():"KES"});
   if(!text(secretKey))throw new Error("The original Paystack account for this webhook is unavailable.");
   const expected=createHmac("sha512",secretKey).update(rawBody).digest();
   let supplied;try{supplied=Buffer.from(signature,"hex");}catch{throw new Error("Invalid Paystack webhook signature.");}
   if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))throw new Error("Invalid Paystack webhook signature.");
   const occurredAt=new Date(data.paid_at||data.transaction_date||Date.now());
   if(!Number.isFinite(occurredAt.getTime()))throw new Error("Invalid Paystack event timestamp.");
   return Object.freeze({
    provider:"paystack",purpose:metadata.purpose,eventId:String(data.id||data.reference),type:payload.event==="charge.success"?"subscription.payment_succeeded":"subscription.payment_failed",
    occurredAt:occurredAt.toISOString(),providerReference:data.reference,subscriptionReference:data.reference,
    accountId:metadata.account_id,subscriptionId:metadata.subscription_id,planId:metadata.plan_id,interval:metadata.interval,
    data:Object.freeze({accountId:metadata.account_id,subscriptionId:metadata.subscription_id,planId:metadata.plan_id,interval:metadata.interval,renewalAttemptId:metadata.renewal_attempt_id,periodEnd:metadata.period_end}),
    amountMinor:Number.isSafeInteger(data.amount)?data.amount:null,currency:typeof data.currency==="string"?data.currency.toUpperCase():null
   });
  }
 });
}
