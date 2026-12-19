import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync} from "node:crypto";
import {createOfflineCompanyLeaseKeySet} from "../src/offline-company/lease-key-set.js";

const pair=()=>generateKeyPairSync("ed25519");

test("lease verification key set publishes active and retained public keys only",()=>{
 const active=pair(),previous=pair();
 const result=createOfflineCompanyLeaseKeySet({
  activeKeyId:"lease-2026-12",
  activePublicKey:active.publicKey,
  previousKeys:[{keyId:"lease-2026-11",publicKeyPem:previous.publicKey.export({type:"spki",format:"pem"}).toString()}]
 });
 assert.equal(result.issuer,"https://api.barkalmo.co.ke");
 assert.deepEqual(result.keys.map(key=>key.keyId),["lease-2026-12","lease-2026-11"]);
 assert.ok(result.keys.every(key=>key.publicKeyPem.includes("BEGIN PUBLIC KEY")));
 assert.ok(result.keys.every(key=>!key.publicKeyPem.includes("PRIVATE KEY")));
});

test("lease verification key set rejects duplicate IDs, malformed entries and excessive history",()=>{
 const active=pair(),previous=pair();
 const pub=previous.publicKey.export({type:"spki",format:"pem"}).toString();
 assert.throws(()=>createOfflineCompanyLeaseKeySet({activeKeyId:"same",activePublicKey:active.publicKey,previousKeys:[{keyId:"same",publicKeyPem:pub}]}),/unique/);
 assert.throws(()=>createOfflineCompanyLeaseKeySet({activeKeyId:"active",activePublicKey:active.publicKey,previousKeys:[{}]}),/invalid/);
 assert.throws(()=>createOfflineCompanyLeaseKeySet({activeKeyId:"active",activePublicKey:active.publicKey,previousKeys:Array.from({length:11},(_,i)=>({keyId:"old-"+i,publicKeyPem:pub}))}),/ten/);
 assert.throws(()=>createOfflineCompanyLeaseKeySet({issuer:"http://api.example",activeKeyId:"active",activePublicKey:active.publicKey}),/HTTPS/);
});

test("lease verification key set rejects non-Ed25519 public keys",()=>{
 const {publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
 assert.throws(()=>createOfflineCompanyLeaseKeySet({activeKeyId:"rsa-key",activePublicKey:publicKey}),/Ed25519/);
});
