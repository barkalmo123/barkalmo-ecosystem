import {randomUUID} from "node:crypto";
const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:H});
const fail=(code,message,status=400)=>{throw Object.assign(new Error(message),{code,status});};
const parse=bytes=>{if(!(bytes instanceof Uint8Array))fail("INVALID_JSON","A JSON body is required.");try{const v=JSON.parse(new TextDecoder().decode(bytes));if(!v||typeof v!=="object"||Array.isArray(v))throw 0;return v;}catch{fail("INVALID_JSON","The body must be a JSON object.");}};
const required=(v,label,max=240)=>{if(typeof v!=="string"||!v.trim()||v.trim().length>max)fail("INVALID_INPUT",label+" is required.");return v.trim();};
export function createMerchantPaymentReviewDispatch({pool,idFactory=randomUUID}={}){
 if(!pool||typeof pool.connect!=="function"||typeof pool.query!=="function")throw new TypeError("A PostgreSQL pool is required.");
 return async function dispatch(route,request){
  if(route.id!=="commerce-merchant-payment-account-review"||route.productId!=="admin")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  const actor=request.identity?.subject;if(!actor)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  try{
   if(request.method==="GET"&&request.pathname==="/v1/admin/commerce/merchant-payment-accounts"){
    const q=await pool.query("select a.payment_account_id as \"paymentAccountId\",a.tenant_id as \"tenantId\",t.trading_name as \"merchantName\",a.provider,a.method,a.display_name as \"displayName\",a.shortcode,a.account_reference as \"accountReference\",a.environment,a.status,a.enabled,a.verified_at as \"verifiedAt\",a.verification_reference as \"verificationReference\",a.verification_notes as \"verificationNotes\",a.created_at as \"createdAt\",(a.method<>'daraja_stk' or a.credentials_ciphertext is not null) as \"credentialsReady\" from commerce.merchant_payment_accounts a join commerce.merchant_tenants t on t.tenant_id=a.tenant_id order by case when a.status='configured' then 0 else 1 end,a.created_at desc limit 250");
    return reply(200,{data:{items:q.rows}});
   }
   const match=/^\/v1\/admin\/commerce\/merchant-payment-accounts\/([a-zA-Z0-9._:-]{3,128})$/.exec(request.pathname);
   if(request.method!=="PATCH"||!match)return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
   const v=parse(request.body),action=v.action,reason=required(v.reason,"Review reason",500);
   if(reason.length<12)fail("CHANGE_REASON_REQUIRED","A review reason of at least 12 characters is required.");
   if(!["verify","reject","disable"].includes(action))fail("INVALID_ACTION","Choose verify, reject or disable.");
   const client=await pool.connect();let began=false;
   try{
    await client.query("begin");began=true;
    const prior=await client.query("select payment_account_id,tenant_id,method,status,enabled,credentials_ciphertext from commerce.merchant_payment_accounts where payment_account_id=$1 for update",[match[1]]);
    const account=prior.rows[0];if(!account)fail("PAYMENT_ACCOUNT_NOT_FOUND","Merchant payment account not found.",404);
    let status=account.status,enabled=account.enabled,verifiedAt=null,verificationReference=null,verificationNotes=null;
    if(action==="verify"&&account.method==="daraja_stk")fail("LEGACY_PROVIDER_DISABLED","Direct Daraja STK verification is disabled. Use the central Paystack integration.",409);
    if(action==="verify"){
     verificationReference=required(v.verificationReference,"Verification reference",160);
     verificationNotes=required(v.verificationNotes||reason,"Verification notes",1000);
     if(account.method==="daraja_stk"&&!account.credentials_ciphertext)fail("DARAJA_CREDENTIALS_MISSING","Daraja credentials must be configured before verification.");
     status="verified";enabled=v.enable===true;verifiedAt=new Date().toISOString();
    }else if(action==="reject"){status="rejected";enabled=false;verificationNotes=reason;}
    else {if(status!=="verified")fail("PAYMENT_ACCOUNT_NOT_VERIFIED","Only a verified payment account can be disabled.",409);enabled=false;verificationNotes=reason;}
    const q=await client.query("update commerce.merchant_payment_accounts set status=$2,enabled=$3,verified_at=case when $2='verified' then now() else verified_at end,verified_by_account_id=case when $2='verified' then $4 else verified_by_account_id end,verification_reference=coalesce($5,verification_reference),verification_notes=$6,updated_by_account_id=$4,updated_at=now() where payment_account_id=$1 returning payment_account_id as \"paymentAccountId\",tenant_id as \"tenantId\",method,status,enabled,verified_at as \"verifiedAt\",verification_reference as \"verificationReference\"",
     [account.payment_account_id,status,enabled,actor,verificationReference,verificationNotes]);
    await client.query("insert into commerce.merchant_audit_events(audit_id,tenant_id,actor_account_id,action,reason,metadata) values($1,$2,$3,'merchant-payment-account-'||$4,$5,$6::jsonb)",[idFactory(),account.tenant_id,actor,action,reason,JSON.stringify({paymentAccountId:account.payment_account_id,method:account.method,status,enabled,verificationReference})]);
    await client.query("commit");began=false;return reply(200,{data:{paymentAccount:q.rows[0]}});
   }catch(error){if(began){try{await client.query("rollback");}catch{}}throw error;}finally{client.release();}
  }catch(error){const status=error.status||500;return reply(status,{error:{code:error.code||"MERCHANT_PAYMENT_REVIEW_FAILED",message:status===500?"Merchant payment account review failed.":error.message,requestId:request.requestId}});}
 };
}
