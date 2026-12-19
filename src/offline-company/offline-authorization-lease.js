import {createPublicKey,sign,verify,randomUUID} from "node:crypto";

const text=value=>typeof value==="string"&&value.trim().length>0;
const fail=(code,message,status=400)=>{throw Object.assign(new Error(message),{code,status});};
const b64=value=>Buffer.from(value).toString("base64url");
const decode=value=>Buffer.from(value,"base64url");
const allowedCapabilities=new Set(["offline-company:access","offline-company:read","offline-company:task:work","offline-company:reference:read"]);

function canonicalJson(value){return JSON.stringify(value,Object.keys(value).sort());}
function normalizeClaims(claims){
 if(!claims||typeof claims!=="object"||Array.isArray(claims))fail("INVALID_LEASE","Lease claims are invalid.");
 const required=["iss","sub","aud","jti","device_id","account_id","device_fingerprint","release_id","policy_version","iat","nbf","exp"];
 for(const key of required)if(!(key in claims))fail("INVALID_LEASE","A required lease claim is missing.");
 if(!text(claims.iss)||!text(claims.sub)||claims.sub!==claims.account_id||claims.aud!=="barkalmo-offline-company"||!text(claims.jti)||!text(claims.device_id)||!text(claims.account_id)||!/^[a-f0-9]{64}$/.test(claims.device_fingerprint)||!text(claims.release_id)||!text(claims.policy_version))fail("INVALID_LEASE","Lease identity claims are invalid.");
 if(!Number.isSafeInteger(claims.iat)||!Number.isSafeInteger(claims.nbf)||!Number.isSafeInteger(claims.exp)||claims.exp<=claims.iat||claims.nbf>claims.exp)fail("INVALID_LEASE","Lease time claims are invalid.");
 if(!Array.isArray(claims.capabilities)||claims.capabilities.some(value=>!allowedCapabilities.has(value))||new Set(claims.capabilities).size!==claims.capabilities.length)fail("INVALID_LEASE","Lease capabilities are invalid.");
 return claims;
}

/** Ed25519 signed, device-bound offline lease (JWS compact serialization).
 * Keys are injected by the host's managed key provider; this module never reads
 * environment variables or persists signing material.
 */
export function createOfflineCompanyLeaseService({issuer="https://api.barkalmo.co.ke",keyId,privateKey,publicKey,policy,clock=()=>new Date(),idFactory=randomUUID}={}){
 if(!text(keyId)||keyId.length>80||!privateKey||!publicKey||typeof policy!=="function")throw new TypeError("A key ID, managed Ed25519 signing key pair, and lease policy provider are required.");
 const privateObject=privateKey.type==="private"?privateKey:privateKey;
 const publicObject=publicKey.type==="public"?publicKey:createPublicKey(publicKey);
 if(privateObject.asymmetricKeyType!=="ed25519"||publicObject.asymmetricKeyType!=="ed25519")throw new TypeError("Offline Company lease signing keys must be Ed25519.");
 return Object.freeze({
  issue({device,accountId,capabilities=[],releaseId}={}){
   const now=clock(),nowSeconds=Math.floor(now.getTime()/1000);
   if(!device||device.state!=="approved"||device.accountId!==accountId||!text(device.deviceId)||!/^[a-f0-9]{64}$/.test(device.keyFingerprint||""))fail("DEVICE_NOT_APPROVED","Only the approved account-bound device may receive an offline lease.",403);
   if(!text(releaseId)||device.releaseId!==releaseId)fail("RELEASE_MISMATCH","The device release does not match the requested lease.",403);
   if(!Array.isArray(capabilities)||capabilities.length===0||capabilities.some(value=>!allowedCapabilities.has(value)))fail("INVALID_LEASE_CAPABILITIES","Only explicitly permitted offline capabilities can be leased.");
   const settings=policy({accountId,deviceId:device.deviceId,releaseId});
   const maxLifetimeSeconds=settings?.maxLifetimeSeconds;
   if(!Number.isSafeInteger(maxLifetimeSeconds)||maxLifetimeSeconds<300||maxLifetimeSeconds>30*24*3600||!text(settings.policyVersion))fail("LEASE_POLICY_INVALID","The configured offline lease policy is invalid.",503);
   const lifetimeSeconds=Math.min(maxLifetimeSeconds,Number.isSafeInteger(settings.requestedLifetimeSeconds)?settings.requestedLifetimeSeconds:maxLifetimeSeconds);
   if(lifetimeSeconds<300)fail("LEASE_LIFETIME_INVALID","The requested lease lifetime is too short.");
   const claims=normalizeClaims({iss:issuer,sub:accountId,aud:"barkalmo-offline-company",jti:idFactory(),device_id:device.deviceId,account_id:accountId,device_fingerprint:device.keyFingerprint,release_id:releaseId,policy_version:settings.policyVersion,capabilities:[...new Set(capabilities)].sort(),iat:nowSeconds,nbf:nowSeconds,exp:nowSeconds+lifetimeSeconds});
   const header={alg:"EdDSA",typ:"JWT",kid:keyId};
   const signingInput=b64(JSON.stringify(header))+"."+b64(JSON.stringify(claims));
   const signature=sign(null,Buffer.from(signingInput),privateObject);
   return Object.freeze({lease:signingInput+"."+signature.toString("base64url"),leaseId:claims.jti,issuedAt:new Date(claims.iat*1000).toISOString(),expiresAt:new Date(claims.exp*1000).toISOString(),lifetimeSeconds,policyVersion:claims.policy_version,keyId});
  }
 });
}

