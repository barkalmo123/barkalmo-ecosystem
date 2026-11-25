import test from "node:test";
import assert from "node:assert/strict";
import {createInvitationTokenSealer} from "../src/identity/invitation-token-sealer.js";

const key=Buffer.alloc(32,19).toString("base64");
const context={accountId:"account-123",invitationId:"invite-123",expiresAt:"2026-11-28T12:00:00.000Z"};
test("seals and opens invitation tokens with AES-256-GCM",()=>{
 const sealer=createInvitationTokenSealer({key});
 const token="t".repeat(43);
 const envelope=sealer.seal({...context,token});
 assert.equal(envelope.algorithm,"A256GCM");
 assert.notEqual(envelope.ciphertext,token);
 assert.equal(sealer.open({envelope,...context}),token);
});
test("rejects invitation envelope tampering and context substitution",()=>{
 const sealer=createInvitationTokenSealer({key});
 const envelope=sealer.seal({...context,token:"x".repeat(43)});
 const alteredTag=(envelope.tag[0]==="A"?"B":"A")+envelope.tag.slice(1);\n assert.throws(()=>sealer.open({envelope:{...envelope,tag:alteredTag},...context}));
 assert.throws(()=>sealer.open({envelope,...context,accountId:"account-999"}));
});
test("requires a strict base64 32-byte encryption key",()=>{
 assert.throws(()=>createInvitationTokenSealer({key:"short"}),/32-byte key/);
});
