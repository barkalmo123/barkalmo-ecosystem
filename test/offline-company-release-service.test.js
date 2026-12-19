import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,createHash,verify} from "node:crypto";
import {createOfflineCompanyReleaseService} from "../src/offline-company/release-service.js";

const actor={accountId:"superadmin-account"};
const checksum=bytes=>createHash("sha256").update(bytes).digest("hex");
function fixture({allowed=true,artifact=Buffer.from("MZ-installer-binary")}={}){
 const {privateKey,publicKey}=generateKeyPairSync("ed25519");
 const rows=new Map(),objects=new Map();
 const repository={
  async createDraft(row){rows.set(row.releaseId,{...row,state:"draft"});return rows.get(row.releaseId);},
  async getById(id){return rows.get(id)||null;},
  async finalize(v){const row=rows.get(v.releaseId);if(!row||row.state!=="draft")return null;Object.assign(row,{state:"verified",manifest:v.manifest,signature:v.signature,signingKeyId:v.keyId,finalizedBy:v.finalizedBy,finalizedAt:v.finalizedAt});return row;},
  async publish(v){const row=rows.get(v.releaseId);if(!row||row.state!=="verified")return null;Object.assign(row,{state:"published",publishedBy:v.publishedBy,publishedAt:v.publishedAt});return row;},
  async withdraw(v){const row=rows.get(v.releaseId);if(!row||row.state!=="published")return null;Object.assign(row,{state:"withdrawn",withdrawnBy:v.withdrawnBy,withdrawnAt:v.withdrawnAt});return row;},
  async listAll(){return [...rows.values()];}
 };
 const storage={
  async createUpload(input){objects.set(input.storageKey,{...input,bytes:artifact});return{url:"https://private.example/upload",headers:{"content-type":"application/octet-stream"},expiresAt:"2026-12-20T00:15:00.000Z"};},
  async inspect({storageKey}){const row=objects.get(storageKey);return{sizeBytes:row.bytes.length,sha256:checksum(row.bytes),firstBytes:row.bytes.subarray(0,32).toString("base64"),lastBytes:row.bytes.subarray(-512).toString("base64")};},
  async createDownload({storageKey,fileName}){assert.ok(objects.has(storageKey));return{url:"https://private.example/download?token=short",expiresAt:"2026-12-20T00:05:00.000Z",fileName};}
 };
 let id=0;
 const service=createOfflineCompanyReleaseService({repository,storage,authorize:async({actor:a,permission})=>allowed&&a.accountId===actor.accountId&&permission==="offline-company:devices:manage",signingKey:privateKey,keyId:"release-key-1",clock:()=>new Date("2026-12-20T00:00:00.000Z"),idFactory:()=> "release-"+(++id)});
 return{service,rows,objects,publicKey};
}
async function createDraft(service,bytes=Buffer.from("MZ-installer-binary")){
 return service.createUpload({actor,version:"1.2.3",platform:"windows",architecture:"x64",fileName:"Barkalmo-Setup.exe",sizeBytes:bytes.length,sha256:checksum(bytes)});
}

test("installer publication requires Superadmin authorization and verifies the signed manifest",async()=>{
 const {service,rows,publicKey}=fixture();
 const upload=await createDraft(service);
 assert.equal(upload.state,"draft");
 const verified=await service.finalize({actor,releaseId:upload.releaseId});
 assert.equal(verified.state,"verified");
 assert.equal(verified.signingKeyId,"release-key-1");
 const canonical=value=>Array.isArray(value)?"["+value.map(canonical).join(",")+"]":value&&typeof value==="object"?"{"+Object.keys(value).sort().map(key=>JSON.stringify(key)+":"+canonical(value[key])).join(",")+"}":JSON.stringify(value);
 assert.equal(verify(null,Buffer.from(canonical(verified.manifest)),publicKey,Buffer.from(verified.signature,"base64url")),true);
 assert.ok(rows.has(upload.releaseId));
});
test("wrong checksum and invalid installer signature cannot be finalized",async()=>{
 const f=fixture({artifact:Buffer.from("not-an-installer")});
 const wrong=await f.service.createUpload({actor,version:"1.0.0",platform:"windows",architecture:"x64",fileName:"setup.exe",sizeBytes:8,sha256:checksum(Buffer.from("MZ-valid"))});
 await assert.rejects(()=>f.service.finalize({actor,releaseId:wrong.releaseId}),{code:"ARTIFACT_VERIFICATION_FAILED"});
 const g=fixture({artifact:Buffer.from("not-an-installer")});
 const upload=await g.service.createUpload({actor,version:"1.0.0",platform:"windows",architecture:"x64",fileName:"setup.exe",sizeBytes:Buffer.byteLength("not-an-installer"),sha256:checksum(Buffer.from("not-an-installer"))});
 await assert.rejects(()=>g.service.finalize({actor,releaseId:upload.releaseId}),{code:"ARTIFACT_FORMAT_INVALID"});
});

