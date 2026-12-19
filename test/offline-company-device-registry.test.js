import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,createHash,sign} from "node:crypto";
import {createOfflineCompanyDeviceService} from "../src/offline-company/device-registry-service.js";

function fixture({allowed=true,leaseService=null}={}){
 const devices=new Map(),challenges=new Map(),activationKeys=new Map();
 const repository={
  async issueActivationKey(row){activationKeys.set(row.keyHash,{...row,state:"issued"});return {activationKeyId:row.activationKeyId,issuedAt:row.issuedAt,expiresAt:row.expiresAt};},
  async consumeActivationAndCreatePending({activationKeyHash,device}){const key=activationKeys.get(activationKeyHash);if(!key||key.state!=="issued"||key.accountId!==device.accountId||(key.platform&&key.platform!==device.platform)||new Date(key.expiresAt)<=new Date(device.requestedAt))return null;key.state="consumed";key.consumedBy=device.deviceId;device.releaseId=key.releaseId;devices.set(device.deviceId,{...device,state:"pending_approval"});return {deviceId:device.deviceId,requestedAt:device.requestedAt,releaseId:key.releaseId};},
  async createPending(row){devices.set(row.deviceId,{...row,state:"pending_approval"});return {deviceId:row.deviceId,requestedAt:row.requestedAt};},
  async listForAccount({accountId}){return [...devices.values()].filter(x=>x.accountId===accountId);},
  async listPending(){return [...devices.values()].filter(x=>x.state==="pending_approval");},
  async getById({deviceId}){return devices.get(deviceId)||null;},
  async createChallenge(row){challenges.set(row.challengeId,{...row,consumedAt:null});},
  async consumeChallenge({challengeId,deviceId,accountId,consumedAt}){const row=challenges.get(challengeId),device=devices.get(deviceId);if(!row||row.deviceId!==deviceId||device?.accountId!==accountId||row.consumedAt||new Date(row.expiresAt)<=new Date(consumedAt)||device?.state!=="approved")return null;row.consumedAt=consumedAt;return {challengeHash:row.challengeHash,expiresAt:row.expiresAt,publicKey:device.publicKey};},
  async markDeviceVerified({deviceId,accountId,verifiedAt}){const row=devices.get(deviceId);if(!row||row.accountId!==accountId||row.state!=="approved")return false;row.lastSeenAt=verifiedAt;return true;},
  async decide({deviceId,decision,credentialHash,decidedAt}){const row=devices.get(deviceId);if(!row)return null;row.state=({approve:"approved",reject:"rejected",suspend:"suspended",revoke:"revoked"})[decision];row.credentialHash=credentialHash;row.updatedAt=decidedAt;return {deviceId,state:row.state,updatedAt:decidedAt};},
  async rotateCredential({deviceId,credentialHash,rotatedAt}){const row=devices.get(deviceId);if(!row||row.state!=="approved")return null;row.credentialHash=credentialHash;row.updatedAt=rotatedAt;return {updatedAt:rotatedAt};}
 };
 let n=0;
 const service=createOfflineCompanyDeviceService({repository,authorize:async()=>allowed,clock:()=>new Date("2026-12-19T12:00:00.000Z"),idFactory:()=>"device-"+(++n),randomToken:()=>"one-time-device-credential",leaseService});
 return {service,devices,challenges};
}
const actor={accountId:"account-123"};
async function enroll(service,options){const activation=await service.issueActivationKey({actor:options.actor,targetAccountId:options.actor.accountId,releaseId:options.releaseId,platform:options.platform});return service.enroll({...options,activationKey:activation.activationKey});}
const {publicKey,privateKey}=generateKeyPairSync("ed25519");
const pem=publicKey.export({type:"spki",format:"pem"}).toString();

test("enrollment creates a pending device bound to verified account and never activates it",async()=>{
 const {service,devices}=fixture();
 const result=await enroll(service,{actor,publicKey:pem,platform:"windows",architecture:"x64",deviceLabel:"Office PC",releaseId:"release-1"});
 assert.equal(result.state,"pending_approval");\n assert.equal(result.releaseId,"release-1");
 assert.equal(result.activationConsumed,true);
 assert.equal(result.superadminApprovalRequired,true);
 assert.equal(devices.get(result.deviceId).accountId,actor.accountId);
});


