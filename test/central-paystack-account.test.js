import test from "node:test";
import assert from "node:assert/strict";
import {createCipheriv,randomBytes} from "node:crypto";
import {createCentralPaystackAccountResolver} from "../src/billing/central-paystack-account.js";

const env={BARKALMO_PAYMENT_CREDENTIALS_ENCRYPTION_KEY:"a".repeat(64)};
function account({secretKey="sk_test_central_fixture",environment="sandbox",accountId="barkalmo-main"}={}){
  const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",Buffer.from(env.BARKALMO_PAYMENT_CREDENTIALS_ENCRYPTION_KEY,"hex"),iv);
  const ciphertext=Buffer.concat([cipher.update(JSON.stringify({secretKey}),"utf8"),cipher.final()]);
  return {account_id:accountId,provider:"paystack",method:"paystack_checkout",display_name:"Barkalmo Main",environment,currency:"KES",customer_prompt_required:true,
    credentials_ciphertext:ciphertext.toString("base64"),credentials_iv:iv.toString("base64"),credentials_auth_tag:cipher.getAuthTag().toString("base64"),credential_key_version:1};
}
function poolFor(row){const calls=[];return {calls,query:async(sql,values)=>{calls.push({sql,values});return {rows:row?[row]:[]}}};}

test("resolves and decrypts only the enabled verified default central account",async()=>{
  const row=account(),pool=poolFor(row),resolve=createCentralPaystackAccountResolver({pool,env});
  const result=await resolve({currency:"kes"});
  assert.equal(result.accountId,"barkalmo-main");assert.equal(result.credentials.secretKey,"sk_test_central_fixture");
  assert.equal(result.displayName,"Barkalmo Main");assert.match(pool.calls[0].sql,/is_default=true/);
  assert.deepEqual(pool.calls[0].values,["KES"]);
});

test("resolves a previously selected account by ID after default changes",async()=>{
  const pool=poolFor(account({accountId:"old-account"})),resolve=createCentralPaystackAccountResolver({pool,env});
  const result=await resolve({currency:"KES",accountId:"old-account"});
  assert.equal(result.accountId,"old-account");assert.match(pool.calls[0].sql,/account_id=\\$1/);assert.doesNotMatch(pool.calls[0].sql,/is_default=true/);
  assert.deepEqual(pool.calls[0].values,["old-account","KES"]);
});

test("fails closed when no eligible default account exists",async()=>{
  const resolve=createCentralPaystackAccountResolver({pool:poolFor(null),env});
  await assert.rejects(resolve(),e=>e.code==="CENTRAL_PAYMENT_ACCOUNT_UNAVAILABLE"&&e.status===503);
});

test("rejects an account whose stored key environment conflicts with its configuration",async()=>{
  const resolve=createCentralPaystackAccountResolver({pool:poolFor(account({secretKey:"sk_live_wrong_environment",environment:"sandbox"})),env});
  await assert.rejects(resolve(),e=>e.code==="CENTRAL_PAYMENT_ENVIRONMENT_MISMATCH"&&e.status===409);
});

test("rejects malformed currency before querying the database",async()=>{
  const pool=poolFor(account()),resolve=createCentralPaystackAccountResolver({pool,env});
  await assert.rejects(resolve({currency:"KES;DROP"}),e=>e.code==="INVALID_PAYMENT_CURRENCY");
  assert.equal(pool.calls.length,0);
});

test("fails closed when the central encryption key is missing",async()=>{
  const resolve=createCentralPaystackAccountResolver({pool:poolFor(account()),env:{}});
  await assert.rejects(resolve(),e=>e.code==="PAYMENT_ENCRYPTION_NOT_CONFIGURED");
});
