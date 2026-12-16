import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {normalizeKenyanPhone,verifyPaystackSignature} from "../src/cinema-studio/cinema-studio-http.js";
test("normalizes Kenyan M-PESA phone numbers",()=>{assert.equal(normalizeKenyanPhone("0712 345 678"),"+254712345678");assert.equal(normalizeKenyanPhone("254712345678"),"+254712345678");assert.equal(normalizeKenyanPhone("+254112345678"),"+254112345678");});
test("rejects invalid Kenyan mobile numbers",()=>{assert.equal(normalizeKenyanPhone("12345"),null);assert.equal(normalizeKenyanPhone("254201234567"),null);});
test("verifies Paystack webhook signatures using timing-safe digest comparison",()=>{const raw=Buffer.from('{"event":"charge.success"}'),secret="test-secret",signature=createHmac("sha512",secret).update(raw).digest("hex");assert.equal(verifyPaystackSignature(raw,signature,secret),true);assert.equal(verifyPaystackSignature(raw,signature.slice(0,-2)+"00",secret),false);assert.equal(verifyPaystackSignature(raw,"not-a-signature",secret),false);assert.equal(verifyPaystackSignature(raw,signature+"zz",secret),false);});