export function verifyOfflineCompanyLease({lease,keys,expectedIssuer="https://api.barkalmo.co.ke",expectedAccountId,expectedDeviceId,expectedDeviceFingerprint,expectedReleaseId,clock=()=>new Date()}={}){
 if(!text(lease)||lease.length>8192||!keys||typeof keys!=="object")fail("LEASE_INVALID","A signed offline lease is required.",401);
 const parts=lease.split(".");
 if(parts.length!==3)fail("LEASE_INVALID","The offline lease format is invalid.",401);
 let header,claims;
 try{header=JSON.parse(decode(parts[0]).toString("utf8"));claims=JSON.parse(decode(parts[1]).toString("utf8"));}catch{fail("LEASE_INVALID","The offline lease cannot be decoded.",401);}
 if(header?.alg!=="EdDSA"||header?.typ!=="JWT"||!text(header.kid)||!Object.hasOwn(keys,header.kid))fail("LEASE_KEY_UNKNOWN","The offline lease signing key is not trusted.",401);
 let valid=false;try{const key=keys[header.kid].type==="public"?keys[header.kid]:createPublicKey(keys[header.kid]);valid=key.asymmetricKeyType==="ed25519"&&verify(null,Buffer.from(parts[0]+"."+parts[1]),key,decode(parts[2]));}catch{valid=false;}
 if(!valid)fail("LEASE_SIGNATURE_INVALID","The offline lease signature is invalid.",401);
 normalizeClaims(claims);
 const now=Math.floor(clock().getTime()/1000);
 if(claims.iss!==expectedIssuer||claims.aud!=="barkalmo-offline-company"||claims.nbf>now||claims.iat>now+60||claims.exp<=now)fail("LEASE_EXPIRED_OR_NOT_YET_VALID","The offline authorization lease is expired or not yet valid.",401);
 if((expectedAccountId&&claims.account_id!==expectedAccountId)||(expectedDeviceId&&claims.device_id!==expectedDeviceId)||(expectedDeviceFingerprint&&claims.device_fingerprint!==expectedDeviceFingerprint)||(expectedReleaseId&&claims.release_id!==expectedReleaseId))fail("LEASE_DEVICE_BINDING_MISMATCH","The offline lease belongs to a different account, device, or release.",401);
 return Object.freeze({...claims});
}
