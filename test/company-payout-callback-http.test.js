import test from "node:test";
import assert from "node:assert/strict";
import {createCompanyPayoutCallbackDispatch} from "../src/finance/company-payout-callback-http.js";
function fixture(){
 const calls=[];
 const registry={getVerifier:async rail=>({providerId:rail==="mpesa"?"mpesa_b2c":"bank_transfer",verifyCallback:async()=>({provider:rail==="mpesa"?"mpesa_b2c":"bank_transfer",eventId:"evt-1",reference:"payout-1",amountMinor:5000,currency:"KES",paidAt:"2026-12-02T10:00:00.000Z",evidenceReference:"provider-status-lookup-1"})})};
 const repository={recordVerifiedPayment:async x=>(calls.push(x),{status:"verified_paid"})};
 return {dispatch:createCompanyPayoutCallbackDispatch({registry,repository,clock:()=>new Date("2026-12-02T10:01:00.000Z")}),calls};
}
test("verified M-Pesa B2C callback is recorded only after adapter verification",async()=>{const x=fixture();const r=await x.dispatch({id:"company-payout-provider-callback"},{method:"POST",pathname:"/v1/finance/disbursements/provider-callback/mpesa",body:new Uint8Array([1]),headers:{}});assert.equal(r.status,200);assert.equal(x.calls[0].provider,"mpesa_b2c");assert.equal(x.calls[0].evidenceReference,"provider-status-lookup-1");});
test("bank callback uses its own provider verifier",async()=>{const x=fixture();const r=await x.dispatch({id:"company-payout-provider-callback"},{method:"POST",pathname:"/v1/finance/disbursements/provider-callback/bank",body:new Uint8Array([1]),headers:{}});assert.equal(r.status,200);assert.equal(x.calls[0].provider,"bank_transfer");});
test("callback path cannot select an unsupported provider",async()=>{const x=fixture();const r=await x.dispatch({id:"company-payout-provider-callback"},{method:"POST",pathname:"/v1/finance/disbursements/provider-callback/other",body:new Uint8Array([1]),headers:{}});assert.equal(r.status,404);assert.equal(x.calls.length,0);});
test("missing verifier does not mutate the disbursement ledger",async()=>{const calls=[];const dispatch=createCompanyPayoutCallbackDispatch({registry:{getVerifier:async()=>null},repository:{recordVerifiedPayment:async x=>calls.push(x)}});const r=await dispatch({id:"company-payout-provider-callback"},{method:"POST",pathname:"/v1/finance/disbursements/provider-callback/mpesa",body:new Uint8Array([1]),headers:{}});assert.equal(r.status,503);assert.equal(calls.length,0);});
