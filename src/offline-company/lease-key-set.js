import {createPublicKey} from "node:crypto";

const fail=message=>{throw new Error(message);};

/**
 * Build the public verification set for offline leases.
 * The active signing key is first; previous public-only keys remain trusted
 * until every lease they signed has expired and the configured grace period ends.
 */
export function createOfflineCompanyLeaseKeySet({issuer="https://api.barkalmo.co.ke",activeKeyId,activePublicKey,previousKeys=[]}={}){
 if(typeof issuer!=="string"||!issuer.startsWith("https://"))fail("Offline Company lease issuer must use HTTPS.");
 if(typeof activeKeyId!=="string"||!activeKeyId.trim()||activeKeyId.length>80||!activePublicKey)fail("An active Ed25519 lease key is required.");
 if(!Array.isArray(previousKeys)||previousKeys.length>10)fail("At most ten previous offline lease verification keys may be configured.");
 const entries=[{keyId:activeKeyId,publicKey:activePublicKey},...previousKeys];
 const seen=new Set();
 const keys=entries.map(entry=>{
  if(!entry||typeof entry.keyId!=="string"||!entry.keyId.trim()||entry.keyId.length>80||!(entry.publicKeyPem||entry.publicKey))fail("A previous offline lease key entry is invalid.");
  if(seen.has(entry.keyId))fail("Offline lease verification key IDs must be unique.");
  seen.add(entry.keyId);
  let key;try{key=entry.publicKey?.type==="public"?entry.publicKey:createPublicKey(entry.publicKeyPem||entry.publicKey);}catch{fail("An offline lease verification key is invalid.");}
  if(key.asymmetricKeyType!=="ed25519")fail("All offline lease verification keys must use Ed25519.");
  return Object.freeze({keyId:entry.keyId,publicKeyPem:key.export({type:"spki",format:"pem"}).toString()});
 });
 return Object.freeze({issuer,keys:Object.freeze(keys)});
}
