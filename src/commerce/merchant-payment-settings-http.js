import {randomUUID,createCipheriv,randomBytes} from "node:crypto";
const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:H});
const fail=(code,message,status=400)=>{throw Object.assign(new Error(message),{code,status});};
const text=(v,label,max=180)=>{if(typeof v!=="string"||!v.trim()||v.trim().length>max)fail("INVALID_INPUT",label+" is required.");return v.trim();};
const parse=bytes=>{if(!(bytes instanceof Uint8Array))fail("INVALID_JSON","A JSON body is required.");try{const v=JSON.parse(new TextDecoder().decode(bytes));if(!v||typeof v!=="object"||Array.isArray(v))throw 0;return v;}catch{fail("INVALID_JSON","The body must be a JSON object.");}};
function encrypt(value,keyText){
 if(typeof keyText!=="string"||!/^[a-f0-9]{64}$/i.test(keyText))fail("CREDENTIAL_ENCRYPTION_UNAVAILABLE","Secure merchant credential storage is not configured.",503);
 const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",Buffer.from(keyText,"hex"),iv);
 const ciphertext=Buffer.concat([cipher.update(JSON.stringify(value),"utf8"),cipher.final()]);
 return {ciphertext:ciphertext.toString("base64"),iv:iv.toString("base64"),tag:cipher.getAuthTag().toString("base64"),keyVersion:1};
}
export function createMerchantPaymentSettingsDispatch({pool,env=process.env,idFactory=randomUUID}={}){
 if(!pool||typeof pool.query!=="function")throw new TypeError("A PostgreSQL pool is required.");
 return async function dispatch(route,request){
  if(route.id!=="merchant-payment-settings"||route.productId!=="business-eshops")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  const actor=request.identity?.subject;if(!actor)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  try{
   if(request.method==="GET"&&request.pathname==="/v1/merchant/payment-accounts"){
    const result=await pool.query("select a.payment_account_id as \"paymentAccountId\",a.tenant_id as \"tenantId\",a.provider,a.method,a.display_name as \"displayName\",a.shortcode,a.account_reference as \"accountReference\",a.environment,a.transaction_type as \"transactionType\",a.status,a.enabled,a.verified_at as \"verifiedAt\",a.created_at as \"createdAt\",a.updated_at as \"updatedAt\" from commerce.merchant_payment_accounts a join commerce.merchant_tenants t on t.tenant_id=a.tenant_id where t.owner_account_id=$1 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$1 and m.status='active' and m.role in ('owner','administrator')) order by a.created_at desc",[actor]);
    return reply(200,{data:{items:result.rows}});
   }
   if(request.method==="POST"&&request.pathname==="/v1/merchant/payment-accounts"){
    const input=parse(request.body),tenantId=text(input.tenantId,"Business"),method=text(input.method,"Payment method",30);
    if(!["till","paybill","daraja_stk"].includes(method))fail("UNSUPPORTED_PAYMENT_METHOD","Choose M-Pesa Till, Paybill or Daraja STK Push.");
    const shortcode=text(input.shortcode,"M-Pesa shortcode",20);if(!/^\d{5,7}$/.test(shortcode))fail("INVALID_SHORTCODE","M-Pesa shortcode must contain 5 to 7 digits.");
    const displayName=text(input.displayName||"M-Pesa","Payment account name",100),accountReference=typeof input.accountReference==="string"?input.accountReference.trim().slice(0,80):null;
    const environment=input.environment==="production"?"production":"sandbox";
    const transactionType=input.transactionType==="CustomerBuyGoodsOnline"?"CustomerBuyGoodsOnline":"CustomerPayBillOnline";
    let encrypted={ciphertext:null,iv:null,tag:null,keyVersion:null};
    if(method==="daraja_stk")encrypted=encrypt({consumerKey:text(input.consumerKey,"Daraja consumer key",300),consumerSecret:text(input.consumerSecret,"Daraja consumer secret",500),passkey:text(input.passkey,"Daraja passkey",500)},env.BARKALMO_MERCHANT_CREDENTIALS_ENCRYPTION_KEY);
    const result=await pool.query("insert into commerce.merchant_payment_accounts(payment_account_id,tenant_id,provider,method,display_name,shortcode,account_reference,environment,transaction_type,credentials_ciphertext,credentials_iv,credentials_auth_tag,credential_key_version,status,enabled,created_by_account_id,updated_by_account_id) select $1,t.tenant_id,'mpesa',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'configured',false,$2,$2 from commerce.merchant_tenants t where t.tenant_id=$13 and t.status='active' and (t.owner_account_id=$2 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$2 and m.status='active' and m.role in ('owner','administrator'))) on conflict(tenant_id,provider,method,shortcode) do update set display_name=excluded.display_name,account_reference=excluded.account_reference,environment=excluded.environment,transaction_type=excluded.transaction_type,credentials_ciphertext=excluded.credentials_ciphertext,credentials_iv=excluded.credentials_iv,credentials_auth_tag=excluded.credentials_auth_tag,credential_key_version=excluded.credential_key_version,status='configured',enabled=false,verified_at=null,updated_by_account_id=excluded.updated_by_account_id,updated_at=now() returning payment_account_id as \"paymentAccountId\",tenant_id as \"tenantId\",provider,method,display_name as \"displayName\",shortcode,account_reference as \"accountReference\",environment,transaction_type as \"transactionType\",status,enabled,verified_at as \"verifiedAt\"",
     [idFactory(),actor,method,displayName,shortcode,accountReference,environment,transactionType,encrypted.ciphertext,encrypted.iv,encrypted.tag,encrypted.keyVersion,tenantId]);
    if(!result.rows[0])fail("MERCHANT_ACCESS_DENIED","Only an active merchant owner or administrator can configure payment accounts.",403);
    return reply(201,{data:{paymentAccount:result.rows[0]}});
   }
   return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  }catch(error){const status=error.status||(error.code==="23505"?409:500);return reply(status,{error:{code:error.code||"MERCHANT_PAYMENT_SETTINGS_FAILED",message:status===500?"Merchant payment settings could not be loaded.":error.message,requestId:request.requestId}});}
 };
}
