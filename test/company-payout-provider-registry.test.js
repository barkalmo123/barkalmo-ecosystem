import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {createCompanyPayoutProviderRegistry} from "../src/finance/company-payout-provider-registry.js";

async function fixture({rail="mpesa",live=false,health=true}={}){
 const dir=await mkdtemp(join(tmpdir(),"barkalmo-payout-"));
 const providerId=rail==="mpesa"?"mpesa_b2c":"bank_transfer";
 const file=join(dir,"adapter.mjs");
 await writeFile(file,`export async function createCompanyPayoutAdapter(){return {
  providerId:${JSON.stringify(providerId)},
  healthCheck:async()=>({configured:${health},transfersEnabled:true}),
  initiate:async input=>({status:"accepted",reference:"REF-"+input.idempotencyKey}),
  verifyCallback:async()=>({verified:true,status:"paid",eventId:"evt-1",reference:"REF-1",amountMinor:10000,currency:"KES",paidAt:"2026-12-02T10:00:00.000Z",evidenceReference:"ledger-lookup-1"})
 }}`);
 const env={BARKALMO_COMPANY_MPESA_B2C_ADAPTER_MODULE:rail==="mpesa"?file:"",BARKALMO_COMPANY_BANK_TRANSFER_ADAPTER_MODULE:rail==="bank"?file:"",BARKALMO_COMPANY_PAYOUTS_LIVE_ENABLED:live?"true":"false"};
 return {dir,env};
}
test("provider adapters are not enabled by configuration presence alone",async()=>{const f=await fixture({live:false});try{const registry=await createCompanyPayoutProviderRegistry({env:f.env});assert.equal(await registry.get("mpesa"),null);const r=await registry.readiness();assert.equal(r.mpesa.status,"adapter_loaded");assert.equal(r.mpesa.liveTransfersEnabled,false);}finally{await rm(f.dir,{recursive:true,force:true});}});
test("M-Pesa B2C adapter requires explicit live flag and healthy provider",async()=>{const f=await fixture({live:true});try{const registry=await createCompanyPayoutProviderRegistry({env:f.env});const adapter=await registry.get("mpesa");assert.equal(adapter.providerId,"mpesa_b2c");const result=await adapter.initiate({idempotencyKey:"disb-1",beneficiaryToken:"vault-ref",amountMinor:10000,currency:"KES"});assert.equal(result.reference,"REF-disb-1");}finally{await rm(f.dir,{recursive:true,force:true});}});
test("bank adapter is selected independently from M-Pesa",async()=>{const f=await fixture({rail:"bank",live:true});try{const registry=await createCompanyPayoutProviderRegistry({env:f.env});assert.equal(await registry.get("mpesa"),null);assert.equal((await registry.get("bank")).providerId,"bank_transfer");}finally{await rm(f.dir,{recursive:true,force:true});}});
test("provider cannot mark a transfer verified without independent settlement evidence",async()=>{const f=await fixture({live:true});try{const registry=await createCompanyPayoutProviderRegistry({env:f.env});const adapter=await registry.get("mpesa");const result=await adapter.verifyCallback({rawBody:new Uint8Array([1]),headers:{}});assert.equal(result.evidenceReference,"ledger-lookup-1");}finally{await rm(f.dir,{recursive:true,force:true});}});
test("invalid provider callback evidence fails closed",async()=>{const f=await fixture({live:true});try{const file=join(f.dir,"bad.mjs");await writeFile(file,`export async function createCompanyPayoutAdapter(){return {providerId:"mpesa_b2c",healthCheck:async()=>({configured:true,transfersEnabled:true}),initiate:async()=>({status:"accepted",reference:"r"}),verifyCallback:async()=>({verified:true,status:"paid",eventId:"e",reference:"r",amountMinor:100,currency:"KES",paidAt:"2026-12-02T10:00:00Z"})}}`);f.env.BARKALMO_COMPANY_MPESA_B2C_ADAPTER_MODULE=file;const registry=await createCompanyPayoutProviderRegistry({env:f.env});const adapter=await registry.get("mpesa");await assert.rejects(()=>adapter.verifyCallback({rawBody:new Uint8Array([1]),headers:{}}),{code:"PROVIDER_SETTLEMENT_NOT_VERIFIED"});}finally{await rm(f.dir,{recursive:true,force:true});}});
test("relative module paths do not load",async()=>{const registry=await createCompanyPayoutProviderRegistry({env:{BARKALMO_COMPANY_MPESA_B2C_ADAPTER_MODULE:"./unsafe.mjs"}});assert.equal(await registry.get("mpesa"),null);assert.match((await registry.readiness()).mpesa.detail,/absolute/);});

test("callback verification remains available when payout initiation is not configured",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"barkalmo-payout-"));
 try{
  const file=join(dir,"adapter.mjs");
  await writeFile(file,`export async function createCompanyPayoutAdapter(){return {
   providerId:"mpesa_b2c",
   healthCheck:async()=>({configured:false,transfersEnabled:false}),
   verificationHealthCheck:async()=>({configured:true,transfersEnabled:false}),
   initiate:async()=>{throw new Error("disabled")},
   verifyCallback:async()=>({verified:true,status:"paid",eventId:"evt-2",reference:"REF-2",amountMinor:20000,currency:"KES",paidAt:"2026-12-02T10:00:00.000Z",evidenceReference:"provider-query-2"})
  }}`);
  const registry=await createCompanyPayoutProviderRegistry({env:{BARKALMO_COMPANY_MPESA_B2C_ADAPTER_MODULE:file}});
  assert.equal(await registry.get("mpesa"),null);
  const verifier=await registry.getVerifier("mpesa");
  assert.ok(verifier);
  const result=await verifier.verifyCallback({rawBody:new Uint8Array([1]),headers:{}});
  assert.equal(result.provider,"mpesa_b2c");
 }finally{await rm(dir,{recursive:true,force:true});}
});
