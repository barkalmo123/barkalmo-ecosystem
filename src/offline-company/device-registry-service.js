import {createHash,createPublicKey,randomBytes,randomUUID,timingSafeEqual,verify as verifySignature} from "node:crypto";

const text=value=>typeof value==="string"&&value.trim().length>0;
const fail=(code,message,status=400)=>{throw Object.assign(new Error(message),{code,status});};
const PLATFORMS=new Set(["windows","macos","linux","android","web"]);
const STATES=new Set(["pending_approval","approved","rejected","suspended","revoked"]);
const sha256=value=>createHash("sha256").update(value).digest("hex");
const fingerprint=key=>createHash("sha256").update(key.export({type:"spki",format:"der"})).digest("hex");
const cleanLabel=value=>String(value||"").trim().replace(/[<>\u0000-\u001f]/g,"").slice(0,80);

/**
 * Device lifecycle orchestration. Persistence is injected and must use the
 * central identity/security database (never the HR database). Repository
 * methods that mutate state must be transactional and append audit events.
 */
export function createOfflineCompanyDeviceService({repository,authorize,clock=()=>new Date(),idFactory=randomUUID,randomToken=()=>randomBytes(32).toString("base64url"),leaseService=null}={}){
 if(!repository||typeof repository.createPending!=="function"||typeof repository.listForAccount!=="function"||typeof repository.listPending!=="function"||typeof repository.decide!=="function"||typeof repository.getById!=="function"||typeof repository.rotateCredential!=="function"||typeof repository.createChallenge!=="function"||typeof repository.consumeChallenge!=="function"||typeof repository.markDeviceVerified!=="function"||typeof repository.issueActivationKey!=="function"||typeof repository.consumeActivationAndCreatePending!=="function")throw new TypeError("A complete persistent device registry repository is required.");
 if(typeof authorize!=="function")throw new TypeError("Trusted permission authorization is required.");
 async function requirePermission(actor,permission){
  if(!actor||!text(actor.accountId))fail("AUTHENTICATION_REQUIRED","A verified Barkalmo account is required.",401);
  if(await authorize({actor,permission})!==true)fail("FORBIDDEN","This device operation is not permitted.",403);
 }
 function parsePublicKey(value){
  if(!text(value)||value.length>4096)fail("INVALID_DEVICE_KEY","A valid device public key is required.");
  let key;try{key=createPublicKey(value);}catch{fail("INVALID_DEVICE_KEY","The device public key is invalid.");}
  if(key.asymmetricKeyType!=="ed25519")fail("UNSUPPORTED_DEVICE_KEY","Only Ed25519 device keys are accepted.");
  return {pem:key.export({type:"spki",format:"pem"}).toString(),fingerprint:fingerprint(key)};
 }
 return Object.freeze({
  async issueActivationKey({actor,targetAccountId,releaseId,platform=null,expiresInHours=24}={}){
   await requirePermission(actor,"offline-company:devices:manage");
   if(!text(targetAccountId)||!text(releaseId)||releaseId.length>100|| (platform!==null&&!PLATFORMS.has(platform)))fail("INVALID_ACTIVATION_REQUEST","A target account, release, and supported optional platform are required.");
   if(!Number.isInteger(expiresInHours)||expiresInHours<1||expiresInHours>168)fail("INVALID_ACTIVATION_EXPIRY","Activation keys may expire between 1 and 168 hours.");
   const rawActivationKey="BKOC-"+randomBytes(32).toString("base64url");
   const issuedAt=clock(),expiresAt=new Date(issuedAt.getTime()+expiresInHours*3600000);
   const row=await repository.issueActivationKey({activationKeyId:idFactory(),accountId:targetAccountId,releaseId,platform,keyHash:sha256(rawActivationKey),issuedBy:actor.accountId,issuedAt:issuedAt.toISOString(),expiresAt:expiresAt.toISOString()});
   return Object.freeze({activationKeyId:row.activationKeyId,activationKey:rawActivationKey,accountId:targetAccountId,releaseId,platform,issuedAt:row.issuedAt,expiresAt:row.expiresAt,displayOnce:true});
  },
  async enroll({actor,activationKey,publicKey,platform,architecture,deviceLabel,releaseId}={}){
   await requirePermission(actor,"offline-company:device:enroll");
   if(!PLATFORMS.has(platform))fail("INVALID_PLATFORM","The requested platform is not supported.");
   if(!text(architecture)||architecture.length>40||!text(releaseId)||releaseId.length>100||!text(activationKey)||activationKey.length>128)fail("INVALID_ENROLLMENT","Activation key, device architecture, and release are required.");
   const key=parsePublicKey(publicKey);
   const deviceId=idFactory(),requestedAt=clock().toISOString();
   const row=await repository.consumeActivationAndCreatePending({activationKeyHash:sha256(activationKey),device:{deviceId,accountId:actor.accountId,publicKey:key.pem,keyFingerprint:key.fingerprint,platform,architecture,deviceLabel:cleanLabel(deviceLabel)||"Barkalmo device",releaseId,requestedAt}});
   if(!row)fail("ACTIVATION_KEY_INVALID","This activation key is invalid, expired, already used, revoked, or not issued for this account, release, or platform.",403);
   return Object.freeze({deviceId:row.deviceId,state:"pending_approval",requestedAt:row.requestedAt,activationConsumed:true,superadminApprovalRequired:true});
  },
  async listMine({actor}={}){
   await requirePermission(actor,"offline-company:device:self:read");
   const rows=await repository.listForAccount({accountId:actor.accountId});
   return rows.map(row=>({deviceId:row.deviceId,deviceLabel:row.deviceLabel,platform:row.platform,architecture:row.architecture,state:STATES.has(row.state)?row.state:"pending_approval",releaseId:row.releaseId,requestedAt:row.requestedAt,approvedAt:row.approvedAt,lastSeenAt:row.lastSeenAt}));
  },
  async listPending({actor}={}){
   await requirePermission(actor,"offline-company:devices:manage");
   const rows=await repository.listPending();
   return rows.map(row=>({deviceId:row.deviceId,accountId:row.accountId,deviceLabel:row.deviceLabel,platform:row.platform,architecture:row.architecture,releaseId:row.releaseId,requestedAt:row.requestedAt,keyFingerprint:row.keyFingerprint}));
  },
  async decide({actor,deviceId,decision,reason=""}={}){
   await requirePermission(actor,"offline-company:devices:manage");
   if(!text(deviceId)||!["approve","reject","suspend","revoke"].includes(decision))fail("INVALID_DEVICE_DECISION","The device decision is invalid.");
   if(typeof reason!=="string"||reason.length>500)fail("INVALID_REASON","The decision reason is invalid.");
   const rawCredential=decision==="approve"?randomToken():null;
   const credentialHash=rawCredential?sha256(rawCredential):null;
   const result=await repository.decide({deviceId,decision,actorAccountId:actor.accountId,reason:reason.trim(),credentialHash,decidedAt:clock().toISOString()});
   if(!result)fail("DEVICE_NOT_FOUND","The device was not found.",404);
   return Object.freeze({deviceId:result.deviceId,state:result.state,...(rawCredential?{deviceCredential:rawCredential}:{}),updatedAt:result.updatedAt});
  },
  async createChallenge({actor,deviceId,deviceCredential}={}){
   await requirePermission(actor,"offline-company:access");
   if(!text(deviceId)||!text(deviceCredential)||deviceCredential.length>512)fail("INVALID_DEVICE_CREDENTIAL","A device ID and credential are required.",401);
   const device=await repository.getById({deviceId});
   if(!device||device.accountId!==actor.accountId||device.state!=="approved"||!device.credentialHash)fail("DEVICE_NOT_APPROVED","This device is not approved.",403);
   const supplied=Buffer.from(sha256(deviceCredential),"hex"),stored=Buffer.from(device.credentialHash,"hex");
   if(stored.length!==supplied.length||!timingSafeEqual(stored,supplied))fail("INVALID_DEVICE_CREDENTIAL","The device credential is invalid.",401);
   const challenge=randomBytes(32).toString("base64url"),challengeId=idFactory(),expiresAt=new Date(clock().getTime()+120000).toISOString();
   await repository.createChallenge({challengeId,deviceId,challengeHash:sha256(challenge),expiresAt,createdAt:clock().toISOString()});
   const signedPayload=["barkalmo-offline-device-v1",challengeId,deviceId,challenge,expiresAt].join("\n");
   return Object.freeze({challengeId,deviceId,challenge,expiresAt,signedPayload,algorithm:"Ed25519"});
  },
  async verifyChallenge({actor,challengeId,deviceId,challenge,signature}={}){
   await requirePermission(actor,"offline-company:access");
   if(!text(challengeId)||!text(deviceId)||!text(challenge)||challenge.length>128||!text(signature)||signature.length>256||!/^[A-Za-z0-9_-]+$/.test(signature))fail("INVALID_DEVICE_PROOF","A valid challenge signature is required.");
   const consumed=await repository.consumeChallenge({challengeId,deviceId,accountId:actor.accountId,consumedAt:clock().toISOString()});
   if(!consumed)fail("CHALLENGE_EXPIRED_OR_USED","The device challenge is expired, invalid, or already used.",401);
   const suppliedHash=Buffer.from(sha256(challenge),"hex"),storedHash=Buffer.from(consumed.challengeHash,"hex");
   if(storedHash.length!==suppliedHash.length||!timingSafeEqual(storedHash,suppliedHash))fail("INVALID_DEVICE_PROOF","The device challenge does not match.",401);
   const key=createPublicKey(consumed.publicKey);
   const signedPayload=["barkalmo-offline-device-v1",challengeId,deviceId,challenge,new Date(consumed.expiresAt).toISOString()].join("\n");
   let valid=false;try{valid=verifySignature(null,Buffer.from(signedPayload,"utf8"),key,Buffer.from(signature,"base64url"));}catch{valid=false;}
   if(!valid)fail("INVALID_DEVICE_PROOF","The device signature could not be verified.",401);
   const verifiedAt=clock().toISOString();
   if(await repository.markDeviceVerified({deviceId,accountId:actor.accountId,verifiedAt})!==true)fail("DEVICE_NOT_APPROVED","The device is no longer approved.",403);
   return Object.freeze({deviceId,state:"approved",verified:true,verifiedAt});
  },
  async issueLease({actor,challengeId,deviceId,challenge,signature}={}){
   if(!leaseService||typeof leaseService.issue!=="function")fail("LEASE_SERVICE_UNAVAILABLE","Offline authorization is not configured on this server.",503);
   await this.verifyChallenge({actor,challengeId,deviceId,challenge,signature});
   const device=await repository.getById({deviceId});
   if(!device||device.accountId!==actor.accountId||device.state!=="approved")fail("DEVICE_NOT_APPROVED","The device is no longer approved.",403);
   return leaseService.issue({device,accountId:actor.accountId,capabilities:["offline-company:access"],releaseId:device.releaseId});
  },
  async rotateCredential({actor,deviceId}={}){
   await requirePermission(actor,"offline-company:devices:manage");
   if(!text(deviceId))fail("INVALID_DEVICE_ID","A device ID is required.");
   const rawCredential=randomToken();
   const result=await repository.rotateCredential({deviceId,actorAccountId:actor.accountId,credentialHash:sha256(rawCredential),rotatedAt:clock().toISOString()});
   if(!result)fail("DEVICE_NOT_APPROVED","Only an approved device can rotate its credential.",409);
   return Object.freeze({deviceId,deviceCredential:rawCredential,updatedAt:result.updatedAt});
  }
 });
}