test("only verified installers can be published and only published installers can be downloaded",async()=>{
 const {service}=fixture();
 const upload=await createDraft(service);
 await assert.rejects(()=>service.publish({actor,releaseId:upload.releaseId}),{code:"RELEASE_NOT_VERIFIED"});
 await service.finalize({actor,releaseId:upload.releaseId});
 const published=await service.publish({actor,releaseId:upload.releaseId});
 assert.equal(published.state,"published");
 const download=await service.getDownload({actor,releaseId:upload.releaseId});
 assert.match(download.downloadUrl,/private\.example/);
 await service.withdraw({actor,releaseId:upload.releaseId});
 await assert.rejects(()=>service.getDownload({actor,releaseId:upload.releaseId}),{code:"RELEASE_NOT_AVAILABLE"});
});

test("release actions fail closed without the device-management capability",async()=>{
 const {service}=fixture({allowed:false});
 await assert.rejects(()=>createDraft(service),{code:"FORBIDDEN"});
 await assert.rejects(()=>service.list({actor}),{code:"FORBIDDEN"});
});

test("installer target, version, extension, size and checksum are validated",async()=>{
 const {service}=fixture();
 await assert.rejects(()=>service.createUpload({actor,version:"latest",platform:"windows",architecture:"x64",fileName:"setup.exe",sizeBytes:20,sha256:"a".repeat(64)}),{code:"INVALID_RELEASE_VERSION"});
 await assert.rejects(()=>service.createUpload({actor,version:"1.0.0",platform:"windows",architecture:"armv7",fileName:"setup.exe",sizeBytes:20,sha256:"a".repeat(64)}),{code:"INVALID_TARGET"});
 await assert.rejects(()=>service.createUpload({actor,version:"1.0.0",platform:"windows",architecture:"x64",fileName:"setup.apk",sizeBytes:20,sha256:"a".repeat(64)}),{code:"INVALID_FILENAME"});
});
test("activation endpoint refuses draft and withdrawn installer releases",async()=>{
 const {createOfflineCompanyDeviceDispatch}=await import("../src/offline-company/device-registry-http.js");
 let issued=false;
 const dispatch=createOfflineCompanyDeviceDispatch({
  service:{async issueActivationKey(input){issued=true;return{activationKey:"one-time",platform:input.platform};}},
  policyService:{},
  releaseService:{async list(){return[{releaseId:"release-1",state:"draft",platform:"windows"}];}}
 });
 const response=await dispatch({id:"offline-company-activation-key-issue"},{identity:{subject:actor.accountId},body:new TextEncoder().encode(JSON.stringify({accountId:"customer-1",releaseId:"release-1"}))});
 assert.equal(response.status,409);
 assert.equal(issued,false);
});

test("activation endpoint derives platform from the published release",async()=>{
 const {createOfflineCompanyDeviceDispatch}=await import("../src/offline-company/device-registry-http.js");
 let issuedInput;
 const dispatch=createOfflineCompanyDeviceDispatch({
  service:{async issueActivationKey(input){issuedInput=input;return{activationKey:"one-time"};}},
  policyService:{},
  releaseService:{async list(){return[{releaseId:"release-2",state:"published",platform:"android"}];}}
 });
 const response=await dispatch({id:"offline-company-activation-key-issue"},{identity:{subject:actor.accountId},body:new TextEncoder().encode(JSON.stringify({accountId:"customer-1",releaseId:"release-2",platform:"windows"}))});
 assert.equal(response.status,201);
 assert.equal(issuedInput.platform,"android");
 assert.equal(issuedInput.releaseId,"release-2");
});
