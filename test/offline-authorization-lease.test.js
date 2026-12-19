import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync} from "node:crypto";
import {createOfflineCompanyLeaseService,verifyOfflineCompanyLease} from "../src/offline-company/offline-authorization-lease.js";

const pair=generateKeyPairSync("ed25519");
const privateKey=pair.privateKey,publicKey=pair.publicKey;
const now=new Date("2026-12-20T10:00:00.000Z");
const device={deviceId:"device-123",accountId:"account-123",state:"approved",keyFingerprint:"a".repeat(64),releaseId:"desktop-1"};
const policy=()=>({maxLifetimeSeconds:3600,requestedLifetimeSeconds:7200,policyVersion:"policy-v1"});
const service=createOfflineCompanyLeaseService({keyId:"lease-key-1",privateKey,publicKey,policy,clock:()=>now,idFactory:()=>"lease-123"});
const issue=()=>service.issue({device,accountId:"account-123",capabilities:["offline-company:read","offline-company:task:work"],releaseId:"desktop-1"});

test("issues a signed device-bound lease capped by Superadmin policy",()=>{
 const result=issue();
 assert.equal(result.leaseId,"lease-123");
 assert.equal(result.lifetimeSeconds,3600);
 const claims=verifyOfflineCompanyLease({lease:result.lease,keys:{"lease-key-1":publicKey},expectedAccountId:"account-123",expectedDeviceId:"device-123",expectedDeviceFingerprint:"a".repeat(64),expectedReleaseId:"desktop-1",clock:()=>now});
 assert.deepEqual(claims.capabilities,["offline-company:read","offline-company:task:work"]);
 assert.equal(claims.exp-claims.iat,3600);
});

test("refuses leases for unapproved or differently bound devices",()=>{
 assert.throws(()=>service.issue({device:{...device,state:"suspended"},accountId:"account-123",capabilities:["offline-company:read"],releaseId:"desktop-1"}),{code:"DEVICE_NOT_APPROVED"});
 assert.throws(()=>service.issue({device,accountId:"other-account",capabilities:["offline-company:read"],releaseId:"desktop-1"}),{code:"DEVICE_NOT_APPROVED"});
 assert.throws(()=>service.issue({device,accountId:"account-123",capabilities:["admin:*"],releaseId:"desktop-1"}),{code:"INVALID_LEASE_CAPABILITIES"});
});

test("rejects altered signatures, unknown keys, expired leases and device substitution",()=>{
 const result=issue();
 const parts=result.lease.split(".");const signature=parts[2];const altered=parts[0]+"."+parts[1]+"."+(signature[0]==="A"?"B":"A")+signature.slice(1);\n assert.throws(()=>verifyOfflineCompanyLease({lease:altered,keys:{"lease-key-1":publicKey},clock:()=>now}),{code:"LEASE_SIGNATURE_INVALID"});
 assert.throws(()=>verifyOfflineCompanyLease({lease:result.lease,keys:{},clock:()=>now}),{code:"LEASE_KEY_UNKNOWN"});
 assert.throws(()=>verifyOfflineCompanyLease({lease:result.lease,keys:{"lease-key-1":publicKey},expectedDeviceId:"another-device",clock:()=>now}),{code:"LEASE_DEVICE_BINDING_MISMATCH"});
 assert.throws(()=>verifyOfflineCompanyLease({lease:result.lease,keys:{"lease-key-1":publicKey},clock:()=>new Date("2026-12-20T11:00:00.000Z")}),{code:"LEASE_EXPIRED_OR_NOT_YET_VALID"});
});
