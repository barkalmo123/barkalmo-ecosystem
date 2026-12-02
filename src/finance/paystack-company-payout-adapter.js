import {createHmac,timingSafeEqual,createHash} from "node:crypto";
const text=v=>typeof v==="string"&&v.trim().length>0;
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const json=async response=>{const raw=await response.text();if(raw.length>128*1024)fail("PAYSTACK_RESPONSE_TOO_LARGE","Paystack response exceeded the allowed size.");try{return JSON.parse(raw);}catch{fail("PAYSTACK_RESPONSE_INVALID","Paystack returned invalid JSON.");}};
const phoneFor=value=>{const d=String(value||"").replace(/\D/g,"");const n=d.startsWith("0")?"254"+d.slice(1):d.startsWith("254")?d:d.startsWith("7")||d.startsWith("1")?"254"+d:"";return /^254[17]\d{8}$/.test(n)?n:null;};
const referenceFor=key=>"BK"+createHash("sha256").update(String(key)).digest("hex").slice(0,30);
/**
 * Paystack is the single provider for Kenyan mobile-money and bank payouts.
 * The rail selects the Paystack recipient type; funds are sent from Paystack balance.
 * HR vault records must contain a Paystack recipient code or support secure persistence
 * through storeProviderRecipient. Raw bank/mobile-money details never enter this adapter
 * from a client request.
 */
