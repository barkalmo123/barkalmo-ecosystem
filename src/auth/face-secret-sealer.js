import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
function decodeKey(value){if(typeof value!=="string"||!value.trim())return null;const key=Buffer.from(value,"base64");return key.length===32?key:null;}
export function createFaceSecretSealer({key}={}) {
 const secret=decodeKey(key);
 if(!secret)throw new TypeError("BARKALMO_FACE_CREDENTIAL_KEY must be a base64-encoded 32-byte key.");
 return Object.freeze({
  seal(value,{context="face-secret-v1"}={}) {
   if(typeof value!=="string"||!value.length||value.length>4096)throw new TypeError("A bounded non-empty secret is required.");
   if(typeof context!=="string"||!context||context.length>128)throw new TypeError("A valid encryption context is required.");
   const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",secret,iv);cipher.setAAD(Buffer.from(context,"utf8"));
   const ciphertext=Buffer.concat([cipher.update(value,"utf8"),cipher.final()]);
   return ["v1",Buffer.from(context).toString("base64url"),iv.toString("base64url"),cipher.getAuthTag().toString("base64url"),ciphertext.toString("base64url")].join(".");
  },
  open(envelope,{context="face-secret-v1"}={}) {
   if(typeof envelope!=="string"||envelope.length>8192)throw new TypeError("An encrypted secret envelope is required.");
   const [version,contextText,ivText,tagText,dataText,...rest]=envelope.split(".");
   if(version!=="v1"||!contextText||!ivText||!tagText||!dataText||rest.length)throw new Error("Invalid encrypted face secret envelope.");
   if(Buffer.from(contextText,"base64url").toString("utf8")!==context)throw new Error("Encrypted face secret context mismatch.");
   const decipher=createDecipheriv("aes-256-gcm",secret,Buffer.from(ivText,"base64url"));decipher.setAAD(Buffer.from(context,"utf8"));decipher.setAuthTag(Buffer.from(tagText,"base64url"));
   return Buffer.concat([decipher.update(Buffer.from(dataText,"base64url")),decipher.final()]).toString("utf8");
  }
 });
}
