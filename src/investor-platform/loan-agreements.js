import {createHash} from "node:crypto";

const isObject=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
const text=value=>typeof value==="string"?value.trim():"";
const instant=value=>{const n=Date.parse(value);return Number.isFinite(n)?n:null;};
const integer=(value,min=1,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const canonical=value=>{
 if(Array.isArray(value))return "["+value.map(canonical).join(",")+"]";
 if(isObject(value))return "{"+Object.keys(value).sort().map(k=>JSON.stringify(k)+":"+canonical(value[k])).join(",")+"}";
 return JSON.stringify(value);
};
const hash=value=>createHash("sha256").update(canonical(value)).digest("hex");
const OFFER_FIELDS=["id","applicationId","accountId","version","amountMinor","currency","annualInterestRateBps","dayCountBasis","termDays","feeMinor","totalInterestMinor","totalRepayableMinor","issuedAt","expiresAt","agreementDueAt","installments"];

export function prepareInvestorLoanAgreement({offer,agreementId,version=1,agreementText,disclosures,issuedAt=new Date().toISOString(),expiresAt}={}){
 if(!isObject(offer)||offer.status!=="accepted")return{accepted:false,code:"ACCEPTED_LOAN_OFFER_REQUIRED"};
 if(!text(agreementId)||!integer(version)||!text(agreementText)||agreementText.length<100||agreementText.length>50000)return{accepted:false,code:"INVALID_AGREEMENT_DOCUMENT"};
 if(!Array.isArray(disclosures)||disclosures.length<1||disclosures.length>30)return{accepted:false,code:"AGREEMENT_DISCLOSURES_REQUIRED"};
 const ids=new Set(),normalized=[];
 for(const item of disclosures){
  if(!isObject(item)||! /^[a-z0-9][a-z0-9._-]{1,79}$/.test(text(item.id))||!text(item.title)||!text(item.text)||text(item.text).length>5000||ids.has(item.id))return{accepted:false,code:"INVALID_AGREEMENT_DISCLOSURE"};
  ids.add(item.id);normalized.push({id:text(item.id),title:text(item.title),text:text(item.text),required:item.required!==false});
 }
 const issued=instant(issuedAt),expiry=instant(expiresAt),offerExpiry=instant(offer.expiresAt);
 if(issued===null||expiry===null||offerExpiry===null||expiry<=issued||issued>offerExpiry)return{accepted:false,code:"INVALID_AGREEMENT_EXPIRY"};
 const offerSnapshot={};for(const field of OFFER_FIELDS)offerSnapshot[field]=offer[field];
 const createdByAccountId=text(offer.createdByAccountId??offer.created_by_account_id);
 if(!createdByAccountId)return{accepted:false,code:"OFFER_CREATOR_REQUIRED"};
 const document={agreementId,version,offer:offerSnapshot,agreementText:text(agreementText),disclosures:normalized,issuedAt:new Date(issued).toISOString(),expiresAt:new Date(expiry).toISOString()};
 return{accepted:true,agreement:{...document,documentHash:hash(document),accountId:offer.accountId,offerId:offer.id,offerVersion:offer.version,createdByAccountId,status:"pending_investor_signature",investorSignedAt:null,investorSignature:null,countersignedAt:null,countersignedByAccountId:null,executedAt:null},loanCreated:false,disbursementAuthorized:false,moneyMovementPerformed:false};
}

export function signInvestorLoanAgreement({agreement,accountId,typedFullName,documentHash,consent,disclosureAcknowledgements,now=new Date().toISOString()}={}){
 if(!isObject(agreement)||agreement.status!=="pending_investor_signature")return{accepted:false,code:"AGREEMENT_NOT_AWAITING_INVESTOR_SIGNATURE"};
 if(!accountId||accountId!==agreement.accountId)return{accepted:false,code:"AGREEMENT_ACCOUNT_MISMATCH"};
 const timestamp=instant(now),expiry=instant(agreement.expiresAt);
 if(timestamp===null||expiry===null)return{accepted:false,code:"INVALID_AGREEMENT_DATES"};
 if(timestamp>expiry)return{accepted:false,code:"AGREEMENT_EXPIRED"};
 if(consent!==true||text(typedFullName).length<3||text(typedFullName).length>160||documentHash!==agreement.documentHash)return{accepted:false,code:"EXPLICIT_AGREEMENT_CONSENT_REQUIRED"};
 const required=agreement.disclosures.filter(x=>x.required).map(x=>x.id);
 const acknowledged=new Set(Array.isArray(disclosureAcknowledgements)?disclosureAcknowledgements.filter(x=>typeof x==="string"):[]);
 if(required.some(id=>!acknowledged.has(id)))return{accepted:false,code:"REQUIRED_DISCLOSURES_NOT_ACKNOWLEDGED"};
 return{accepted:true,agreement:{...agreement,status:"investor_signed",investorSignedAt:new Date(timestamp).toISOString(),investorSignature:{typedFullName:text(typedFullName),documentHash:agreement.documentHash,consent:true,acknowledgedDisclosureIds:[...acknowledged].sort()}},executed:false,loanCreated:false,disbursementAuthorized:false,moneyMovementPerformed:false};
}

export function countersignInvestorLoanAgreement({agreement,adminAccountId,adminAuthorized,documentHash,now=new Date().toISOString()}={}){
 if(!isObject(agreement)||agreement.status!=="investor_signed")return{accepted:false,code:"INVESTOR_SIGNATURE_REQUIRED"};
 if(adminAuthorized!==true||!text(adminAccountId))return{accepted:false,code:"SUPER_ADMIN_AUTHORIZATION_REQUIRED"};
 if(!agreement.createdByAccountId||adminAccountId===agreement.createdByAccountId)return{accepted:false,code:"INDEPENDENT_COUNTERSIGN_REQUIRED"};
 if(documentHash!==agreement.documentHash)return{accepted:false,code:"AGREEMENT_DOCUMENT_HASH_MISMATCH"};
 const timestamp=instant(now),expiry=instant(agreement.expiresAt);
 if(timestamp===null||expiry===null||timestamp>expiry)return{accepted:false,code:"AGREEMENT_EXPIRED"};
 return{accepted:true,agreement:{...agreement,status:"executed",countersignedAt:new Date(timestamp).toISOString(),countersignedByAccountId:adminAccountId,executedAt:new Date(timestamp).toISOString()},executed:true,loanCreated:false,disbursementAuthorized:false,moneyMovementPerformed:false};
}

export function expireInvestorLoanAgreement({agreement,now=new Date().toISOString()}={}){
 if(!isObject(agreement)||!["pending_investor_signature","investor_signed"].includes(agreement.status))return{accepted:false,code:"AGREEMENT_NOT_EXPIRABLE"};
 const timestamp=instant(now),expiry=instant(agreement.expiresAt);
 if(timestamp===null||expiry===null||timestamp<=expiry)return{accepted:false,code:"AGREEMENT_NOT_EXPIRED"};
 return{accepted:true,agreement:{...agreement,status:"expired",expiredAt:new Date(timestamp).toISOString()},loanCreated:false,disbursementAuthorized:false,moneyMovementPerformed:false};
}
