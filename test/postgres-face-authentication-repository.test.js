import test from "node:test";
import assert from "node:assert/strict";
import {createFaceSecretSealer} from "../src/auth/face-secret-sealer.js";
import {createPostgresFaceAuthenticationRepository} from "../src/auth/postgres-face-authentication-repository.js";
const key=Buffer.alloc(32,7).toString("base64");
test("AES-GCM sealer encrypts and authenticates secrets with context binding",()=>{
 const s=createFaceSecretSealer({key}),envelope=s.seal("private-template-ref",{context:"template"});
 assert.notEqual(envelope,"private-template-ref");assert.equal(s.open(envelope,{context:"template"}),"private-template-ref");
 assert.throws(()=>s.open(envelope,{context:"nonce"}),/context mismatch/);
 const parts=envelope.split(".");parts[4]=Buffer.from("tampered").toString("base64url");assert.throws(()=>s.open(parts.join("."),{context:"template"}));
});
test("sealer rejects missing or incorrectly sized keys",()=>{
 assert.throws(()=>createFaceSecretSealer(),/32-byte key/);
 assert.throws(()=>createFaceSecretSealer({key:Buffer.alloc(16).toString("base64")}),/32-byte key/);
});
test("Postgres repository encrypts nonce/template and consumes challenges atomically",async()=>{
 const calls=[];let row=null,credentialCount=0;
 const pool={async query(sql,p){
  calls.push({sql,params:p});
  if(sql.includes("insert into identity_private.face_auth_challenges")){row={id:p[0],purpose:p[1],accountId:p[2],nonceEnvelope:p[3],createdAt:p[5],expiresAt:p[4]};return {rows:[],rowCount:1};}
  if(sql.includes("update identity_private.face_auth_challenges")){
   if(!row||row.id!==p[0]||row.purpose!==p[1]||row.accountId!==p[2]||row.consumedAt||Date.parse(row.expiresAt)<=Date.parse(p[3]))return {rows:[],rowCount:0};
   row.consumedAt=p[3];return {rows:[{id:row.id,purpose:row.purpose,account_id:row.accountId,nonce_envelope:row.nonceEnvelope,created_at:row.createdAt,expires_at:row.expiresAt}],rowCount:1};
  }
  if(sql.includes("insert into identity_private.face_auth_credentials")){credentialCount++;return {rows:[],rowCount:1};}
  if(sql.includes("select exists(select 1 from identity_private.face_auth_credentials"))return {rows:[{active:credentialCount>0}],rowCount:1};
  if(sql.includes("update identity_private.face_auth_credentials"))return {rows:[],rowCount:credentialCount};
  if(sql.includes("delete from identity_private.face_auth_credentials"))return {rows:[],rowCount:credentialCount};
  return {rows:[],rowCount:1};
 }};
 const repository=createPostgresFaceAuthenticationRepository({pool,sealer:createFaceSecretSealer({key}),clock:()=>"2026-12-22T00:00:00.000Z"});
 const c={id:"00000000-0000-4000-8000-000000000001",purpose:"face-enrollment",accountId:"acct-123",nonce:"nonce-secret",createdAt:"2026-12-22T00:00:00.000Z",expiresAt:"2026-12-22T00:01:00.000Z"};
 await repository.createChallenge(c);assert.notEqual(calls[0].params[3],"nonce-secret");
 const consumed=await repository.consumeChallenge({challengeId:c.id,purpose:c.purpose,accountId:c.accountId,now:"2026-12-22T00:00:01.000Z"});
 assert.equal(consumed.nonce,"nonce-secret");assert.equal(await repository.consumeChallenge({challengeId:c.id,purpose:c.purpose,accountId:c.accountId,now:"2026-12-22T00:00:02.000Z"}),null);
 await repository.storeCredential({accountId:"acct-123",templateRef:"opaque-template-ref",consentVersion:"face-sign-in-v1",enrolledAt:"2026-12-22T00:00:02.000Z"});
 const insert=calls.find(x=>x.sql.includes("insert into identity_private.face_auth_credentials"));assert.notEqual(insert.params[1],"opaque-template-ref");
 assert.equal(await repository.hasActiveCredential({accountId:"acct-123"}),true);
 await repository.revokeCredential({accountId:"acct-123"});await repository.deleteRevokedCredentialMaterial({accountId:"acct-123"});
 assert.ok(calls.some(x=>x.sql.includes("account.face.enrolled")));assert.ok(calls.some(x=>x.sql.includes("account.face.revoked")));assert.ok(calls.some(x=>x.sql.includes("account.face.deleted")));
});
test("repository rejects account-bound sign-in challenge and invalid credential",async()=>{
 const repository=createPostgresFaceAuthenticationRepository({pool:{async query(){return {rows:[],rowCount:0};}},sealer:createFaceSecretSealer({key})});
 await assert.rejects(repository.createChallenge({id:"00000000-0000-4000-8000-000000000001",purpose:"face-sign-in",accountId:"acct-123",nonce:"n",expiresAt:"2026-12-22T00:01:00.000Z"}),{code:"INVALID_CHALLENGE"});
 await assert.rejects(repository.storeCredential({accountId:"",templateRef:"ref",consentVersion:"v1"}),{code:"INVALID_FACE_CREDENTIAL"});
});
