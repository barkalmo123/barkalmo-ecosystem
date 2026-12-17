import { createSubscriptionService } from "./subscriptions.js";
import { createPaystackSubscriptionCheckoutAdapter } from "./paystack-subscription-checkout-adapter.js";
import { createPaystackSubscriptionWebhookVerifier } from "./paystack-subscription-webhook-verifier.js";
import { createSubscriptionWebhookService } from "./payment-webhooks.js";
import { createPostgresSubscriptionRepositories } from "./postgres-subscription-repositories.js";
import { createSubscriptionCheckoutReconciler } from "./subscription-checkout-reconciler.js";

const json=(status,data)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const text=v=>typeof v==="string"&&v.trim().length>0;

export function createAiSubscriptionDispatch({pool,env=process.env,fetchImpl=fetch}={}) {
 if(!pool||typeof pool.query!=="function")throw new TypeError("A trusted database pool is required.");
 let service=null, checkout=null, webhook=null, repositories=null, checkoutReconciler=null, unavailable="AI_SUBSCRIPTIONS_NOT_CONFIGURED";
 try {
  if(!text(env.BARKALMO_AI_PLAN_CATALOGUE_JSON))throw new Error("Plan catalogue unavailable.");
  const catalogue=JSON.parse(env.BARKALMO_AI_PLAN_CATALOGUE_JSON);
  if(!Array.isArray(catalogue.plans)||!catalogue.plans.some(p=>p.id==="free"))throw new Error("Free plan catalogue entry is required.");
  const byId=new Map(catalogue.plans.map(p=>[p.id,p]));
  const planResolver={
   async resolve({planId,interval}){
    const p=byId.get(planId),product=p?.products?.["barkalmo-ai"];
    const price=p?.prices?.[interval]||product?.prices?.[interval];
    if(!p||!product||!price||!Number.isSafeInteger(price.amountMinor)||price.amountMinor<=0||typeof price.currency!=="string"||!/^[A-Z]{3}$/.test(price.currency))return null;
    return {id:p.id,products:p.products||{},prices:p.prices||{}};
   },
   async resolveFree(){const p=byId.get("free");return p?{id:p.id,products:p.products||{}}:null;}
  };
  const quoteResolver={async resolve({accountId,planId,interval}){
   const p=byId.get(planId),product=p?.products?.["barkalmo-ai"];
   const price=p?.prices?.[interval]||product?.prices?.[interval];
   if(!price||!Number.isSafeInteger(price.amountMinor)||price.amountMinor<=0||typeof price.currency!=="string"||!/^[A-Z]{3}$/.test(price.currency))return null;
   return {accountId,planId,interval,amountMinor:price.amountMinor,currency:price.currency};
  }};
  const customerResolver={async resolve({accountId}){const q=await pool.query("select email from auth.users where id=$1::uuid and email_confirmed_at is not null",[accountId]);return q.rows[0]?.email?{email:q.rows[0].email}:null;}};
  repositories=createPostgresSubscriptionRepositories({pool});
  checkout=createPaystackSubscriptionCheckoutAdapter({env,fetchImpl,quoteResolver,customerResolver,checkoutRepository:repositories.checkoutRepository});
  service=createSubscriptionService({repository:repositories.subscriptionRepository,planResolver,paymentAdapter:checkout});
  const graceDays=Number(env.BARKALMO_AI_SUBSCRIPTION_GRACE_DAYS);
  const webhookVerifier=createPaystackSubscriptionWebhookVerifier({secretKey:env.BARKALMO_PAYSTACK_SECRET_KEY});
  webhook=createSubscriptionWebhookService({
   verifiers:{paystack:webhookVerifier,mpesa:{verify:async()=>{throw new Error("M-Pesa subscription webhook normalization is not configured.");}}},
   inbox:repositories.inbox,
   subscriptionResolver:async({subscriptionReference})=>{
    const c=await repositories.checkoutRepository.getByReference({reference:subscriptionReference});
    return c?{accountId:c.accountId,subscriptionId:c.subscriptionId}:null;
   },
   onVerifiedPayment:async context=>{
    const verified=await checkout.verifyCheckout({reference:context.providerReference,accountId:context.accountId,subscriptionId:context.subscriptionId});
    if(!verified.verified||verified.amountMinor!==context.amountMinor||verified.currency!==context.currency)throw new Error("Provider verification did not match the signed webhook.");
    const applied=await service.applyVerifiedPayment({accountId:context.accountId,subscriptionId:context.subscriptionId,providerReference:verified.reference,paidAt:verified.paidAt});
    if(!applied)throw new Error("Verified payment could not be applied to the subscription.");
    await repositories.checkoutRepository.recordVerified({reference:verified.reference,paidAt:verified.paidAt,providerTransactionId:verified.providerTransactionId});
   },
   onPaymentFailure:async context=>{
    if(!Number.isSafeInteger(graceDays)||graceDays<1||graceDays>30)throw new Error("Subscription grace period is not configured; failure is retained for operator reconciliation.");
    const current=await service.get({accountId:context.accountId,subscriptionId:context.subscriptionId});
    if(current?.status==="active")await service.markPastDue({accountId:context.accountId,subscriptionId:context.subscriptionId,graceEndsAt:new Date(Date.now()+graceDays*86400000).toISOString()});
   }
  });
  checkoutReconciler=createSubscriptionCheckoutReconciler({
   checkoutRepository:repositories.checkoutRepository,
   checkoutAdapter:checkout,
   subscriptionService:service
  });
  unavailable=null;
 } catch(error) { unavailable=error?.code||"AI_SUBSCRIPTIONS_NOT_CONFIGURED"; }
 const dispatch=async function dispatch(route,request) {
  if(route.id==="ai-subscription-paystack-webhook") {
   if(!webhook)return json(503,{error:{code:unavailable||"AI_SUBSCRIPTIONS_NOT_CONFIGURED"}});
   try { const result=await webhook.receive({provider:"paystack",headers:request.headers,rawBody:request.body});return json(200,{data:result}); }
   catch(error){return json(error?.code==="SIGNATURE_INVALID"?401:400,{error:{code:error?.code||"WEBHOOK_REJECTED"}});}
  }
  if(route.id!=="ai-subscriptions")return json(404,{error:{code:"ROUTE_NOT_FOUND"}});
  if(!service||!checkout)return json(503,{error:{code:unavailable||"AI_SUBSCRIPTIONS_NOT_CONFIGURED",message:"Subscription billing is not configured. No payment was initiated."}});
  const accountId=request.identity?.subject;
  if(!text(accountId))return json(401,{error:{code:"AUTHENTICATION_REQUIRED"}});
  if(request.method==="GET")return json(200,{data:await service.list({accountId,limit:50})});
  let body={};try{body=request.body?.length?JSON.parse(new TextDecoder().decode(request.body)):{};}catch{return json(400,{error:{code:"INVALID_JSON"} });}
  try {
   if(body.action==="start") {
    if(!text(body.idempotencyKey)||!/^[A-Za-z0-9_-]{8,100}$/.test(body.idempotencyKey)||!text(body.planId)||body.planId==="free"||!["month","year"].includes(body.interval))return json(400,{error:{code:"INVALID_SUBSCRIPTION_REQUEST"}});
    const result=await service.start({accountId,planId:body.planId,interval:body.interval,idempotencyKey:body.idempotencyKey});
    if(result.checkout?.paymentDetected) {
     const verified=await checkout.verifyCheckout({reference:result.checkout.reference,accountId,subscriptionId:result.subscription.id});
     if(!verified.verified)return json(202,{data:{subscription:result.subscription,checkout:result.checkout,verified:false}});
     const subscription=await service.applyVerifiedPayment({accountId,subscriptionId:result.subscription.id,providerReference:verified.reference,paidAt:verified.paidAt});
     if(subscription)await repositories.checkoutRepository.recordVerified({reference:verified.reference,paidAt:verified.paidAt,providerTransactionId:verified.providerTransactionId});
     return json(subscription?200:409,{data:{subscription,checkout:result.checkout,verified:true}});
    }
    return json(201,{data:result});
   }
   if(body.action==="verify") {
    if(!text(body.subscriptionId)||!text(body.reference))return json(400,{error:{code:"INVALID_VERIFICATION_REQUEST"}});
    const verified=await checkout.verifyCheckout({reference:body.reference,accountId,subscriptionId:body.subscriptionId});
    if(!verified.verified)return json(202,{data:{verified:false,status:verified.status}});
    const subscription=await service.applyVerifiedPayment({accountId,subscriptionId:body.subscriptionId,providerReference:verified.reference,paidAt:verified.paidAt});
    if(subscription)await repositories.checkoutRepository.recordVerified({reference:verified.reference,paidAt:verified.paidAt,providerTransactionId:verified.providerTransactionId});
    return json(subscription?200:409,{data:subscription,verified:true});
   }
   if(body.action==="cancel") {
    if(!text(body.subscriptionId))return json(400,{error:{code:"SUBSCRIPTION_ID_REQUIRED"}});
    const result=await service.cancel({accountId,subscriptionId:body.subscriptionId,atPeriodEnd:body.atPeriodEnd!==false});
    return json(result?200:404,{data:result});
   }
   if(body.action==="change_plan") {
    const result=await service.changePlan({accountId,subscriptionId:body.subscriptionId,planId:body.planId,interval:body.interval,effectiveAt:body.effectiveAt||"period_end"});
    return json(result?200:404,{data:result});
   }
   return json(400,{error:{code:"UNKNOWN_SUBSCRIPTION_ACTION"}});
  } catch(error) {
   const status=error?.code==="PAYSTACK_NOT_CONFIGURED"||error?.code==="PAYSTACK_CALLBACK_NOT_CONFIGURED"?503:400;
   return json(status,{error:{code:error?.code||"SUBSCRIPTION_OPERATION_FAILED",message:"The subscription operation could not be completed."}});
  }
 };
 dispatch.retryWebhooks=async ({limit=25}={})=>webhook?webhook.retryFailed({limit}):({claimed:0,processed:0,failed:0,unavailable});
 dispatch.reconcileCheckouts=async ({limit=25}={})=>checkoutReconciler?checkoutReconciler.runOnce({limit}):({checked:0,verified:0,retired:0,pending:0,failed:0,unavailable});
 return dispatch;
}
