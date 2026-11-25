import {createCipheriv,createDecipheriv,randomBytes} from "node:crypto";

const AAD_FIELDS=["accountId","invitationId","expiresAt"];
function associatedData(context){
 if(!context||AAD_FIELDS.some(key=>typeof context[key]!=="string"||!context[key]))throw new TypeError("Invitation encryption context is incomplete.");
 return Buffer.from(JSON.stringify(AAD_FIELDS.map(key=>context[key])),"utf8");
}
function decodeKey(value){
 if(typeof value!=="string"||!/^[A-Za-z0-9+/]{43}=$/.test(value))throw new Error("BARKALMO_INVITATION_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
 const key=Buffer.from(value,"base64");
 if(key.length!==32||key.toString("base64")!==value)throw new Error("BARKALMO_INVITATION_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
 return key;
}
export function createInvitationTokenSealer({key=process.env.BARKALMO_INVITATION_ENCRYPTION_KEY,random=randomBytes}={}){
 const secret=decodeKey(key);
 if(typeof random!=="function")throw new TypeError("Cryptographic random source is required.");
 return Object.freeze({
  seal({token,accountId,invitationId,expiresAt}={}){
   if(typeof token!=="string"||token.length<32||token.length>256)throw new TypeError("Invitation token is invalid.");
   const iv=random(12);if(!Buffer.isBuffer(iv)||iv.length!==12)throw new Error("Invitation encryption IV generation failed.");
   const cipher=createCipheriv("aes-256-gcm",secret,iv);
   cipher.setAAD(associatedData({accountId,invitationId,expiresAt}));
   const ciphertext=Buffer.concat([cipher.update(token,"utf8"),cipher.final()]);
   return Object.freeze({version:1,algorithm:"A256GCM",iv:iv.toString("base64url"),ciphertext:ciphertext.toString("base64url"),tag:cipher.getAuthTag().toString("base64url")});
  },
  open({envelope,accountId,invitationId,expiresAt}={}){
   if(!envelope||envelope.version!==1||envelope.algorithm!=="A256GCM"||typeof envelope.iv!=="string"||typeof envelope.ciphertext!=="string"||typeof envelope.tag!=="string")throw new TypeError("Invitation delivery envelope is invalid.");
   const iv=Buffer.from(envelope.iv,"base64url"),ciphertext=Buffer.from(envelope.ciphertext,"base64url"),tag=Buffer.from(envelope.tag,"base64url");
   if(iv.length!==12||tag.length!==16||ciphertext.length<32||ciphertext.length>256)throw new TypeError("Invitation delivery envelope is invalid.");
   const decipher=createDecipheriv("aes-256-gcm",secret,iv);
   decipher.setAAD(associatedData({accountId,invitationId,expiresAt}));decipher.setAuthTag(tag);
   return Buffer.concat([decipher.update(ciphertext),decipher.final()]).toString("utf8");
  }
 });
}
