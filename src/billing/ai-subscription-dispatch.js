import { createSubscriptionService } from "./subscriptions.js";
import { createPaystackSubscriptionCheckoutAdapter } from "./paystack-subscription-checkout-adapter.js";
import { createPaystackSubscriptionWebhookVerifier } from "./paystack-subscription-webhook-verifier.js";
import { createSubscriptionWebhookService } from "./payment-webhooks.js";
import { createPostgresSubscriptionRepositories } from "./postgres-subscription-repositories.js";
import { createSubscriptionCheckoutReconciler } from "./subscription-checkout-reconciler.js";
import { createSubscriptionCheckoutReturnVerifier } from "./subscription-checkout-return.js";
import { createHash } from "node:crypto";
import { createAiCardAuthorizationVault } from "./ai-card-authorization-vault.js";
import { createPaystackRecurringRenewalAdapter } from "./paystack-recurring-renewal-adapter.js";
import { createAiSubscriptionRenewalWorker } from "./ai-subscription-renewal-worker.js";

const json=(status,data)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const text=v=>typeof v==="string"&&v.trim().length>0;

export function createAiSubscriptionDispatch({pool,env=process.env,fetchImpl=fetch,resolveCentralPaystackAccount}={}) {
 if(!pool||typeof pool.query!=="function")throw new TypeError("A trusted database pool is required.");
 let service=null, checkout=null, webhook=null, repositories=null, checkoutReconciler=null, checkoutReturnVerifier=null, cardVault=null, renewalWorker=null, unavailable="AI_SUBSCRIPTIONS_NOT_CONFIGURED";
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
  if(text(env.BARKALMO_AI_CARD_AUTHORIZATION_KEY))cardVault=createAiCardAuthorizationVault({key:env.BARKALMO_AI_CARD_AUTHORIZATION_KEY,keyVersion:Number(env.BARKALMO_AI_CARD_AUTHORIZATION_KEY_VERSION||1)});
  checkout=createPaystackSubscriptionCheckoutAdapter({env,fetchImpl,quoteResolver,customerResolver,resolveCentralPaystackAccount,checkoutRepository:repositories.checkoutRepository});
  service=createSubscriptionService({repository:repositories.subscriptionRepository,planResolver,paymentAdapter:checkout});
  const persistRenewalAuthorization=async verified=>{
   if(!verified?.saveCardForRenewal)return {status:"not_requested"};
   const auth=verified.authorization;
   if(!auth||auth.reusable!==true||auth.channel!=="card")return {status:"unsupported_payment_channel"};
   if(!cardVault||!text(verified.customerEmail)||!text(auth.authorizationCode)||!text(auth.signature))return {status:"vault_not_configured"};
   const signatureHash=createHash("sha256").update(auth.signature).digest("hex");
   const idHex=signatureHash.slice(0,32).split("");idHex[12]="5";idHex[16]=((parseInt(idHex[16],16)&3)|8).toString(16);
   const authorizationId=idHex.join("").replace(/^(........)(....)(....)(....)(............)$/,"$1-$2-$3-$4-$5");
   const envelope=cardVault.seal({accountId:verified.accountId,authorizationId,value:{authorizationCode:auth.authorizationCode,email:verified.customerEmail}});
   const saved=await repositories.checkoutRepository.saveCardAuthorization({authorizationId,accountId:verified.accountId,providerAccountId:verified.providerAccountId,envelope,signatureHash,cardType:auth.cardType,last4:auth.last4,expMonth:auth.expMonth,expYear:auth.expYear,bank:auth.bank,countryCode:auth.countryCode});
   if(!saved?.authorizationId)return {status:"not_saved"};
   const consent=await repositories.checkoutRepository.enableRenewalConsent({accountId:verified.accountId,subscriptionId:verified.subscriptionId,authorizationId:saved.authorizationId,consentVersion:verified.renewalConsentVersion||"barkalmo-ai-recurring-v1"});
   return {status:"enabled",card:{authorizationId:saved.authorizationId,cardType:saved.cardType,last4:saved.last4,expMonth:saved.expMonth,expYear:saved.expYear},consent};
  };
  const graceDays=Number(env.BARKALMO_AI_SUBSCRIPTION_GRACE_DAYS);
  const resolveWebhookSecretKey=async({reference,currency})=>{
   const checkoutRecord=await repositories.checkoutRepository.getByReference({reference});
   const renewalRecord=checkoutRecord?null:await repositories.renewalRepository.getByReference({reference});
   const providerAccountId=checkoutRecord?.providerAccountId||renewalRecord?.providerAccountId;
   const paymentCurrency=checkoutRecord?.currency||renewalRecord?.currency||currency||"KES";
   if(!text(providerAccountId))throw new Error("Original Paystack account reference is unavailable.");
   const account=await resolveCentralPaystackAccount({currency:paymentCurrency,accountId:providerAccountId});
   return account?.credentials?.secretKey;
  };
  const webhookVerifier=createPaystackSubscriptionWebhookVerifier({resolveSecretKey:resolveWebhookSecretKey});
  webhook=createSubscriptionWebhookService({
   verifiers:{paystack:webhookVerifier,mpesa:{verify:async()=>{throw new Error("M-Pesa subscription webhook normalization is not configured.");}}},
   inbox:repositories.inbox,
   subscriptionResolver:async({subscriptionReference})=>{
    const c=await repositories.checkoutRepository.getByReference({reference:subscriptionReference});
    if(c)return {accountId:c.accountId,subscriptionId:c.subscriptionId,purpose:"barkalmo_subscription"};
    const renewal=await repositories.renewalRepository.getByReference({reference:subscriptionReference});
    return renewal?{accountId:renewal.accountId,subscriptionId:renewal.subscriptionId,purpose:"barkalmo_subscription_renewal"}:null;
   },
   onVerifiedPayment:async context=>{
    if(context.purpose==="barkalmo_subscription_renewal"){
     const attempt=await repositories.renewalRepository.getByReference({reference:context.providerReference});
     if(!attempt)throw Object.assign(new Error("Renewal attempt was not found."),{code:"RENEWAL_ATTEMPT_NOT_FOUND"});
     if(attempt.failureCode==="PERIOD_ALREADY_PAID")return;
     if(context.amountMinor!==attempt.amountMinor||context.currency!==attempt.currency)throw new Error("Signed renewal webhook amount or currency does not match the durable attempt.");
     const verifiedRenewal=await recurringAdapter.verify({reference:attempt.reference,amountMinor:attempt.amountMinor,currency:attempt.currency,accountId:attempt.accountId,subscriptionId:attempt.subscriptionId,attemptId:attempt.attemptId,periodEnd:attempt.periodEnd,providerAccountId:attempt.providerAccountId});
     if(!verifiedRenewal.verified)throw new Error("Recurring payment verification failed.");
     const applied=await service.applyVerifiedPayment({accountId:attempt.accountId,subscriptionId:attempt.subscriptionId,providerReference:verifiedRenewal.reference,paidAt:verifiedRenewal.paidAt});
     if(!applied)throw new Error("Verified recurring payment could not be applied.");
     await repositories.renewalRepository.markSucceeded({attemptId:attempt.attemptId,paidAt:verifiedRenewal.paidAt,providerTransactionId:verifiedRenewal.providerTransactionId});
     return;
    }
    const verified=await checkout.verifyCheckout({reference:context.providerReference,accountId:context.accountId,subscriptionId:context.subscriptionId});
    if(!verified.verified||verified.amountMinor!==context.amountMinor||verified.currency!==context.currency)throw new Error("Provider verification did not match the signed webhook.");
    const applied=await service.applyVerifiedPayment({accountId:context.accountId,subscriptionId:context.subscriptionId,providerReference:verified.reference,paidAt:verified.paidAt});
    if(!applied)throw new Error("Verified payment could not be applied to the subscription.");
    await repositories.checkoutRepository.recordVerified({reference:verified.reference,paidAt:verified.paidAt,providerTransactionId:verified.providerTransactionId});
    await persistRenewalAuthorization(verified);
   },
   onPaymentFailure:async context=>{
    if(!Number.isSafeInteger(graceDays)||graceDays<1||graceDays>30)throw new Error("Subscription grace period is not configured; failure is retained for operator reconciliation.");
    if(context.purpose==="barkalmo_subscription_renewal"){
     const attempt=await repositories.renewalRepository.getByReference({reference:context.providerReference});
     if(!attempt)throw Object.assign(new Error("Renewal attempt was not found."),{code:"RENEWAL_ATTEMPT_NOT_FOUND"});
     if(context.amountMinor!==attempt.amountMinor||context.currency!==attempt.currency)throw new Error("Signed renewal failure amount or currency does not match the durable attempt.");
     const failedVerification=await recurringAdapter.verify({reference:attempt.reference,amountMinor:attempt.amountMinor,currency:attempt.currency,accountId:attempt.accountId,subscriptionId:attempt.subscriptionId,attemptId:attempt.attemptId,periodEnd:attempt.periodEnd,providerAccountId:attempt.providerAccountId});
     if(failedVerification.verified||failedVerification.status!=="failed")throw new Error("Recurring failure webhook did not match a server-verified failed transaction.");
     await repositories.renewalRepository.markFailed({attemptId:attempt.attemptId,attemptNumber:attempt.attemptNumber,failureCode:"PAYSTACK_CHARGE_FAILED"});
    }
    const current=await service.get({accountId:context.accountId,subscriptionId:context.subscriptionId});
    if(current?.status==="active")await service.markPastDue({accountId:context.accountId,subscriptionId:context.subscriptionId,graceEndsAt:new Date(Date.now()+graceDays*86400000).toISOString()});
   }
  });
  checkoutReconciler=createSubscriptionCheckoutReconciler({
   checkoutRepository:repositories.checkoutRepository,
   checkoutAdapter:checkout,
   subscriptionService:service,
   onVerifiedPayment:persistRenewalAuthorization
  });
  checkoutReturnVerifier=createSubscriptionCheckoutReturnVerifier({
   checkoutRepository:repositories.checkoutRepository,
   checkoutAdapter:checkout,
   subscriptionService:service,
   onVerifiedPayment:persistRenewalAuthorization
  });
  const recurringAdapter=createPaystackRecurringRenewalAdapter({env,fetchImpl,resolveCentralPaystackAccount});
  renewalWorker=createAiSubscriptionRenewalWorker({renewalRepository:repositories.renewalRepository,recurringAdapter,authorizationVault:cardVault,quoteResolver,subscriptionService:service,env,graceDays});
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
    if(body.autoRenewConsent===true&&body.renewalConsentVersion!=="barkalmo-ai-recurring-v1")return json(400,{error:{code:"RENEWAL_CONSENT_VERSION_REQUIRED"}});
    const result=await service.start({accountId,planId:body.planId,interval:body.interval,idempotencyKey:body.idempotencyKey,saveCardForRenewal:body.autoRenewConsent===true,renewalConsentVersion:body.autoRenewConsent===true?body.renewalConsentVersion:null});
    if(result.checkout?.paymentDetected) {
     const settled=await checkoutReturnVerifier.verify({accountId,reference:result.checkout.reference,subscriptionId:result.subscription.id});
     return json(settled.verified?200:202,{data:{...settled,checkout:result.checkout}});
    }
    return json(201,{data:result});
   }
   if(body.action==="verify"||body.action==="verify_reference") {
    if(!text(body.reference)|| (body.action==="verify"&&!text(body.subscriptionId)))return json(400,{error:{code:"INVALID_VERIFICATION_REQUEST"}});
    const settled=await checkoutReturnVerifier.verify({accountId,reference:body.reference,subscriptionId:body.action==="verify"?body.subscriptionId:null});
    return json(settled.verified?200:202,{data:settled});
   }
   if(body.action==="billing_overview") {
    const subscriptions=await service.list({accountId,limit:50});
    const cards=await repositories.checkoutRepository.listCardAuthorizations({accountId});
    const renewalConsents=[];for(const sub of subscriptions){const consent=await repositories.checkoutRepository.getRenewalConsent({accountId,subscriptionId:sub.id});if(consent)renewalConsents.push(consent);}
    const renewalAttempts=await repositories.renewalRepository.listForAccount({accountId,limit:50});
    const plans=catalogue.plans.filter(p=>p.id!=="free"&&p.products?.["barkalmo-ai"]).map(p=>{const productPrices=p.products?.["barkalmo-ai"]?.prices||{},prices=p.prices||{};const month=prices.month||productPrices.month,year=prices.year||productPrices.year;return {id:p.id,name:p.name||p.label||p.id,month:month&&Number.isSafeInteger(month.amountMinor)&&typeof month.currency==="string"?{amountMinor:month.amountMinor,currency:month.currency}:null,year:year&&Number.isSafeInteger(year.amountMinor)&&typeof year.currency==="string"?{amountMinor:year.amountMinor,currency:year.currency}:null};}).filter(p=>p.month||p.year);
    return json(200,{data:{subscriptions,cards,renewalConsents,renewalAttempts,plans,autoRenewChargesEnabled:renewalWorker?.enabled===true}});
   }
   if(body.action==="list_renewal_attempts") {
    const items=await repositories.renewalRepository.listForAccount({accountId,limit:50});
    return json(200,{data:items});
   }
   if(body.action==="list_payment_methods") {
    const cards=await repositories.checkoutRepository.listCardAuthorizations({accountId});
    const consents=[];for(const sub of await service.list({accountId,limit:50})){const consent=await repositories.checkoutRepository.getRenewalConsent({accountId,subscriptionId:sub.id});if(consent)consents.push(consent);}
    return json(200,{data:{cards,renewalConsents:consents}});
   }
   if(body.action==="disable_auto_renew") {
    if(!text(body.subscriptionId))return json(400,{error:{code:"SUBSCRIPTION_ID_REQUIRED"}});
    const result=await repositories.checkoutRepository.revokeRenewalConsent({accountId,subscriptionId:body.subscriptionId});
    return json(200,{data:{revoked:Boolean(result),consent:result}});
   }
   if(body.action==="remove_card") {
    if(!text(body.authorizationId))return json(400,{error:{code:"AUTHORIZATION_ID_REQUIRED"}});
    const result=await repositories.checkoutRepository.removeCardAuthorization({accountId,authorizationId:body.authorizationId});
    return json(result?200:404,{data:{removed:Boolean(result),card:result}});
   }
   if(body.action==="cancel") {
    if(!text(body.subscriptionId))return json(400,{error:{code:"SUBSCRIPTION_ID_REQUIRED"}});
    const result=await service.cancel({accountId,subscriptionId:body.subscriptionId,atPeriodEnd:body.atPeriodEnd!==false});
    if(result)await repositories.checkoutRepository.revokeRenewalConsent({accountId,subscriptionId:body.subscriptionId});
    return json(result?200:404,{data:result});
   }
   if(body.action==="change_plan") {
    const result=await service.changePlan({accountId,subscriptionId:body.subscriptionId,planId:body.planId,interval:body.interval,effectiveAt:body.effectiveAt||"period_end"});
    if(result)await repositories.checkoutRepository.revokeRenewalConsent({accountId,subscriptionId:body.subscriptionId});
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
 dispatch.runRenewals=async ({limit=25}={})=>renewalWorker?renewalWorker.runOnce({limit}):({enabled:false,unavailable});
 return dispatch;
}