test("activation keys are one-time, account-bound and release-bound",async()=>{
 const {service,devices}=fixture();
 const issued=await service.issueActivationKey({actor,targetAccountId:actor.accountId,releaseId:"release-1",platform:"windows"});
 const first=await service.enroll({actor,activationKey:issued.activationKey,publicKey:pem,platform:"windows",architecture:"x64",releaseId:"release-1"});
 assert.equal(first.state,"pending_approval");
 await assert.rejects(()=>service.enroll({actor,activationKey:issued.activationKey,publicKey:pem,platform:"windows",architecture:"x64",releaseId:"release-1"}),{code:"ACTIVATION_KEY_INVALID"});
 assert.equal(devices.size,1);
});
test("activation key cannot be used by another account",async()=>{
 const {service}=fixture();
 const issued=await service.issueActivationKey({actor,targetAccountId:actor.accountId,releaseId:"release-1",platform:"windows"});
 await assert.rejects(()=>service.enroll({actor:{accountId:"other-account"},activationKey:issued.activationKey,publicKey:pem,platform:"windows",architecture:"x64",releaseId:"release-1"}),{code:"ACTIVATION_KEY_INVALID"});
});
test("activation key cannot be used for another release or platform",async()=>{
 const {service}=fixture();
 const issued=await service.issueActivationKey({actor,targetAccountId:actor.accountId,releaseId:"release-1",platform:"windows"});
 await assert.rejects(()=>service.enroll({actor,activationKey:issued.activationKey,publicKey:pem,platform:"linux",architecture:"x64",releaseId:"release-1"}),{code:"ACTIVATION_KEY_INVALID"});
});

test("invalid device keys are rejected",async()=>{
 const {service}=fixture();
 await assert.rejects(()=>enroll(service,{actor,publicKey:"not-a-key",platform:"windows",architecture:"x64",releaseId:"r1"}),{code:"INVALID_DEVICE_KEY"});
});

test("enrollment requires an explicit capability",async()=>{
 const {service}=fixture({allowed:false});
 await assert.rejects(()=>enroll(service,{actor,publicKey:pem,platform:"windows",architecture:"x64",releaseId:"r1"}),{code:"FORBIDDEN"});
});

test("only authorized device managers can approve; credential is returned once",async()=>{
 const {service}=fixture();
 const pending=await enroll(service,{actor,publicKey:pem,platform:"linux",architecture:"x64",releaseId:"r1"});
 const result=await service.decide({actor,deviceId:pending.deviceId,decision:"approve",reason:"Verified company device"});
 assert.equal(result.state,"approved");
 assert.equal(result.deviceCredential,"one-time-device-credential");
 assert.equal(result.deviceId,pending.deviceId);
});

test("revoked devices cannot rotate credentials",async()=>{
 const {service}=fixture();
 const pending=await enroll(service,{actor,publicKey:pem,platform:"android",architecture:"arm64",releaseId:"r1"});
 await service.decide({actor,deviceId:pending.deviceId,decision:"revoke"});
 await assert.rejects(()=>service.rotateCredential({actor,deviceId:pending.deviceId}),{code:"DEVICE_NOT_APPROVED"});
});

test("approved device must sign a one-time challenge before proof is accepted",async()=>{
 const {service}=fixture();
 const pending=await enroll(service,{actor,publicKey:pem,platform:"linux",architecture:"x64",releaseId:"r1"});
 const approved=await service.decide({actor,deviceId:pending.deviceId,decision:"approve"});
 const challenge=await service.createChallenge({actor,deviceId:pending.deviceId,deviceCredential:approved.deviceCredential});
 const signature=sign(null,Buffer.from(challenge.signedPayload,"utf8"),privateKey).toString("base64url");
 const verified=await service.verifyChallenge({actor,challengeId:challenge.challengeId,deviceId:pending.deviceId,challenge:challenge.challenge,signature});
 assert.equal(verified.verified,true);
 await assert.rejects(()=>service.verifyChallenge({actor,challengeId:challenge.challengeId,deviceId:pending.deviceId,challenge:challenge.challenge,signature}),{code:"CHALLENGE_EXPIRED_OR_USED"});
});

test("wrong device credential cannot obtain a challenge",async()=>{
 const {service}=fixture();
 const pending=await enroll(service,{actor,publicKey:pem,platform:"android",architecture:"arm64",releaseId:"r1"});
 await service.decide({actor,deviceId:pending.deviceId,decision:"approve"});
 await assert.rejects(()=>service.createChallenge({actor,deviceId:pending.deviceId,deviceCredential:"wrong"}),{code:"INVALID_DEVICE_CREDENTIAL"});
});


test("challenge proof rejects a signature from a different private key",async()=>{
 const {service}=fixture();
 const pending=await enroll(service,{actor,publicKey:pem,platform:"linux",architecture:"x64",releaseId:"r1"});
 const approved=await service.decide({actor,deviceId:pending.deviceId,decision:"approve"});
 const challenge=await service.createChallenge({actor,deviceId:pending.deviceId,deviceCredential:approved.deviceCredential});
 const other=generateKeyPairSync("ed25519");
 const signature=sign(null,Buffer.from(challenge.signedPayload,"utf8"),other.privateKey).toString("base64url");
 await assert.rejects(()=>service.verifyChallenge({actor,challengeId:challenge.challengeId,deviceId:pending.deviceId,challenge:challenge.challenge,signature}),{code:"INVALID_DEVICE_PROOF"});
});