export async function createCompanyPayoutAdapter({env=process.env,fetchImpl=fetch,beneficiaryResolver, payoutRail="mpesa"}={}){
 const secret=env.BARKALMO_PAYSTACK_SECRET_KEY;
 const live=text(secret)&&secret.startsWith("sk_live_");
 const base="https://api.paystack.co";
 const verificationConfigured=text(secret);
 const configured=verificationConfigured&&typeof beneficiaryResolver?.resolve==="function";
 const headers={"content-type":"application/json",authorization:"Bearer "+(secret||"")};
 async function request(path,{method="GET",body}={}){
  const response=await fetchImpl(base+path,{method,headers,...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});
  const data=await json(response);
  if(!response.ok||data.status!==true)fail("PAYSTACK_REQUEST_FAILED","Paystack did not accept or verify the transfer operation.");
  return data.data;
 }
 async function recipientFor(input,rail){
  const b=await beneficiaryResolver.resolve({token:input.beneficiaryToken});
  if(!b||b.countryCode!=="KE"||b.currency!=="KES"||!text(b.accountName||b.name))fail("PAYSTACK_BENEFICIARY_INVALID","Verified HR beneficiary details are incomplete.");
  const mobile=rail==="mpesa";
  const bankCode=mobile?"MPESA":b.paystackBankCode||b.bankCode;
  const accountNumber=mobile?phoneFor(b.phoneNumber||b.mobileNumber):String(b.accountNumber||"").replace(/\s/g,"");
  if(!text(bankCode)||!text(accountNumber))fail("PAYSTACK_BENEFICIARY_INVALID","A valid Kenyan M-Pesa number or bank account and Paystack bank code are required.");
  if(mobile&&!phoneFor(accountNumber))fail("PAYSTACK_BENEFICIARY_INVALID","The verified M-Pesa number is invalid.");
  let code=b.paystackRecipientCode;
  if(!text(code)){
   const type=mobile?"mobile_money":"kepss";
   const created=await request("/transferrecipient",{method:"POST",body:{type,name:b.accountName||b.name,account_number:accountNumber,bank_code:bankCode,currency:"KES"}});
   if(!text(created?.recipient_code)||created.active!==true)fail("PAYSTACK_RECIPIENT_NOT_READY","Paystack did not create an active transfer recipient.");
   if(typeof beneficiaryResolver.storeProviderRecipient!=="function")fail("PAYSTACK_RECIPIENT_VAULT_UNAVAILABLE","HR vault must securely persist the Paystack recipient code before any transfer can proceed.");
   await beneficiaryResolver.storeProviderRecipient({token:input.beneficiaryToken,provider:"paystack",rail,recipientCode:created.recipient_code,recipientType:type,bankCode});
   code=created.recipient_code;
  }
  return code;
 }
 async function verify(reference){
  const data=await request("/transfer/verify/"+encodeURIComponent(reference));
  if(data.reference!==reference||data.status!=="success"||data.currency!=="KES"||!Number.isSafeInteger(data.amount)||data.amount<=0)fail("PROVIDER_SETTLEMENT_NOT_VERIFIED","Paystack has not confirmed a successful KES transfer.");
  const paidAt=new Date(data.transferred_at||data.createdAt||data.created_at);
  if(!Number.isFinite(paidAt.getTime()))fail("PROVIDER_SETTLEMENT_NOT_VERIFIED","Paystack transfer timestamp is missing.");
  return Object.freeze({verified:true,status:"paid",eventId:text(data.transfer_code)?data.transfer_code:reference,reference,amountMinor:data.amount,currency:"KES",paidAt:paidAt.toISOString(),evidenceReference:"paystack-transfer-verify:"+reference});
 }
 return Object.freeze({
  providerId:"paystack_transfers",
  async healthCheck(){return Object.freeze({configured,transfersEnabled:configured&&live&&env.BARKALMO_PAYSTACK_TRANSFERS_LIVE_ACK==="I_UNDERSTAND_REAL_MONEY"});},
  async verificationHealthCheck(){return Object.freeze({configured:verificationConfigured,transfersEnabled:false});},
  async initiate(input){
   if(!configured)fail("PAYSTACK_NOT_CONFIGURED","Paystack secret key and trusted HR beneficiary resolver are required.");
   if(input.currency!=="KES"||!Number.isSafeInteger(input.amountMinor)||input.amountMinor<1)fail("PAYSTACK_AMOUNT_INVALID","Paystack transfers require a positive KES amount in minor units.");
   const rail=input.payoutRail||payoutRail;if(!["mpesa","bank"].includes(rail))fail("PAYSTACK_RAIL_INVALID","Unsupported Paystack payout rail.");
   const recipient=await recipientFor(input,rail),reference=referenceFor(input.idempotencyKey);
   const data=await request("/transfer",{method:"POST",body:{source:"balance",amount:input.amountMinor,recipient,reference,reason:"Barkalmo Super Admin approved company disbursement"}});
   if(!text(data.reference)||data.reference!==reference)fail("PAYSTACK_RESPONSE_INVALID","Paystack did not echo the idempotent transfer reference.");
   const status=String(data.status||"").toLowerCase();
   return Object.freeze({status:status==="failed"||status==="reversed"?"failed":"pending",reference,message:status==="otp"?"Paystack requires its configured transfer approval step.":"Paystack accepted the transfer from the Paystack balance; await its signed webhook and verify endpoint before marking paid."});
  },
  async verifyCallback({rawBody,headers={}}){
   if(!(rawBody instanceof Uint8Array)||rawBody.length===0)fail("INVALID_CALLBACK_BODY","Paystack webhook body is missing.");
   const signature=headers["x-paystack-signature"]||headers.get?.("x-paystack-signature");
   if(!text(secret)||!text(signature))fail("INVALID_PROVIDER_SIGNATURE","Paystack webhook signature is missing.");
   const expected=createHmac("sha512",secret).update(rawBody).digest("hex");
   const a=Buffer.from(expected,"hex"),b=Buffer.from(String(signature),"hex");
   if(a.length!==b.length||!timingSafeEqual(a,b))fail("INVALID_PROVIDER_SIGNATURE","Paystack webhook signature is invalid.");
   let event;try{event=JSON.parse(new TextDecoder().decode(rawBody));}catch{fail("INVALID_CALLBACK_BODY","Paystack webhook JSON is invalid.");}
   if(event?.event!=="transfer.success"||!text(event?.data?.reference))fail("PROVIDER_SETTLEMENT_NOT_VERIFIED","Only Paystack transfer.success events can verify a payout.");
   return verify(event.data.reference);
  }
 });
}
