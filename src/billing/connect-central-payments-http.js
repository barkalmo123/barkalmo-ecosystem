import {createHmac,createHash,timingSafeEqual,createCipheriv,createDecipheriv,randomBytes} from "node:crypto";
const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers:H});
const text=v=>typeof v==="string"&&v.trim().length>0;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function bearer(req,secret){const got=req.headers.get("x-barkalmo-service-authorization")||"";if(!text(secret)||!got.startsWith("Bearer "))return false;const a=Buffer.from(got.slice(7)),b=Buffer.from(secret);return a.length===b.length&&timingSafeEqual(a,b);}
function parse(req){try{const b=JSON.parse(new TextDecoder().decode(req.body));return b&&typeof b==="object"&&!Array.isArray(b)?b:null;}catch{return null;}}
function fail(status,code,message){return reply(status,{error:{code,message}});}
function encryptionKey(env){const value=env.BARKALMO_PAYMENT_CREDENTIALS_ENCRYPTION_KEY;if(typeof value!=="string"||!/^[a-f0-9]{64}$/i.test(value))throw new Error("Central payment encryption key is not configured.");return Buffer.from(value,"hex");}
function sealToken(value,env){const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",encryptionKey(env),iv),data=Buffer.concat([cipher.update(value,"utf8"),cipher.final()]);return {ciphertext:data.toString("base64"),iv:iv.toString("base64"),tag:cipher.getAuthTag().toString("base64")};}
function openToken(row,env){const decipher=createDecipheriv("aes-256-gcm",encryptionKey(env),Buffer.from(row.subscription_token_iv,"base64"));decipher.setAuthTag(Buffer.from(row.subscription_token_auth_tag,"base64"));return Buffer.concat([decipher.update(Buffer.from(row.subscription_token_ciphertext,"base64")),decipher.final()]).toString("utf8");}
export function createConnectCentralPaymentsDispatch({pool,env=process.env,fetchImpl=fetch,resolveCentralPaystackAccount}={}){
 if(!pool?.query||typeof fetchImpl!=="function"||typeof resolveCentralPaystackAccount!=="function")throw new TypeError("Connect payments require the central database, Paystack resolver and fetch.");
 return async function dispatch(route,req){
  const id=route?.id;
  if(id==="connect-account-email-resolve"){
   if(req.method!=="POST"||req.pathname!=="/v1/internal/accounts/resolve-email")return fail(404,"ROUTE_NOT_FOUND","Route not found.");
   if(!bearer(req,env.BARKALMO_CONNECT_ACCOUNT_SERVICE_TOKEN))return fail(401,"UNAUTHORIZED","Central Account service authentication failed.");
   const b=parse(req);if(!b||Object.keys(b).some(k=>k!=="centralSubject")||!UUID.test(String(b.centralSubject||"")))return fail(400,"INVALID_SUBJECT","A valid Central Account subject is required.");
   const q=await pool.query("select email from auth.users where id=$1::uuid and email_confirmed_at is not null and email is not null",[b.centralSubject]);
   return q.rows?.[0]?.email?reply(200,{email:q.rows[0].email,verified:true}):fail(404,"VERIFIED_EMAIL_NOT_FOUND","No verified email is available for this account.");
  }
  if(id==="connect-creator-checkout"){
   if(req.method!=="POST"||req.pathname!=="/v1/connect/creator-subscriptions/checkout")return fail(404,"ROUTE_NOT_FOUND","Route not found.");
   if(!bearer(req,env.BARKALMO_CONNECT_PAYMENT_SERVICE_TOKEN))return fail(401,"UNAUTHORIZED","Connect payment service authentication failed.");
   const b=parse(req),key=req.headers.get("idempotency-key")||"";
   if(!b||b.module!=="connect"||!UUID.test(String(b.subscriptionId||""))||!UUID.test(String(b.creatorSubject||""))||!UUID.test(String(b.subscriberSubject||""))||!Number.isSafeInteger(b.amountMinor)||b.amountMinor<100||b.amountMinor>100000000||!/^[A-Z]{3}$/.test(String(b.currency||""))||!["weekly","monthly","yearly"].includes(b.billingInterval)||!text(key)||key.length>120)return fail(400,"INVALID_CHECKOUT","Creator subscription checkout details are invalid.");
   const returnUrl=String(b.returnUrl||"");let returnOrigin;
   try{returnOrigin=new URL(returnUrl).origin;}catch{return fail(400,"INVALID_RETURN_URL","A valid Connect return URL is required.");}
   let allowedOrigin;try{allowedOrigin=new URL(env.BARKALMO_CONNECT_PUBLIC_URL||"https://barkalmo-connect.onrender.com").origin;}catch{return fail(503,"CONNECT_URL_NOT_CONFIGURED","Central Connect URL is not configured.");}
   if(returnOrigin!==allowedOrigin)return fail(400,"INVALID_RETURN_URL","The return URL must use the approved Connect origin.");
   const existing=await pool.query("select provider_reference,checkout_url,status,connect_request_id,creator_subject,subscriber_subject,amount_minor,currency,billing_interval from billing_private.connect_creator_payment_requests where idempotency_key=$1",[key]);
   if(existing.rowCount){const x=existing.rows[0];if(String(x.connect_request_id)!==b.subscriptionId||String(x.creator_subject)!==b.creatorSubject||String(x.subscriber_subject)!==b.subscriberSubject||Number(x.amount_minor)!==b.amountMinor||String(x.currency).trim()!==b.currency||x.billing_interval!==b.billingInterval)return fail(409,"IDEMPOTENCY_CONFLICT","This idempotency key belongs to a different checkout request.");if(x.checkout_url&&x.provider_reference&&["initialized","paid"].includes(x.status))return reply(200,{checkoutUrl:x.checkout_url,reference:x.provider_reference,status:x.status});return fail(409,"IDEMPOTENCY_CONFLICT","This checkout key is already being processed or was previously used.");}
   const user=await pool.query("select email from auth.users where id=$1::uuid and email_confirmed_at is not null and email is not null",[b.subscriberSubject]);
   if(!user.rows?.[0]?.email)return fail(403,"VERIFIED_EMAIL_REQUIRED","A verified Central Account email is required for checkout.");
   const account=await resolveCentralPaystackAccount({currency:b.currency});
   let plan=await pool.query("select provider_plan_code from billing_private.connect_creator_subscription_plans where creator_subject=$1::uuid and amount_minor=$2 and currency=$3 and billing_interval=$4 and provider_account_id=$5",[b.creatorSubject,b.amountMinor,b.currency,b.billingInterval,account.accountId]);
   let planCode=plan.rows?.[0]?.provider_plan_code;
   if(!planCode){
    const planResponse=await fetchImpl("https://api.paystack.co/plan",{method:"POST",headers:{Authorization:"Bearer "+account.credentials.secretKey,"Content-Type":"application/json"},body:JSON.stringify({name:"Barkalmo Connect creator "+b.billingInterval+" membership",amount:b.amountMinor,interval:b.billingInterval==="yearly"?"annually":b.billingInterval,currency:b.currency}),signal:AbortSignal.timeout(12000)});
    const planData=await planResponse.json().catch(()=>({}));
    if(!planResponse.ok||planData.status!==true||!text(planData.data?.plan_code))return fail(502,"SUBSCRIPTION_PLAN_FAILED","Central Paystack could not create the recurring subscription plan.");
    planCode=planData.data.plan_code;
    await pool.query("insert into billing_private.connect_creator_subscription_plans(creator_subject,amount_minor,currency,billing_interval,provider_account_id,provider_plan_code) values($1::uuid,$2,$3,$4,$5,$6) on conflict(creator_subject,amount_minor,currency,billing_interval,provider_account_id) do nothing",[b.creatorSubject,b.amountMinor,b.currency,b.billingInterval,account.accountId,planCode]);
    const saved=await pool.query("select provider_plan_code from billing_private.connect_creator_subscription_plans where creator_subject=$1::uuid and amount_minor=$2 and currency=$3 and billing_interval=$4 and provider_account_id=$5",[b.creatorSubject,b.amountMinor,b.currency,b.billingInterval,account.accountId]);
    planCode=saved.rows?.[0]?.provider_plan_code||planCode;
   }
   const reservation=await pool.query("insert into billing_private.connect_creator_payment_requests(request_type,module,connect_request_id,creator_subject,subscriber_subject,amount_minor,currency,billing_interval,idempotency_key,provider_account_id,provider_plan_code,status,metadata) values($11,$12,$1::uuid,$2::uuid,$3::uuid,$4,$5,$6,$7,$8,$9,$13,$10::jsonb) on conflict(idempotency_key) do nothing returning id",[b.subscriptionId,b.creatorSubject,b.subscriberSubject,b.amountMinor,b.currency,b.billingInterval,key,account.accountId,planCode,JSON.stringify({returnUrl}),"subscription","connect","initialized"]);
   if(!reservation.rowCount)return fail(409,"IDEMPOTENCY_CONFLICT","Another checkout request already reserved this idempotency key.");
   const reference="BKC-"+b.subscriptionId.replace(/-/g,"")+"-"+createHash("sha256").update(key).digest("hex").slice(0,12);
   const response=await fetchImpl("https://api.paystack.co/transaction/initialize",{method:"POST",headers:{Authorization:"Bearer "+account.credentials.secretKey,"Content-Type":"application/json"},body:JSON.stringify({email:user.rows[0].email,amount:b.amountMinor,currency:b.currency,reference,plan:planCode,callback_url:returnUrl,metadata:{module:"connect",subscriptionId:b.subscriptionId,creatorSubject:b.creatorSubject,subscriberSubject:b.subscriberSubject,billingInterval:b.billingInterval}}),signal:AbortSignal.timeout(12000)});
   const data=await response.json().catch(()=>({}));
   if(!response.ok||data.status!==true||!text(data.data?.authorization_url)||!text(data.data?.reference)){await pool.query("update billing_private.connect_creator_payment_requests set status='failed',updated_at=now() where id=$1",[reservation.rows[0].id]);return fail(502,"PAYMENT_INITIALIZATION_FAILED","Central Paystack could not initialize this subscription.");}
   await pool.query("update billing_private.connect_creator_payment_requests set provider_reference=$2,checkout_url=$3,updated_at=now() where id=$1",[reservation.rows[0].id,data.data.reference,data.data.authorization_url]);
   return reply(201,{checkoutUrl:data.data.authorization_url,reference:data.data.reference,status:"initialized"});
  }
  if(id==="connect-creator-subscription-cancel"){
   if(req.method!=="POST"||req.pathname!=="/v1/connect/creator-subscriptions/cancel")return fail(404,"ROUTE_NOT_FOUND","Route not found.");
   if(!bearer(req,env.BARKALMO_CONNECT_PAYMENT_SERVICE_TOKEN))return fail(401,"UNAUTHORIZED","Connect payment service authentication failed.");
   const b=parse(req);if(!b||Object.keys(b).some(k=>!["subscriptionId","subscriberSubject","providerReference"].includes(k))||!UUID.test(String(b.subscriptionId||""))||!UUID.test(String(b.subscriberSubject||"")))return fail(400,"INVALID_CANCELLATION","Subscription cancellation details are invalid.");
   const q=await pool.query("select * from billing_private.connect_creator_payment_requests where request_type=$3 and connect_request_id=$1::uuid and subscriber_subject=$2::uuid order by created_at desc limit 1",[b.subscriptionId,b.subscriberSubject,"subscription"]);
   if(!q.rowCount)return fail(404,"SUBSCRIPTION_NOT_FOUND","Central subscription record was not found.");
   const row=q.rows[0];if(row.status==="cancelled")return reply(200,{cancelled:true,status:"cancelled"});
   if(!row.provider_subscription_code||!row.subscription_token_ciphertext)return fail(409,"SUBSCRIPTION_NOT_READY","Paystack has not supplied the secure recurring cancellation token yet.");
   const account=await resolveCentralPaystackAccount({currency:row.currency,accountId:row.provider_account_id});let emailToken;
   try{emailToken=openToken(row,env);}catch{return fail(503,"SUBSCRIPTION_TOKEN_UNAVAILABLE","The encrypted Paystack cancellation token could not be opened.");}
   const response=await fetchImpl("https://api.paystack.co/subscription/disable",{method:"POST",headers:{Authorization:"Bearer "+account.credentials.secretKey,"Content-Type":"application/json"},body:JSON.stringify({code:row.provider_subscription_code,token:emailToken}),signal:AbortSignal.timeout(12000)});
   const data=await response.json().catch(()=>({}));if(!response.ok||data.status!==true)return fail(502,"SUBSCRIPTION_CANCELLATION_FAILED","Paystack did not confirm subscription cancellation.");
   await pool.query("update billing_private.connect_creator_payment_requests set status=$2,updated_at=now() where id=$1",[row.id,"cancelled"]);
   return reply(200,{cancelled:true,status:"cancelled"});
  }
  if(id==="connect-creator-payout-request"){
   if(req.method!=="POST"||req.pathname!=="/v1/connect/creator-payouts")return fail(404,"ROUTE_NOT_FOUND","Route not found.");
   if(!bearer(req,env.BARKALMO_CONNECT_PAYMENT_SERVICE_TOKEN))return fail(401,"UNAUTHORIZED","Connect payment service authentication failed.");
   const b=parse(req),key=req.headers.get("idempotency-key")||"";
   if(!b||b.module!=="connect"||!UUID.test(String(b.payoutRequestId||""))||!UUID.test(String(b.creatorSubject||""))||!Number.isSafeInteger(b.amountMinor)||b.amountMinor<100||! /^[A-Z]{3}$/.test(String(b.currency||""))||!text(key))return fail(400,"INVALID_PAYOUT","Creator payout request is invalid.");
   const existing=await pool.query("select provider_reference,status,connect_request_id,creator_subject,amount_minor,currency from billing_private.connect_creator_payment_requests where idempotency_key=$1",[key]);
   if(existing.rowCount){const x=existing.rows[0];if(String(x.connect_request_id)!==b.payoutRequestId||String(x.creator_subject)!==b.creatorSubject||Number(x.amount_minor)!==b.amountMinor||String(x.currency).trim()!==b.currency)return fail(409,"IDEMPOTENCY_CONFLICT","This idempotency key belongs to a different payout request.");return reply(200,{reference:x.provider_reference,status:x.status});}
   const reference="BKP-"+b.payoutRequestId.replace(/-/g,"");
   await pool.query(`insert into billing_private.connect_creator_payment_requests(request_type,module,connect_request_id,creator_subject,amount_minor,currency,idempotency_key,provider_reference,status,metadata)
    values('payout','connect',$1::uuid,$2::uuid,$3,$4,$5,$6,'review','{"settlement":"awaiting_verified_beneficiary_and_finance_approval"}'::jsonb)`,[b.payoutRequestId,b.creatorSubject,b.amountMinor,b.currency,key,reference]);
   return reply(202,{reference,status:"review",message:"Payout request is queued for verified-beneficiary and finance approval; no transfer has been initiated."});
  }
  if(id==="connect-creator-paystack-webhook"){
   if(req.method!=="POST"||req.pathname!=="/webhooks/paystack/connect-creators")return fail(404,"ROUTE_NOT_FOUND","Route not found.");
   const raw=req.rawBody instanceof Uint8Array?Buffer.from(req.rawBody):req.body instanceof Uint8Array?Buffer.from(req.body):Buffer.alloc(0);
   let event;try{event=JSON.parse(raw.toString("utf8"));}catch{return fail(400,"INVALID_WEBHOOK","Webhook payload is invalid.");}
   if(event?.event==="subscription.create"){
    const planCode=event.data?.plan?.plan_code||event.data?.plan_code,email=event.data?.customer?.email;
    if(!text(planCode)||!text(email))return reply(200,{received:true,ignored:true});
    const linked=await pool.query("select p.* from billing_private.connect_creator_payment_requests p join auth.users u on u.id=p.subscriber_subject where p.request_type=$1 and p.provider_plan_code=$2 and lower(u.email)=lower($3) and p.status in ($4,$5) order by p.created_at desc limit 1",["subscription",planCode,email,"initialized","paid"]);
    if(!linked.rowCount)return reply(200,{received:true,ignored:true});
    const row=linked.rows[0],account=await resolveCentralPaystackAccount({currency:row.currency,accountId:row.provider_account_id});
    const signature=req.headers.get("x-paystack-signature")||"",expected=createHmac("sha512",account.credentials.secretKey).update(raw).digest("hex"),a=Buffer.from(signature),z=Buffer.from(expected);
    if(a.length!==z.length||!timingSafeEqual(a,z))return fail(401,"INVALID_WEBHOOK_SIGNATURE","Paystack signature is invalid.");
    const code=event.data?.subscription_code,token=event.data?.email_token;if(!text(code)||!text(token))return fail(422,"SUBSCRIPTION_TOKEN_MISSING","Paystack subscription event did not include its cancellation token.");
    const sealed=sealToken(token,env);
    await pool.query("update billing_private.connect_creator_payment_requests set provider_subscription_code=$2,subscription_token_ciphertext=$3,subscription_token_iv=$4,subscription_token_auth_tag=$5,updated_at=now() where id=$1",[row.id,code,sealed.ciphertext,sealed.iv,sealed.tag]);
    return reply(200,{received:true,subscriptionLinked:true});
   }
   const reference=event?.data?.reference;if(event?.event!=="charge.success"||!text(reference))return reply(200,{received:true,ignored:true});
   const payment=await pool.query("select * from billing_private.connect_creator_payment_requests where request_type=$4 and (provider_reference=$1 or provider_subscription_code=$2 or (provider_plan_code=$3 and subscriber_subject=(select id from auth.users where lower(email)=lower($5) and email_confirmed_at is not null limit 1))) order by created_at desc limit 1",[reference,event.data?.subscription?.subscription_code||"",event.data?.plan?.plan_code||event.data?.plan_code||"","subscription",event.data?.customer?.email||""]);
   if(!payment.rowCount)return reply(200,{received:true,ignored:true});
   const row=payment.rows[0],account=await resolveCentralPaystackAccount({currency:row.currency,accountId:row.provider_account_id});
   const signature=req.headers.get("x-paystack-signature")||"",expected=createHmac("sha512",account.credentials.secretKey).update(raw).digest("hex"),a=Buffer.from(signature),z=Buffer.from(expected);
   if(a.length!==z.length||!timingSafeEqual(a,z))return fail(401,"INVALID_WEBHOOK_SIGNATURE","Paystack signature is invalid.");
   if(Number(event.data.amount)!==Number(row.amount_minor)||String(event.data.currency).toUpperCase()!==String(row.currency).trim())return fail(409,"PAYMENT_MISMATCH","Verified payment amount or currency does not match the subscription.");
   const verify=await fetchImpl("https://api.paystack.co/transaction/verify/"+encodeURIComponent(reference),{headers:{Authorization:"Bearer "+account.credentials.secretKey},signal:AbortSignal.timeout(12000)});
   const verified=await verify.json().catch(()=>({}));
   if(!verify.ok||verified.status!==true||verified.data?.status!=="success"||Number(verified.data?.amount)!==Number(row.amount_minor)||String(verified.data?.currency).toUpperCase()!==String(row.currency).trim())return fail(409,"PAYMENT_NOT_SETTLED","Paystack could not verify a settled payment.");
   const payload={event:"creator.subscription.paid",subscriptionId:row.connect_request_id,paymentReference:reference,amountMinor:Number(row.amount_minor),currency:String(row.currency).trim()};
   const timestamp=String(Math.floor(Date.now()/1000)),body=JSON.stringify(payload),secret=env.BARKALMO_CONNECT_CREATOR_WEBHOOK_SECRET;
   if(!text(secret))return fail(503,"CONNECT_WEBHOOK_NOT_CONFIGURED","Connect creator webhook secret is not configured.");
   const signatureConnect=createHmac("sha256",secret).update(timestamp+"."+body).digest("hex");
   const target=new URL("/api/internal/payments/creator-webhook",env.BARKALMO_CONNECT_WORKSPACE_URL||"https://barkalmo-connect.onrender.com");
   const delivered=await fetchImpl(target,{method:"POST",headers:{"Content-Type":"application/json","x-barkalmo-timestamp":timestamp,"x-barkalmo-signature":signatureConnect},body,signal:AbortSignal.timeout(12000)});
   if(!delivered.ok)return fail(503,"CONNECT_RECONCILIATION_FAILED","Payment is settled but Connect reconciliation must be retried.");
   await pool.query("update billing_private.connect_creator_payment_requests set status='paid',updated_at=now() where id=$1",[row.id]);
   const digest=createHash("sha256").update(raw).digest("hex");
   await pool.query("insert into billing_private.connect_creator_payment_events(provider_reference,event_type,payload_hash) values($1,$2,$3) on conflict do nothing",[reference,event.event,digest]);
   return reply(200,{received:true,reconciled:true});
  }
  return fail(404,"ROUTE_NOT_FOUND","Route not found.");
 };
}
