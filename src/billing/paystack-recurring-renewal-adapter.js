const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const text=v=>typeof v==="string"&&v.trim().length>0;
const minor=v=>Number.isSafeInteger(v)&&v>0;
const currency=v=>typeof v==="string"&&/^[A-Z]{3}$/.test(v);
async function read(response){
 const raw=await response.text();if(raw.length>128*1024)fail("PAYSTACK_RESPONSE_TOO_LARGE","Paystack response exceeded the allowed size.");
 let body;try{body=JSON.parse(raw);}catch{fail("PAYSTACK_RESPONSE_INVALID","Paystack returned invalid JSON.");}
 if(response.status===404)fail("PAYSTACK_TRANSACTION_NOT_FOUND","Paystack has no transaction for this reference.");
 if(!response.ok||body?.status!==true||!body?.data)fail("PAYSTACK_REQUEST_FAILED","Paystack did not accept the renewal request.");
 return body.data;
}
export function createPaystackRecurringRenewalAdapter({env=process.env,fetchImpl=fetch,resolveCentralPaystackAccount,callbackUrl=env.BARKALMO_AI_SUBSCRIPTION_CALLBACK_URL}={}){
 if(typeof resolveCentralPaystackAccount!=="function")fail("PAYMENT_ACCOUNT_RESOLVER_REQUIRED","The central Barkalmo payment account resolver is required.");
 if(typeof fetchImpl!=="function")fail("PAYSTACK_FETCH_UNAVAILABLE","A server-side HTTP client is required.");
 const headers={authorization:"Bearer "+secret,"content-type":"application/json"};
 async function request(path,{method="POST",body,secretKey}={}){
  if(!text(secretKey))fail("PAYMENT_ACCOUNT_CREDENTIALS_MISSING","The pinned central payment account has no usable secret.");
  const headers={authorization:"Bearer "+secretKey,"content-type":"application/json"};
  const response=await fetchImpl("https://api.paystack.co"+path,{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(20000)});
  return read(response);
 }
 return Object.freeze({
  async charge({reference,authorizationCode,email,amountMinor,currency:ccy,accountId,subscriptionId,attemptId,periodEnd,providerAccountId}){
   if(![reference,authorizationCode,email,accountId,subscriptionId,attemptId,periodEnd,providerAccountId].every(text)||!minor(amountMinor)||!currency(ccy))fail("INVALID_RENEWAL_CHARGE","A complete trusted renewal charge is required.");
   const centralAccount=await resolveCentralPaystackAccount({currency:ccy,accountId:providerAccountId});
   const data=await request("/transaction/charge_authorization",{secretKey:centralAccount.credentials.secretKey,body:{
    authorization_code:authorizationCode,email,amount:amountMinor,currency:ccy,reference,
    ...(text(callbackUrl)?{callback_url:callbackUrl}:{}),
    metadata:{purpose:"barkalmo_subscription_renewal",account_id:accountId,subscription_id:subscriptionId,renewal_attempt_id:attemptId,period_end:periodEnd}
   }});
   return Object.freeze({reference:data.reference||reference,paused:data.paused===true,authorizationUrl:text(data.authorization_url)?data.authorization_url:null,status:typeof data.status==="string"?data.status:"pending",providerTransactionId:data.id==null?null:String(data.id)});
  },
  async verify({reference,amountMinor,currency:ccy,accountId,subscriptionId,attemptId,periodEnd,providerAccountId}){
   if(![reference,accountId,subscriptionId,attemptId,periodEnd,providerAccountId].every(text)||!minor(amountMinor)||!currency(ccy))fail("INVALID_RENEWAL_VERIFICATION","A complete trusted renewal verification is required.");
   const centralAccount=await resolveCentralPaystackAccount({currency:ccy,accountId:providerAccountId});
   const data=await request("/transaction/verify/"+encodeURIComponent(reference),{method:"GET",secretKey:centralAccount.credentials.secretKey});
   const metadata=data.metadata||{};
   const matches=data.reference===reference&&data.amount===amountMinor&&data.currency===ccy&&metadata.purpose==="barkalmo_subscription_renewal"&&metadata.account_id===accountId&&metadata.subscription_id===subscriptionId&&metadata.renewal_attempt_id===attemptId&&metadata.period_end===periodEnd;
   if(!matches)return Object.freeze({verified:false,status:"mismatch",reference});
   const paidAt=new Date(data.paid_at||data.transaction_date);
   return Object.freeze({verified:data.status==="success"&&Number.isFinite(paidAt.getTime()),status:data.status||"unknown",reference,paidAt:Number.isFinite(paidAt.getTime())?paidAt.toISOString():null,providerTransactionId:data.id==null?null:String(data.id)});
  }
 });
}
