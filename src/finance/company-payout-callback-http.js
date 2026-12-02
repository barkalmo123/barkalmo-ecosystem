const H=Object.freeze({"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});
const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers:H});
const rails=Object.freeze({mpesa:"mpesa",bank:"bank"});
/** Public webhook ingress. Trust is delegated to the provider adapter's callback authentication
 * plus an independent provider settlement lookup; a webhook body alone can never mark paid. */
export function createCompanyPayoutCallbackDispatch({registry,repository,clock=()=>new Date()}={}){
 if(!registry?.getVerifier||typeof repository?.recordVerifiedPayment!=="function")throw new TypeError("Verified payout provider registry and repository are required.");
 return async(route,request)=>{
  if(route?.id!=="company-payout-provider-callback"||request?.method!=="POST")return reply(404,{error:{code:"ROUTE_NOT_FOUND"}});
  const match=String(request.pathname||"").match(/^\/v1\/finance\/payout-provider\/provider-callback\/(mpesa|bank)$/);
  if(!match)return reply(404,{error:{code:"ROUTE_NOT_FOUND"}});
  try{
   if(!(request.body instanceof Uint8Array)||request.body.length===0||request.body.length>1024*1024)return reply(400,{error:{code:"INVALID_CALLBACK_BODY"}});
   const verifier=await registry.getVerifier(rails[match[1]]);
   if(!verifier)return reply(503,{error:{code:"PAYOUT_PROVIDER_VERIFIER_UNAVAILABLE"}});
   const event=await verifier.verifyCallback({rawBody:request.body,headers:request.headers||{}});
   const paidAt=new Date(event.paidAt);
   if(!Number.isFinite(paidAt.getTime()))return reply(400,{error:{code:"INVALID_VERIFIED_PROVIDER_EVENT"}});
   const result=await repository.recordVerifiedPayment({provider:event.provider,providerEventId:event.eventId,providerReference:event.reference,amountMinor:event.amountMinor,currency:event.currency,paidAt:paidAt.toISOString(),verifiedAt:clock().toISOString(),verifiedBy:"provider:"+event.provider,evidenceReference:event.evidenceReference});
   return reply(200,{data:{accepted:true,status:result?.status||"verified_paid"}});
  }catch(error){
   const known=new Set(["INVALID_PROVIDER_SIGNATURE","INVALID_CALLBACK_BODY","PROVIDER_SETTLEMENT_NOT_VERIFIED","PROVIDER_PAYMENT_MISMATCH","PROVIDER_EVENT_COLLISION","DISBURSEMENT_NOT_FOUND","STALE_PROVIDER_EVENT"]);
   return reply(known.has(error?.code)?409:502,{error:{code:known.has(error?.code)?error.code:"PAYOUT_CALLBACK_REJECTED"}});
  }
 };
}
