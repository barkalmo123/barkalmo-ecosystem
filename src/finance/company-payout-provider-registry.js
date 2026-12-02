import {createCompanyPayoutAdapter as createEquityJengaPayoutAdapter} from "./equity-jenga-payout-adapter.js";
import {createCompanyPayoutAdapter as createMpesaB2cPayoutAdapter} from "./mpesa-b2c-payout-adapter.js";
import {isAbsolute} from "node:path";
import {pathToFileURL} from "node:url";

const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const text=v=>typeof v==="string"&&v.trim().length>0;
const RAILS=Object.freeze({
 mpesa:"mpesa_b2c",
 bank:"bank_transfer"
});
const CONFIG=Object.freeze({
 mpesa:{env:"BARKALMO_COMPANY_MPESA_B2C_ADAPTER_MODULE",id:"mpesa_b2c",label:"M-Pesa B2C"},
 bank:{env:"BARKALMO_COMPANY_BANK_TRANSFER_ADAPTER_MODULE",id:"bank_transfer",label:"Equity Bank (Jenga)"}
});

/**
 * Loads independently maintained, server-only payout adapters. The platform deliberately
 * does not ship fake provider endpoints or infer a bank API. Each adapter must implement
 * idempotent initiation and provider-specific callback verification with an independent
 * settlement lookup before it can report a payment as verified.
 */