test("challenge proof rejects a modified challenge value",async()=>{
 const {service}=fixture();
 const pending=await enroll(service,{actor,publicKey:pem,platform:"linux",architecture:"x64",releaseId:"r1"});
 const approved=await service.decide({actor,deviceId:pending.deviceId,decision:"approve"});
 const challenge=await service.createChallenge({actor,deviceId:pending.deviceId,deviceCredential:approved.deviceCredential});
 const changed=challenge.challenge.slice(0,-1)+(challenge.challenge.endsWith("A")?"B":"A");
 const signature=sign(null,Buffer.from(challenge.signedPayload,"utf8"),privateKey).toString("base64url");
 await assert.rejects(()=>service.verifyChallenge({actor,challengeId:challenge.challengeId,deviceId:pending.deviceId,challenge:changed,signature}),{code:"INVALID_DEVICE_PROOF"});
});

test("challenge cannot be used by a different Barkalmo account",async()=>{
 const {service}=fixture();
 const pending=await enroll(service,{actor,publicKey:pem,platform:"linux",architecture:"x64",releaseId:"r1"});
 const approved=await service.decide({actor,deviceId:pending.deviceId,decision:"approve"});
 const challenge=await service.createChallenge({actor,deviceId:pending.deviceId,deviceCredential:approved.deviceCredential});
 const signature=sign(null,Buffer.from(challenge.signedPayload,"utf8"),privateKey).toString("base64url");
 await assert.rejects(()=>service.verifyChallenge({actor:{accountId:"another-account"},challengeId:challenge.challengeId,deviceId:pending.deviceId,challenge:challenge.challenge,signature}),{code:"CHALLENGE_EXPIRED_OR_USED"});
});

test("suspended device cannot obtain a fresh challenge",async()=>{
 const {service}=fixture();
 const pending=await enroll(service,{actor,publicKey:pem,platform:"linux",architecture:"x64",releaseId:"r1"});
 const approved=await service.decide({actor,deviceId:pending.deviceId,decision:"approve"});
 await service.decide({actor,deviceId:pending.deviceId,decision:"suspend",reason:"Security review"});
 await assert.rejects(()=>service.createChallenge({actor,deviceId:pending.deviceId,deviceCredential:approved.deviceCredential}),{code:"DEVICE_NOT_APPROVED"});
});

test("lease issuance requires fresh device proof and an enabled lease signer",async()=>{
 const issuedLeases=[];
 const leaseService={issue(input){issuedLeases.push(input);return {lease:"signed-device-lease",leaseId:"lease-1"};}};
 const {service}=fixture({leaseService});
 const pending=await enroll(service,{actor,publicKey:pem,platform:"linux",architecture:"x64",releaseId:"r1"});
 const approved=await service.decide({actor,deviceId:pending.deviceId,decision:"approve"});
 const challenge=await service.createChallenge({actor,deviceId:pending.deviceId,deviceCredential:approved.deviceCredential});
 const signature=sign(null,Buffer.from(challenge.signedPayload,"utf8"),privateKey).toString("base64url");
 const result=await service.issueLease({actor,challengeId:challenge.challengeId,deviceId:pending.deviceId,challenge:challenge.challenge,signature});
 assert.equal(result.lease,"signed-device-lease");
 assert.equal(issuedLeases.length,1);
 assert.equal(issuedLeases[0].device.deviceId,pending.deviceId);
 assert.equal(issuedLeases[0].accountId,actor.accountId);
 assert.deepEqual(issuedLeases[0].capabilities,["offline-company:access"]);
});
test("lease issuance fails closed when the signing service is not configured",async()=>{
 const {service}=fixture();
 await assert.rejects(()=>service.issueLease({actor}),{code:"LEASE_SERVICE_UNAVAILABLE",status:503});
});

test("device release identity comes from the consumed activation key, not the client request",async()=>{
 const {service,devices}=fixture();
 const issued=await service.issueActivationKey({actor,targetAccountId:actor.accountId,releaseId:"published-release-7",platform:"windows"});
 const result=await service.enroll({actor,activationKey:issued.activationKey,publicKey:pem,platform:"windows",architecture:"x64",releaseId:"client-forged-release"});
 assert.equal(result.releaseId,"published-release-7");
 assert.equal(devices.get(result.deviceId).releaseId,"published-release-7");
});
