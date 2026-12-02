import {createPrivateKey,sign as signBytes,createHash} from "node:crypto";

const text=v=>typeof v==="string"&&v.trim().length>0;
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const KES_MINOR=100;
const amountString=minor=>(minor/KES_MINOR).toFixed(2);
const safeJson=async response=>{const raw=await response.text();if(raw.length>128*1024)fail("EQUITY_RESPONSE_TOO_LARGE","Equity response exceeded the allowed size.");try{return JSON.parse(raw);}catch{fail("EQUITY_RESPONSE_INVALID","Equity returned an invalid response.");}};
const refFor=value=>{const hex=createHash("sha256").update(String(value)).digest("hex").slice(0,16);return (BigInt("0x"+hex)%100000000000000000n).toString().padStart(17,"0");};

/**
 * Equity/Finserve Jenga corporate payout adapter.
 * A separately deployed beneficiary resolver maps the opaque HR vault token to
 * approved bank routing details. No bank account data is accepted from a caller.
 */
export async function createCompanyPayoutAdapter({env=process.env,fetchImpl=fetch,beneficiaryResolver}={}){
 const mode=env.BARKALMO_EQUITY_JENGA_MODE==="live"?"live":"uat";
 const base=mode==="live"?"https://api.finserve.africa":"https://uat.finserve.africa";
 const apiKey=env.BARKALMO_EQUITY_JENGA_API_KEY;
 const merchantCode=env.BARKALMO_EQUITY_JENGA_MERCHANT_CODE;
 const consumerSecret=env.BARKALMO_EQUITY_JENGA_CONSUMER_SECRET;
 const privateKeyPem=env.BARKALMO_EQUITY_JENGA_PRIVATE_KEY;
 const sourceAccount=env.BARKALMO_EQUITY_SOURCE_ACCOUNT;
 const sourceName=env.BARKALMO_EQUITY_SOURCE_ACCOUNT_NAME;
 const resolver=beneficiaryResolver;
 let privateKey=null;
 try{if(text(privateKeyPem))privateKey=createPrivateKey(privateKeyPem.replaceAll("\\n","\n"));}catch{}
 const verificationConfigured=[apiKey,merchantCode,consumerSecret].every(text)&&Boolean(privateKey);
 const configured=[apiKey,merchantCode,consumerSecret,sourceAccount,sourceName].every(text)&&Boolean(privateKey)&&typeof resolver?.resolve==="function";
 let token=null,tokenExpiresAt=0;
 const signed=value=>signBytes("RSA-SHA256",Buffer.from(value,"utf8"),privateKey).toString("base64");
 async function accessToken(){
  if(token&&Date.now()<tokenExpiresAt-60000)return token;
  const response=await fetchImpl(base+"/authentication/api/v3/authenticate/merchant",{method:"POST",headers:{"content-type":"application/json","api-key":apiKey},body:JSON.stringify({merchantCode,consumerSecret}),signal:AbortSignal.timeout(15000)});
  const data=await safeJson(response);
  if(!response.ok||!text(data.accessToken))fail("EQUITY_AUTH_FAILED","Equity Jenga authentication failed.");
  const expiry=Date.parse(data.expiresIn);const lifetime=Number.isFinite(expiry)?Math.max(60,Math.floor((expiry-Date.now())/1000)):Math.max(60,Number(data.expiresIn)||900);
  token=data.accessToken;tokenExpiresAt=Date.now()+lifetime*1000;return token;
 }
 async function request(path,{method="GET",body=null,signatureText}={}){
  const bearer=await accessToken();
  const response=await fetchImpl(base+path,{method,headers:{"content-type":"application/json",authorization:"Bearer "+bearer,signature:signed(signatureText)},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});
  const data=await safeJson(response);
  if(!response.ok||data.status===false)fail("EQUITY_REQUEST_FAILED","Equity Jenga did not accept or verify the transaction request.");
  return data;
 }
 async function transactionDetails(reference){
  return request("/v3-apis/transaction-api/v3.0/transactions/details/"+encodeURIComponent(reference),{signatureText:reference});
 }
 return Object.freeze({
  providerId:"bank_transfer",
  async healthCheck(){
   return Object.freeze({configured,transfersEnabled:configured&&env.BARKALMO_COMPANY_PAYOUTS_LIVE_ENABLED==="true"&&env.BARKALMO_EQUITY_JENGA_LIVE_ACK==="I_UNDERSTAND_REAL_MONEY"&&mode==="live"});
  },
  async verificationHealthCheck(){return Object.freeze({configured:verificationConfigured,transfersEnabled:false});},
  async initiate(input){
   if(!configured)fail("EQUITY_NOT_CONFIGURED","Equity Jenga corporate API configuration is incomplete.");
   const beneficiary=await resolver.resolve({token:input.beneficiaryToken});
   if(!beneficiary||!text(beneficiary.accountNumber)||!text(beneficiary.accountName)||!["within_equity","pesalink","rtgs"].includes(beneficiary.transferRail))fail("EQUITY_BENEFICIARY_INVALID","The verified beneficiary vault record is incomplete.");
   if(beneficiary.countryCode!=="KE"||beneficiary.currency!=="KES")fail("EQUITY_BENEFICIARY_UNSUPPORTED","Only Kenyan KES company disbursements are enabled.");
   const amount=amountString(input.amountMinor),reference=refFor(input.idempotencyKey),date=new Intl.DateTimeFormat("en-CA",{timeZone:"Africa/Nairobi",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
   const source={countryCode:"KE",name:sourceName,accountNumber:sourceAccount};
   const destination={type:"bank",countryCode:"KE",name:beneficiary.accountName,accountNumber:beneficiary.accountNumber};
   let path="/v3-apis/transaction-api/v3.0/remittance/internalBankTransfer",transfer={type:"EFT",amount,currencyCode:"KES",reference,date,description:"Barkalmo approved company disbursement"};
   let signatureText=sourceAccount+amount+"KES"+reference;
   if(beneficiary.transferRail==="pesalink"){
    if(!text(beneficiary.bankCode))fail("EQUITY_BENEFICIARY_INVALID","PesaLink destination bank code is required.");
    path="/v3-apis/transaction-api/v3.0/remittance/pesalinkacc";destination.bankCode=beneficiary.bankCode;transfer.type="PesaLink";
    signatureText=amount+"KES"+reference+beneficiary.accountName+sourceAccount;
   }else if(beneficiary.transferRail==="rtgs"){
    if(!text(beneficiary.bankCode))fail("EQUITY_BENEFICIARY_INVALID","RTGS destination bank code is required.");
    path="/v3-apis/transaction-api/v3.0/remittance/rtgs";destination.bankCode=beneficiary.bankCode;source.currency="KES";transfer.type="RTGS";transfer.purposeOfPaymentCode=env.BARKALMO_EQUITY_RTGS_PURPOSE_CODE||"OTHR";
    signatureText=reference+date+sourceAccount+beneficiary.accountNumber+amount;
   }
   const response=await request(path,{method:"POST",body:{source,destination,transfer},signatureText});
   if(response.status!==true||!text(response.reference)||response.reference!==reference)fail("EQUITY_RESPONSE_INVALID","Equity did not echo the unique transfer reference.");
   const state=String(response.data?.status||"").toUpperCase();
   return Object.freeze({status:state==="FAILED"?"failed":"pending",reference,message:"Equity accepted the transfer instruction; settlement must be confirmed independently."});
  },
  async verifyCallback({rawBody}){
   if(!(rawBody instanceof Uint8Array)||rawBody.length===0)fail("INVALID_CALLBACK_BODY","Equity callback body is missing.");
   let event;try{event=JSON.parse(new TextDecoder().decode(rawBody));}catch{fail("INVALID_CALLBACK_BODY","Equity callback body is invalid.");}
   const reference=event?.reference||event?.transactionReference||event?.data?.transactionReference;
   if(!text(reference))fail("INVALID_CALLBACK_BODY","Equity callback must include the transaction reference.");
   const result=await transactionDetails(reference);
   const data=result.data||{};
   if(result.status!==true||String(data.state||data.status||"").toLowerCase()!=="success"||data.transactionReference!==reference)fail("PROVIDER_SETTLEMENT_NOT_VERIFIED","Equity transaction status is not successful.");
   const amountMinor=Math.round(Number(data.amount)*KES_MINOR);
   const rawPaidAt=String(data.dateCreated||"");const paidAt=new Date(/(?:Z|[+-]\\d{2}:?\\d{2})$/.test(rawPaidAt)?rawPaidAt:rawPaidAt.replace(" ","T")+"+03:00");
   if(!Number.isSafeInteger(amountMinor)||amountMinor<=0||!Number.isFinite(paidAt.getTime()))fail("PROVIDER_SETTLEMENT_NOT_VERIFIED","Equity settlement details are incomplete.");
   return Object.freeze({verified:true,status:"paid",eventId:text(event.eventId)?event.eventId:reference,reference,amountMinor,currency:"KES",paidAt:paidAt.toISOString(),evidenceReference:"equity-jenga-transaction-details:"+reference});
  }
 });
}
