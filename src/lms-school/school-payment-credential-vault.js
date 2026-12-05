import {createCipheriv,createDecipheriv,randomBytes} from "node:crypto";
const decodeKey=value=>{if(typeof value!=="string"||!value.trim())return null;const key=Buffer.from(value,"base64");return key.length===32?key:null;};
export function createLmsSchoolPaymentCredentialVault({key,keyVersion=1}={}){
 const secret=decodeKey(key);
 if(!secret)throw new TypeError("BARKALMO_LMS_SCHOOL_PAYMENT_VAULT_KEY must be a base64-encoded 32-byte key.");
 if(!Number.isInteger(keyVersion)||keyVersion<1||keyVersion>32767)throw new TypeError("A positive credential key version is required.");
 const aad=({schoolId,paymentMethodId})=>{if(typeof schoolId!=="string"||typeof paymentMethodId!=="string")throw new TypeError("School and payment method identifiers are required.");return Buffer.from("barkalmo:lms-school-payment:v1:"+schoolId+":"+paymentMethodId,"utf8");};
 return Object.freeze({
  seal({schoolId,paymentMethodId,value}={}){if(typeof value!=="string"||!value.trim())throw new TypeError("Payment credentials are required.");const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",secret,iv);cipher.setAAD(aad({schoolId,paymentMethodId}));const ciphertext=Buffer.concat([cipher.update(value,"utf8"),cipher.final()]);return Object.freeze({ciphertext:ciphertext.toString("base64url"),iv:iv.toString("base64url"),tag:cipher.getAuthTag().toString("base64url"),keyVersion});},
  open({schoolId,paymentMethodId,ciphertext,iv,tag,keyVersion:storedVersion}={}){if(storedVersion!==keyVersion||![ciphertext,iv,tag].every(v=>typeof v==="string"&&v.length>0))throw new Error("Unsupported or invalid LMS payment credential envelope.");const decipher=createDecipheriv("aes-256-gcm",secret,Buffer.from(iv,"base64url"));decipher.setAAD(aad({schoolId,paymentMethodId}));decipher.setAuthTag(Buffer.from(tag,"base64url"));return Buffer.concat([decipher.update(Buffer.from(ciphertext,"base64url")),decipher.final()]).toString("utf8");}
 });
}
