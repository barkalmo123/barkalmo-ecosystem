import test from "node:test";
import assert from "node:assert/strict";
import {createLmsSchoolPaymentCredentialVault} from "../src/lms-school/school-payment-credential-vault.js";
const KEY=Buffer.alloc(32,7).toString("base64");
test("LMS school payment vault encrypts credentials and binds ciphertext to school and payment method",()=>{
 const vault=createLmsSchoolPaymentCredentialVault({key:KEY});
 const value="{\"api_secret\":\"private\"}";
 const sealed=vault.seal({schoolId:"school-a",paymentMethodId:"method-a",value});
 assert.notEqual(sealed.ciphertext,value);
 assert.equal(vault.open({schoolId:"school-a",paymentMethodId:"method-a",...sealed}),value);
 assert.throws(()=>vault.open({schoolId:"school-b",paymentMethodId:"method-a",...sealed}));
 assert.throws(()=>vault.open({schoolId:"school-a",paymentMethodId:"method-b",...sealed}));
});
test("LMS school payment vault rejects invalid keys and key versions",()=>{
 assert.throws(()=>createLmsSchoolPaymentCredentialVault({key:"bad"}));
 assert.throws(()=>createLmsSchoolPaymentCredentialVault({key:KEY,keyVersion:0}));
});
