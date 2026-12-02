import test from "node:test";import assert from "node:assert/strict";import {createPaymentDestinationTokenSealer} from "../src/hr/payment-destination-token-sealer.js";
const key=Buffer.alloc(32,7).toString("base64");
test("beneficiary vault tokens are encrypted and authenticated at rest",()=>{const s=createPaymentDestinationTokenSealer({key});const sealed=s.seal("vault-secret-reference");assert.notEqual(sealed,"vault-secret-reference");assert.equal(s.open(sealed),"vault-secret-reference");assert.throws(()=>s.open(sealed.slice(0,-2)+"aa"));});
test("invalid encryption keys fail closed",()=>{assert.throws(()=>createPaymentDestinationTokenSealer({key:Buffer.alloc(16).toString("base64")}));});
