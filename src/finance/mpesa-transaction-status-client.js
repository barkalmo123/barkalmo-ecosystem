const text=v=>typeof v==="string"&&v.trim().length>0;
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
async function json(response){const raw=await response.text();if(raw.length>128*1024)fail("MPESA_RESPONSE_TOO_LARGE","Daraja response exceeded the allowed size.");try{return JSON.parse(raw);}catch{fail("MPESA_RESPONSE_INVALID","Daraja returned invalid JSON.");}}
/**
 * Starts an asynchronous Daraja TransactionStatusQuery. An HTTP acknowledgement is
 * only proof that Safaricom queued the query; the result callback must be correlated
 * and independently validated before any payout is marked paid.
 */
export function createMpesaTransactionStatusClient({env=process.env,fetchImpl=fetch,clock=()=>Date.now()}={}){
 const mode=env.BARKALMO_MPESA_MODE==="live"?"live":"sandbox";
 const base=mode==="live"?"https://api.safaricom.co.ke":"https://sandbox.safaricom.co.ke";
 const consumerKey=env.BARKALMO_MPESA_CONSUMER_KEY,consumerSecret=env.BARKALMO_MPESA_CONSUMER_SECRET;
 const initiator=env.BARKALMO_MPESA_INITIATOR_NAME,securityCredential=env.BARKALMO_MPESA_SECURITY_CREDENTIAL;
 const shortcode=env.BARKALMO_MPESA_B2C_SHORTCODE;
 const resultUrl=env.BARKALMO_MPESA_STATUS_RESULT_URL,timeoutUrl=env.BARKALMO_MPESA_STATUS_TIMEOUT_URL;
 const configured=[consumerKey,consumerSecret,initiator,securityCredential,shortcode,resultUrl,timeoutUrl].every(text)&&/^https:\/\//i.test(resultUrl||"")&&/^https:\/\//i.test(timeoutUrl||"");
 let accessToken=null,expiresAt=0;
 async function token(){
  if(accessToken&&clock()<expiresAt-60000)return accessToken;
  const basic=Buffer.from(consumerKey+":"+consumerSecret).toString("base64");
  const response=await fetchImpl(base+"/oauth/v1/generate?grant_type=client_credentials",{method:"GET",headers:{authorization:"Basic "+basic,accept:"application/json"},signal:AbortSignal.timeout(15000)});
  const data=await json(response);
  if(!response.ok||!text(data.access_token))fail("MPESA_AUTH_FAILED","Daraja authentication failed.");
  accessToken=data.access_token;expiresAt=clock()+Math.max(60,Number(data.expires_in)||3599)*1000;return accessToken;
 }
 return Object.freeze({
  configured,
  async query({transactionId,correlationReference,resultUrl:callbackResultUrl,timeoutUrl:callbackTimeoutUrl}={}){
   if(!configured)fail("MPESA_STATUS_QUERY_NOT_CONFIGURED","Transaction-status query credentials and callback URLs are incomplete.");
   if(!text(transactionId)||! /^[A-Za-z0-9]{6,20}$/.test(transactionId)||!text(correlationReference))fail("MPESA_STATUS_QUERY_INVALID","A valid M-Pesa receipt and payout correlation reference are required.");
   const effectiveResultUrl=callbackResultUrl||resultUrl,effectiveTimeoutUrl=callbackTimeoutUrl||timeoutUrl;
   if(!/^https:\/\//i.test(effectiveResultUrl)||!/^https:\/\//i.test(effectiveTimeoutUrl))fail("MPESA_STATUS_CALLBACK_URL_INVALID","Status callback URLs must use HTTPS.");
   const payload={Initiator:initiator,SecurityCredential:securityCredential,CommandID:"TransactionStatusQuery",TransactionID:transactionId,PartyA:String(shortcode),IdentifierType:"4",ResultURL:effectiveResultUrl,QueueTimeOutURL:effectiveTimeoutUrl,Remarks:"Barkalmo payout settlement verification",Occasion:String(correlationReference).slice(0,100)};
   const response=await fetchImpl(base+"/mpesa/transactionstatus/v1/query",{method:"POST",headers:{authorization:"Bearer "+await token(), "content-type":"application/json",accept:"application/json"},body:JSON.stringify(payload),signal:AbortSignal.timeout(20000)});
   const data=await json(response);
   if(!response.ok||String(data.ResponseCode)!=="0"||!text(data.OriginatorConversationID)||!text(data.ConversationID))fail("MPESA_STATUS_QUERY_REJECTED","Safaricom did not acknowledge the transaction-status query.");
   return Object.freeze({status:"pending",transactionId,correlationReference,queryOriginatorConversationId:data.OriginatorConversationID,queryConversationId:data.ConversationID,acceptedAt:new Date(clock()).toISOString(),message:"Safaricom accepted the status query. Await its asynchronous ResultURL callback; this acknowledgement is not settlement evidence."});
  }
 });
}
