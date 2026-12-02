import {createHmac,timingSafeEqual} from "node:crypto";
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const text=v=>typeof v==="string"&&v.trim().length>0;
const equal=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
/** Provider-neutral signed callback verifier. Configure secret and parser in Super Admin/server vault. */
export function createDisbursementProviderCallback({repository,provider,secret,signatureHeader="x-provider-signature",clock=()=>new Date(),maxAgeSeconds=300}={}){
 if(!repository?.recordVerifiedPayment||!text(provider)||!text(secret))throw new TypeError("A provider, secret and verified-payment repository are required.");
 return Object.freeze({
  async handle({rawBody,headers={},actorId="provider:webhook"}={}){
   if(!(rawBody instanceof Uint8Array)||!rawBody.length||rawBody.length>1024*1024)fail("INVALID_CALLBACK_BODY","Provider callback body is invalid.");
   const signature=headers[signatureHeader]??headers[signatureHeader.toLowerCase()];
   if(!text(signature))fail("INVALID_PROVIDER_SIGNATURE","Provider signature is missing.");
   const expected=createHmac("sha256",secret).update(rawBody).digest("hex");
   const supplied=signature.replace(/^sha256=/i,"").trim().toLowerCase();
   if(!/^[a-f0-9]{64}$/.test(supplied)||!equal(expected,supplied))fail("INVALID_PROVIDER_SIGNATURE","Provider signature verification failed.");
   let event;try{event=JSON.parse(Buffer.from(rawBody).toString("utf8"));}catch{fail("INVALID_CALLBACK_BODY","Provider callback is not valid JSON.");}
   if(!event||typeof event!=="object"||Array.isArray(event)||event.status!=="paid"||!text(event.eventId)||!text(event.reference)||!Number.isSafeInteger(event.amountMinor)||event.amountMinor<=0||!/^[A-Z]{3}$/.test(event.currency??"")||!text(event.paidAt))fail("INVALID_PROVIDER_EVENT","Signed callback is missing required normalized payment fields.");
   const paidAt=new Date(event.paidAt);if(!Number.isFinite(paidAt.getTime())||Math.abs(clock().getTime()-paidAt.getTime())>maxAgeSeconds*1000)fail("STALE_PROVIDER_EVENT","Provider payment timestamp is outside the accepted window.");
   return repository.recordVerifiedPayment({provider,providerEventId:event.eventId,providerReference:event.reference,amountMinor:event.amountMinor,currency:event.currency,paidAt:paidAt.toISOString(),verifiedAt:clock().toISOString(),verifiedBy:actorId,rawEvent:event});
  }
 });
}
