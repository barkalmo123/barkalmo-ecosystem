import {createHash} from "node:crypto";
const text=v=>typeof v==="string"&&v.trim().length>0;
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const safeJson=async response=>{const raw=await response.text();if(raw.length>128*1024)fail("MPESA_RESPONSE_TOO_LARGE","Daraja response exceeded the allowed size.");try{return JSON.parse(raw);}catch{fail("MPESA_RESPONSE_INVALID","Daraja returned an invalid response.");}};
const originatorFor=value=>"BK"+createHash("sha256").update(String(value)).digest("hex").slice(0,16);
const phoneFor=value=>{const digits=String(value||"").replace(/\D/g,"");const normalized=digits.startsWith("0")?"254"+digits.slice(1):digits.startsWith("254")?digits:digits.startsWith("7")||digits.startsWith("1")?"254"+digits:"";return /^254[17]\d{8}$/.test(normalized)?normalized:null;};
/** Daraja B2C adapter. Callback bodies are untrusted; a separately configured verifier
 * must reconcile every receipt against independent Safaricom settlement evidence. */
export async function createCompanyPayoutAdapter({env=process.env,fetchImpl=fetch,beneficiaryResolver,settlementVerifier:suppliedSettlementVerifier=null}={}){
 const mode=env.BARKALMO_MPESA_MODE==="live"?"live":"sandbox";
 const base=mode==="live"?"https://api.safaricom.co.ke":"https://sandbox.safaricom.co.ke";
 const consumerKey=env.BARKALMO_MPESA_CONSUMER_KEY,consumerSecret=env.BARKALMO_MPESA_CONSUMER_SECRET;
 const initiatorName=env.BARKALMO_MPESA_INITIATOR_NAME,securityCredential=env.BARKALMO_MPESA_SECURITY_CREDENTIAL,shortCode=env.BARKALMO_MPESA_B2C_SHORTCODE;
 const resultUrl=env.BARKALMO_MPESA_B2C_RESULT_URL,timeoutUrl=env.BARKALMO_MPESA_B2C_TIMEOUT_URL;
 let verifier=suppliedSettlementVerifier;
 const verifierPath=env.BARKALMO_MPESA_SETTLEMENT_VERIFIER_MODULE;
 if(text(verifierPath)){
  try{const {isAbsolute}=await import("node:path");const {pathToFileURL}=await import("node:url");if(!isAbsolute(verifierPath))throw new Error("Verifier path must be absolute.");const mod=await import(pathToFileURL(verifierPath).href);if(typeof mod.createMpesaSettlementVerifier!=="function")throw new Error("Verifier factory missing.");verifier=await mod.createMpesaSettlementVerifier({env,fetchImpl});if(typeof verifier?.verifySettlement!=="function")verifier=null;}catch{verifier=null;}
 }
 const verificationConfigured=[consumerKey,consumerSecret,initiatorName,securityCredential,shortCode,resultUrl,timeoutUrl].every(text)&&/^https:\/\//i.test(resultUrl||"")&&/^https:\/\//i.test(timeoutUrl||"")&&typeof verifier?.verifySettlement==="function";
 const configured=[consumerKey,consumerSecret,initiatorName,securityCredential,shortCode,resultUrl,timeoutUrl].every(text)&&/^https:\/\//i.test(resultUrl||"")&&/^https:\/\//i.test(timeoutUrl||"")&&typeof beneficiaryResolver?.resolve==="function"&&verificationConfigured;
 let token=null,tokenExpiresAt=0;
 async function accessToken(){
  if(token&&Date.now()<tokenExpiresAt-60000)return token;
  const basic=Buffer.from(consumerKey+":"+consumerSecret).toString("base64");
  const response=await fetchImpl(base+"/oauth/v1/generate?grant_type=client_credentials",{method:"GET",headers:{authorization:"Basic "+basic,accept:"application/json"},signal:AbortSignal.timeout(15000)});
  const data=await safeJson(response);if(!response.ok||!text(data.access_token))fail("MPESA_AUTH_FAILED","Daraja authentication failed.");
  token=data.access_token;tokenExpiresAt=Date.now()+Math.max(60,Number(data.expires_in)||3599)*1000;return token;
 }
 return Object.freeze({
  providerId:"mpesa_b2c",
  async healthCheck(){return Object.freeze({configured,transfersEnabled:configured&&mode==="live"&&env.BARKALMO_MPESA_LIVE_ACK==="I_UNDERSTAND_REAL_MONEY"});},
  async verificationHealthCheck(){return Object.freeze({configured:verificationConfigured,transfersEnabled:false});},
  async initiate(input){
   if(!configured)fail("MPESA_NOT_CONFIGURED","Daraja B2C configuration and independent settlement verifier are incomplete.");
   if(input.currency!=="KES"||input.amountMinor%100!==0||input.amountMinor<1000||input.amountMinor>25000000)fail("MPESA_AMOUNT_UNSUPPORTED","M-Pesa B2C requires whole KES amounts between KES 10 and KES 250,000.");
   const beneficiary=await beneficiaryResolver.resolve({token:input.beneficiaryToken});
   const digits=String(beneficiary?.phoneNumber||"").replace(/\D/g,"");
   const phone=digits.startsWith("0")?"254"+digits.slice(1):digits.startsWith("254")?digits:digits.startsWith("7")||digits.startsWith("1")?"254"+digits:"";
   if(!/^254[17]\d{8}$/.test(phone)||beneficiary?.countryCode!=="KE"||beneficiary?.currency!=="KES")fail("MPESA_BENEFICIARY_INVALID","The verified HR vault record does not contain an eligible Kenyan M-Pesa number.");
   const originatorConversationId=originatorFor(input.idempotencyKey);
   const payload={OriginatorConversationID:originatorConversationId,InitiatorName:initiatorName,SecurityCredential:securityCredential,CommandID:"SalaryPayment",Amount:String(input.amountMinor/100),PartyA:String(shortCode),PartyB:phone,Remarks:"Barkalmo approved employee disbursement",QueueTimeOutURL:timeoutUrl,ResultURL:resultUrl,Occassion:"Employee payout"};
   const response=await fetchImpl(base+"/mpesa/b2c/v3/paymentrequest",{method:"POST",headers:{authorization:"Bearer "+await accessToken(),"content-type":"application/json",accept:"application/json"},body:JSON.stringify(payload),signal:AbortSignal.timeout(20000)});
   const data=await safeJson(response);
   if(!response.ok||String(data.ResponseCode)!=="0"||data.OriginatorConversationID!==originatorConversationId||!text(data.ConversationID))fail("MPESA_REQUEST_REJECTED","Daraja did not acknowledge the B2C request with the expected correlation identifiers.");
   return Object.freeze({status:"pending",reference:originatorConversationId,message:"Daraja acknowledged the asynchronous B2C instruction; payment is pending independent settlement verification."});
  },
  async verifyCallback({rawBody}){
   if(!(rawBody instanceof Uint8Array)||rawBody.length===0)fail("INVALID_CALLBACK_BODY","M-Pesa callback body is missing.");
   let event;try{event=JSON.parse(new TextDecoder().decode(rawBody));}catch{fail("INVALID_CALLBACK_BODY","M-Pesa callback body is invalid.");}
   const result=event?.Result;
   if(!result||!text(result.OriginatorConversationID)||!text(result.TransactionID)||!text(result.ConversationID))fail("INVALID_CALLBACK_BODY","M-Pesa callback is missing transaction correlation identifiers.");
   if(Number(result.ResultCode)!==0)fail("MPESA_PAYMENT_FAILED","M-Pesa reported that the B2C transaction did not complete successfully.");
   if(!verificationConfigured)fail("PROVIDER_SETTLEMENT_NOT_VERIFIED","M-Pesa settlement verifier or required transaction-status credentials are not configured.");
   const settled=await verifier.verifySettlement({originatorConversationId:result.OriginatorConversationID,conversationId:result.ConversationID,transactionId:result.TransactionID});
   if(!settled||settled.verified!==true||settled.status!=="paid"||settled.reference!==result.OriginatorConversationID||settled.transactionId!==result.TransactionID||!Number.isSafeInteger(settled.amountMinor)||settled.amountMinor<=0||settled.currency!=="KES"||!text(settled.paidAt)||!text(settled.evidenceReference))fail("PROVIDER_SETTLEMENT_NOT_VERIFIED","M-Pesa callback has no independently reconciled settlement evidence.");
   return Object.freeze({verified:true,status:"paid",eventId:text(settled.eventId)?settled.eventId:result.TransactionID,reference:settled.reference,amountMinor:settled.amountMinor,currency:"KES",paidAt:settled.paidAt,evidenceReference:settled.evidenceReference});
  }
 });
}
