import {randomUUID,randomBytes,createDecipheriv,createHash} from "node:crypto";
const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:H});
const fail=(code,message,status=400)=>{throw Object.assign(new Error(message),{code,status});};
const parse=bytes=>{if(!(bytes instanceof Uint8Array))fail("INVALID_JSON","A JSON body is required.");try{const v=JSON.parse(new TextDecoder().decode(bytes));if(!v||typeof v!=="object"||Array.isArray(v))throw 0;return v;}catch{fail("INVALID_JSON","The body must be a JSON object.");}};
function decrypt(row,keyText){
 if(typeof keyText!=="string"||!/^[a-f0-9]{64}$/i.test(keyText)||row.credential_key_version!==1)fail("CREDENTIAL_DECRYPTION_UNAVAILABLE","Merchant payment credentials cannot be decrypted.",503);
 const decipher=createDecipheriv("aes-256-gcm",Buffer.from(keyText,"hex"),Buffer.from(row.credentials_iv,"base64"));
 decipher.setAuthTag(Buffer.from(row.credentials_auth_tag,"base64"));
 return JSON.parse(Buffer.concat([decipher.update(Buffer.from(row.credentials_ciphertext,"base64")),decipher.final()]).toString("utf8"));
}
function timestampNairobi(){
 const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
 const p=Object.fromEntries(parts.map(x=>[x.type,x.value]));return p.year+p.month+p.day+p.hour+p.minute+p.second;
}
function normalizePhone(value){
 if(typeof value!=="string")fail("INVALID_PHONE","Enter a Kenyan M-Pesa phone number.");
 const digits=value.replace(/[^\d]/g,"").replace(/^0/,"254");
 if(!/^254(?:7|1)\d{8}$/.test(digits))fail("INVALID_PHONE","Use a Kenyan mobile number such as 2547XXXXXXXX.");
 return digits;
}
export function createDarajaStkPushDispatch({pool,env=process.env,fetchImpl=fetch,idFactory=randomUUID}={}){
 if(!pool||typeof pool.query!=="function")throw new TypeError("A PostgreSQL pool is required.");
 async function dispatch(route,request){
  if(route.productId!=="business-eshops")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  try{
   if(route.id==="daraja-stk-callback"&&request.method==="POST"&&request.pathname==="/v1/commerce/payments/daraja/callback"){
    const payload=parse(request.body),callback=payload?.Body?.stkCallback;
    const checkoutId=callback?.CheckoutRequestID,merchantId=callback?.MerchantRequestID;
    if(typeof checkoutId!=="string"||typeof merchantId!=="string")return reply(200,{ResultCode:0,ResultDesc:"Callback acknowledged"});
    const found=await pool.query("select payment_attempt_id as id,tenant_id as \"tenantId\",provider_merchant_request_id as \"merchantRequestId\" from commerce.merchant_payment_attempts where provider_checkout_request_id=$1 limit 1",[checkoutId]);
    if(found.rows[0]&&found.rows[0].merchantRequestId===merchantId){
     const metadata={resultCode:callback.ResultCode??null,resultDescription:typeof callback.ResultDesc==="string"?callback.ResultDesc.slice(0,240):null,merchantRequestId:merchantId,checkoutRequestId:checkoutId,callbackMetadata:[]};
     const items=callback.CallbackMetadata?.Item;if(Array.isArray(items))for(const item of items){if(!item||typeof item.Name!=="string")continue;if(["Amount","MpesaReceiptNumber","TransactionDate"].includes(item.Name))metadata.callbackMetadata.push({name:item.Name,value:String(item.Value??"").slice(0,80)});}
     const hash=createHash("sha256").update(JSON.stringify(payload)).digest("hex");
     await pool.query("insert into commerce.payment_provider_events(provider_event_row_id,provider,provider_event_id,tenant_id,event_type,payload_sha256,signature_verified,processing_status,safe_metadata) values($1,'mpesa',$2,$3,'daraja_stk_callback',$4,false,'received',$5::jsonb) on conflict do nothing",[idFactory(),checkoutId,found.rows[0].tenantId,hash,JSON.stringify(metadata)]);
    }
    return reply(200,{ResultCode:0,ResultDesc:"Callback received for provider reconciliation"});
   }
   if(route.id!=="checkout-stk-push"||request.method!=="POST"||request.pathname!=="/v1/checkout/payments/stk-push")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
   const actor=request.identity?.subject;if(!actor)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
   const input=parse(request.body),orderId=typeof input.orderId==="string"?input.orderId.trim():"",idempotencyKey=typeof input.idempotencyKey==="string"?input.idempotencyKey.trim():"";
   if(!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{2,127}$/.test(orderId))fail("INVALID_ORDER","A valid order reference is required.");
   if(!/^[a-zA-Z0-9][a-zA-Z0-9._:-]{7,127}$/.test(idempotencyKey))fail("INVALID_IDEMPOTENCY_KEY","A valid idempotency key is required.");
   const phone=normalizePhone(input.phoneNumber);
   const q=await pool.query("select o.order_id as \"orderId\",o.tenant_id as \"tenantId\",o.currency,o.total_minor as \"amountMinor\",o.payment_status as \"paymentStatus\",a.payment_account_id as \"paymentAccountId\",a.shortcode,a.transaction_type as \"transactionType\",a.environment,a.credentials_ciphertext,a.credentials_iv,a.credentials_auth_tag,a.credential_key_version,a.account_reference as \"accountReference\" from commerce.orders o join commerce.merchant_payment_accounts a on a.tenant_id=o.tenant_id and a.provider='mpesa' and a.method='daraja_stk' and a.status='verified' and a.enabled=true where o.order_id=$1 and o.customer_account_id=$2 order by a.updated_at desc limit 1",[orderId,actor]);
   const row=q.rows[0];if(!row)fail("VERIFIED_MERCHANT_PAYMENT_UNAVAILABLE","This order has no verified merchant Daraja STK Push account.",503);
   if(!["unpaid","pending"].includes(row.paymentStatus))fail("ORDER_NOT_PAYABLE","This order is not awaiting payment.",409);
   if(row.currency.trim()!=="KES"||Number(row.amountMinor)<=0||Number(row.amountMinor)%100!==0)fail("UNSUPPORTED_PAYMENT_AMOUNT","M-Pesa STK Push requires a positive whole-KES order total.");
   const existing=await pool.query("select payment_attempt_id as id,status,provider_checkout_request_id as \"checkoutRequestId\" from commerce.merchant_payment_attempts where tenant_id=$1 and idempotency_key=$2 limit 1",[row.tenantId,idempotencyKey]);
   if(existing.rows[0])return reply(200,{data:{paymentAttemptId:existing.rows[0].id,status:existing.rows[0].status,checkoutRequestId:existing.rows[0].checkoutRequestId,reused:true}});
   const attemptId=idFactory(),callbackToken=randomBytes(32).toString("hex"),callbackTokenHash=createHash("sha256").update(callbackToken).digest("hex");
   const inserted=await pool.query("insert into commerce.merchant_payment_attempts(payment_attempt_id,tenant_id,payment_account_id,order_id,account_id,idempotency_key,phone_number,amount_minor,currency,status,callback_token_hash) values($1,$2,$3,$4,$5,$6,$7,$8,'KES','initiating',$9) on conflict(tenant_id,idempotency_key) do nothing returning payment_attempt_id",[attemptId,row.tenantId,row.paymentAccountId,orderId,actor,idempotencyKey,phone,Number(row.amountMinor),callbackTokenHash]);
   if(!inserted.rows[0])return reply(409,{error:{code:"PAYMENT_ATTEMPT_IN_PROGRESS",message:"A payment request with this idempotency key is already being processed.",requestId:request.requestId}});
   const credentials=decrypt(row,env.BARKALMO_MERCHANT_CREDENTIALS_ENCRYPTION_KEY);
   const base=row.environment==="production"?"https://api.safaricom.co.ke":"https://sandbox.safaricom.co.ke";
   const basic=Buffer.from(credentials.consumerKey+":"+credentials.consumerSecret).toString("base64");
   const tokenResponse=await fetchImpl(base+"/oauth/v1/generate?grant_type=client_credentials",{headers:{authorization:"Basic "+basic,accept:"application/json"}});
   const tokenData=await tokenResponse.json().catch(()=>({}));
   if(!tokenResponse.ok||typeof tokenData.access_token!=="string"){await pool.query("update commerce.merchant_payment_attempts set status='failed',failure_code='DARAJA_AUTH_FAILED',updated_at=now() where payment_attempt_id=$1",[attemptId]);fail("DARAJA_AUTH_FAILED","Daraja authentication failed. Check the merchant's credentials and environment.",502);}
   const callbackUrl=env.BARKALMO_DARAJA_CALLBACK_URL;
   if(typeof callbackUrl!=="string"||!callbackUrl.startsWith("https://")){await pool.query("update commerce.merchant_payment_attempts set status='failed',failure_code='CALLBACK_URL_NOT_CONFIGURED',updated_at=now() where payment_attempt_id=$1",[attemptId]);fail("CALLBACK_URL_NOT_CONFIGURED","The secure Daraja callback URL is not configured.",503);}
   const callback=new URL(callbackUrl);callback.searchParams.set("token",callbackToken);
   const timestamp=timestampNairobi(),password=Buffer.from(row.shortcode+credentials.passkey+timestamp).toString("base64");
   const payload={BusinessShortCode:row.shortcode,Password:password,Timestamp:timestamp,TransactionType:row.transactionType,Amount:Number(row.amountMinor)/100,PartyA:phone,PartyB:row.shortcode,PhoneNumber:phone,CallBackURL:callback.toString(),AccountReference:(row.accountReference||row.orderId).slice(0,12),TransactionDesc:"Barkalmo order "+row.orderId.slice(-12)};
   const stkResponse=await fetchImpl(base+"/mpesa/stkpush/v1/processrequest",{method:"POST",headers:{authorization:"Bearer "+tokenData.access_token,"content-type":"application/json",accept:"application/json"},body:JSON.stringify(payload)});
   const stk=await stkResponse.json().catch(()=>({}));
   if(!stkResponse.ok||String(stk.ResponseCode)!=="0"||typeof stk.CheckoutRequestID!=="string"){
    await pool.query("update commerce.merchant_payment_attempts set status='failed',provider_response_code=$2,failure_code='DARAJA_STK_REJECTED',updated_at=now() where payment_attempt_id=$1",[attemptId,String(stk.ResponseCode||stk.errorCode||"HTTP_"+stkResponse.status).slice(0,80)]);
    fail("DARAJA_STK_REJECTED",typeof stk.errorMessage==="string"?stk.errorMessage.slice(0,240):"Daraja did not accept the STK Push request.",502);
   }
   await pool.query("update commerce.merchant_payment_attempts set status='pending',provider_checkout_request_id=$2,provider_merchant_request_id=$3,provider_response_code=$4,updated_at=now() where payment_attempt_id=$1",[attemptId,stk.CheckoutRequestID,typeof stk.MerchantRequestID==="string"?stk.MerchantRequestID:null,String(stk.ResponseCode)]);
   return reply(202,{data:{paymentAttemptId:attemptId,status:"pending",checkoutRequestId:stk.CheckoutRequestID,customerMessage:typeof stk.CustomerMessage==="string"?stk.CustomerMessage:"Check your phone to complete the M-Pesa payment."}});
  }catch(error){const status=error.status||500;return reply(status,{error:{code:error.code||"DARAJA_PAYMENT_FAILED",message:status===500?"The payment request could not be started.":error.message,requestId:request.requestId}});}
 }
 return dispatch;
}