export async function createCompanyPayoutProviderRegistry({env=process.env,fetchImpl=fetch,beneficiaryResolver:suppliedBeneficiaryResolver=null}={}){
 const adapters=new Map(),failures=new Map();
 let beneficiaryResolver=suppliedBeneficiaryResolver;
 const resolverPath=env.BARKALMO_COMPANY_BENEFICIARY_RESOLVER_MODULE;
 if(!beneficiaryResolver&&text(resolverPath)){
  try{
   if(!isAbsolute(resolverPath))throw new Error("Beneficiary resolver module path must be absolute.");
   const resolverModule=await import(pathToFileURL(resolverPath).href);
   if(typeof resolverModule.createCompanyBeneficiaryResolver!=="function")throw new Error("Resolver module must export createCompanyBeneficiaryResolver({env}).");
   beneficiaryResolver=await resolverModule.createCompanyBeneficiaryResolver({env});
   if(typeof beneficiaryResolver?.resolve!=="function")throw new Error("Beneficiary resolver must implement resolve({token}).");
  }catch{beneficiaryResolver=null;}
 }
 for(const [rail,cfg] of Object.entries(CONFIG)){
  const path=env[cfg.env];
  
  try{
   let mod;
   if(text(path)){
    if(!isAbsolute(path))throw new Error("Provider adapter module path must be absolute.");
    mod=await import(pathToFileURL(path).href);
   }else mod={createCompanyPayoutAdapter:rail==="mpesa"?createMpesaB2cPayoutAdapter:createEquityJengaPayoutAdapter};
   if(typeof mod.createCompanyPayoutAdapter!=="function")throw new Error("Provider module must export createCompanyPayoutAdapter({env,fetchImpl}).");
   const adapter=await mod.createCompanyPayoutAdapter({env,fetchImpl,beneficiaryResolver});
   if(adapter?.providerId!==cfg.id||typeof adapter.initiate!=="function"||typeof adapter.verifyCallback!=="function"||typeof adapter.healthCheck!=="function")throw new Error("Provider adapter does not satisfy the secure company payout contract.");
   adapters.set(rail,Object.freeze(adapter));
   failures.delete(rail);
  }catch(error){
   failures.set(rail,error?.message==="Provider adapter module path must be absolute."?error.message:"Provider adapter could not be loaded or failed contract validation.");
  }
 }
 const liveEnabled=env.BARKALMO_COMPANY_PAYOUTS_LIVE_ENABLED==="true";
 return Object.freeze({
  readiness:async()=>{
   const out={};
   for(const [rail,cfg] of Object.entries(CONFIG)){
    const adapter=adapters.get(rail);
    let health=null,configured=false;
    if(adapter){try{health=await adapter.healthCheck();configured=health?.configured===true;}catch{}}
    out[rail]=Object.freeze({provider:cfg.id,label:cfg.label,status:adapter?(configured?(liveEnabled&&health?.transfersEnabled===true?"live_enabled":"adapter_loaded"):"provider_not_ready"):"not_connected",liveTransfersEnabled:liveEnabled&&configured&&health?.transfersEnabled===true,detail:failures.get(rail)||(configured?(liveEnabled&&health?.transfersEnabled===true?"Adapter contract and provider health check passed; live initiation is enabled.":"Adapter contract and provider health check passed; live initiation remains gated by the global live-transfer flag and provider transfer readiness."):"Provider adapter is loaded but its provider health check is not ready.")});
   }
   return Object.freeze(out);
  },
  getVerifier:async(rail)=>{
   const adapter=adapters.get(rail);
   if(!adapter)return null;
   let health;try{health=await (typeof adapter.verificationHealthCheck==="function"?adapter.verificationHealthCheck():adapter.healthCheck());}catch{return null;}
   if(health?.configured!==true)return null;
   return Object.freeze({providerId:adapter.providerId,verifyCallback:async({rawBody,headers})=>{
    const result=await adapter.verifyCallback({rawBody,headers});
    if(!result||result.verified!==true||result.status!=="paid"||!text(result.eventId)||!text(result.reference)||!Number.isSafeInteger(result.amountMinor)||result.amountMinor<=0||result.currency!=="KES"||!text(result.paidAt)||!text(result.evidenceReference))fail("PROVIDER_SETTLEMENT_NOT_VERIFIED","Provider callback did not include independent settlement evidence.");
    return Object.freeze({provider:adapter.providerId,eventId:result.eventId,reference:result.reference,amountMinor:result.amountMinor,currency:result.currency,paidAt:result.paidAt,evidenceReference:result.evidenceReference});
   }});
  },
  get:async(rail)=>{
   const adapter=adapters.get(rail);
   if(!adapter||!liveEnabled)return null;
   let health;try{health=await adapter.healthCheck();}catch{return null;}
   if(health?.configured!==true||health?.transfersEnabled!==true)return null;
   return Object.freeze({
    providerId:adapter.providerId,
    initiate:async input=>{
     if(!text(input?.idempotencyKey)||!text(input?.beneficiaryToken)||!Number.isSafeInteger(input?.amountMinor)||input.amountMinor<=0||input.currency!=="KES")fail("INVALID_PAYOUT_INSTRUCTION","A valid idempotency key, vaulted beneficiary reference and positive KES amount are required.");
     const result=await adapter.initiate(Object.freeze({...input}));
     if(!result||!["accepted","pending","failed"].includes(result.status)||!text(result.reference))fail("PROVIDER_RESPONSE_INVALID","Provider returned an invalid or unreferenced payout response.");
     return Object.freeze({status:result.status,provider:adapter.providerId,reference:result.reference,message:text(result.message)?result.message:"Provider instruction submitted."});
    },
    verifyCallback:async({rawBody,headers})=>{
     const result=await adapter.verifyCallback({rawBody,headers});
     if(!result||result.verified!==true||result.status!=="paid"||!text(result.eventId)||!text(result.reference)||!Number.isSafeInteger(result.amountMinor)||result.amountMinor<=0||result.currency!=="KES"||!text(result.paidAt)||!text(result.evidenceReference))fail("PROVIDER_SETTLEMENT_NOT_VERIFIED","Provider callback did not include independent settlement evidence.");
     return Object.freeze({provider:adapter.providerId,eventId:result.eventId,reference:result.reference,amountMinor:result.amountMinor,currency:result.currency,paidAt:result.paidAt,evidenceReference:result.evidenceReference});
    }
   });
  }
 });
}
