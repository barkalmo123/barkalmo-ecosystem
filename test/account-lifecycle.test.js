import test from "node:test";
import assert from "node:assert/strict";
import { createAccountLifecycleService } from "../src/auth/account-lifecycle.js";

function setup() {
  const calls=[];
  const accounts=new Map([["account-0001",{accountId:"account-0001",status:"active",displayName:"Moses",createdAt:"2026-01-01T00:00:00.000Z"}]]);
  const service=createAccountLifecycleService({
    accountRepository:{
      createOrGetByExternalIdentity:async input=>{calls.push(["register",input]);return {accountId:"account-0002",created:true};},
      getAccount:async id=>accounts.get(id)??null,
      updateProfile:async input=>{calls.push(["profile",input]);const a=accounts.get(input.accountId);if(!a)return null;a.displayName=input.displayName;return a;},
      linkExternalIdentity:async input=>{calls.push(["link",input]);return {linked:true};},
      countActiveIdentities:async()=>1
    },
    sessionRepository:{
      revoke:async input=>{calls.push(["revoke",input]);return input.accountId==="account-0001"&&input.sessionId==="session-1";},
      revokeAllForAccount:async input=>{calls.push(["revoke-all",input]);return 3;}
    },
    audit:async event=>calls.push(["audit",event]),
    clock:()=>new Date("2026-11-25T00:00:00.000Z")
  });
  return {service,calls};
}
const proof={verified:true,issuer:"https://id.example.test/",providerSubject:"immutable-sub-1",email:"verified@example.test",emailVerified:true};

test("registers only from a verified external identity and stores no password",async()=>{
  const {service,calls}=setup();
  await assert.rejects(()=>service.register({verifiedIdentity:{...proof,verified:false}}),{code:"VERIFIED_IDENTITY_REQUIRED"});
  const result=await service.register({verifiedIdentity:proof,profile:{displayName:"  Moses  "}});
  assert.deepEqual(result,{accountId:"account-0002",created:true});
  const input=calls.find(x=>x[0]==="register")[1];
  assert.equal(input.displayName,"Moses");
  assert.equal(input.verifiedEmail,"verified@example.test");
  assert.equal("password" in input,false);
});

test("profile reads expose only safe account fields",async()=>{
  const {service}=setup();
  assert.deepEqual(await service.getProfile({accountId:"account-0001"}),{
    accountId:"account-0001",displayName:"Moses",status:"active",createdAt:"2026-01-01T00:00:00.000Z"
  });
  await assert.rejects(()=>service.getProfile({accountId:"missing"}),{code:"ACCOUNT_UNAVAILABLE"});
});

test("profile update validates and audits",async()=>{
  const {service,calls}=setup();
  assert.deepEqual(await service.updateProfile({accountId:"account-0001",displayName:"  New Name "}),{
    accountId:"account-0001",displayName:"New Name"
  });
  assert.ok(calls.some(x=>x[0]==="audit"&&x[1].eventType==="account.profile_updated"));
  await assert.rejects(()=>service.updateProfile({accountId:"account-0001",displayName:"  "}),{code:"INVALID_PROFILE"});
});

test("identity linking requires recent authentication and a verified provider proof",async()=>{
  const {service,calls}=setup();
  await assert.rejects(()=>service.linkIdentity({accountId:"account-0001",recentAuthentication:false,verifiedIdentity:proof}),{code:"RECENT_AUTHENTICATION_REQUIRED"});
  await assert.rejects(()=>service.linkIdentity({accountId:"account-0001",recentAuthentication:true,verifiedIdentity:{...proof,verified:false}}),{code:"VERIFIED_IDENTITY_REQUIRED"});
  assert.deepEqual(await service.linkIdentity({accountId:"account-0001",recentAuthentication:true,verifiedIdentity:proof}),{linked:true});
  assert.ok(calls.some(x=>x[0]==="link"&&x[1].accountId==="account-0001"));
});

test("session revocation is account scoped",async()=>{
  const {service}=setup();
  assert.deepEqual(await service.revokeSession({accountId:"account-0001",sessionId:"session-1"}),{revoked:true});
  await assert.rejects(()=>service.revokeSession({accountId:"account-0002",sessionId:"session-1"}),{code:"SESSION_NOT_FOUND"});
});

test("revoking all sessions requires recent authentication",async()=>{
  const {service}=setup();
  await assert.rejects(()=>service.revokeAllSessions({accountId:"account-0001",recentAuthentication:false}),{code:"RECENT_AUTHENTICATION_REQUIRED"});
  assert.deepEqual(await service.revokeAllSessions({accountId:"account-0001",recentAuthentication:true}),{revokedCount:3});
});
