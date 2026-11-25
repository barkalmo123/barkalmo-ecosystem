import test from "node:test";
import assert from "node:assert/strict";
import { createSharedIdentityGatewayAdapters } from "../src/auth/shared-identity-gateway.js";

const now=1_800_000_000;
function setup({claims,linked={accountId:"account-0001"},status="active",capability=true}={}) {
  const calls=[];
  const adapters=createSharedIdentityGatewayAdapters({
    verifyAccessToken:async(token,options)=>{calls.push({token,options});return claims??{iss:"https://identity.example.test/",sub:"provider-user-1",aud:["barkalmo-api"],exp:now+300,jti:"token-1",email:"attacker@example.test",roles:["ecosystem_admin"]};},
    accountRepository:{
      resolveExternalIdentity:async args=>{calls.push({link:args});return linked;},
      getAccountStatus:async id=>{calls.push({status:id});return status;}
    },
    authorizationRepository:{
      hasCapability:async args=>{calls.push({capability:args});return capability;}
    },
    allowedIssuers:["https://identity.example.test/"],
    clock:()=>now
  });
  return {adapters,calls};
}

test("maps verified external identity to stable Barkalmo account ID",async()=>{
  const {adapters,calls}=setup();
  const identity=await adapters.authenticate("signed-token",{audience:"barkalmo-api"});
  assert.equal(identity.subject,"account-0001");
  assert.equal(identity.issuer,"https://identity.example.test/");
  assert.equal(identity.tokenExpiresAt,now+300);
  assert.equal(calls[0].options.audience,"barkalmo-api");
});

test("rejects expired, wrong-issuer and wrong-audience claims",async()=>{
  for(const claims of [
    {iss:"https://identity.example.test/",sub:"p1",aud:"barkalmo-api",exp:now},
    {iss:"https://evil.example/",sub:"p1",aud:"barkalmo-api",exp:now+300},
    {iss:"https://identity.example.test/",sub:"p1",aud:"other-api",exp:now+300}
  ]) {
    const {adapters}=setup({claims});
    assert.equal(await adapters.authenticate("token"),null);
  }
});

test("does not authenticate unlinked or suspended accounts",async()=>{
  const unlinked=setup({linked:null});
  assert.equal(await unlinked.adapters.authenticate("token"),null);
  const suspended=setup({status:"suspended"});
  assert.equal(await suspended.adapters.authenticate("token"),null);
});

test("does not elevate provider roles or email into permissions",async()=>{
  const {adapters,calls}=setup({capability:false});
  const identity=await adapters.authenticate("token");
  assert.equal(identity.roles,undefined);
  assert.equal(identity.email,undefined);
  assert.deepEqual(await adapters.authorize({
    productId:"business-eshops",requiredCapabilities:["commerce:checkout:create"]
  },identity),{allowed:false});
  assert.deepEqual(calls.find(x=>x.capability).capability,{
    accountId:"account-0001",productId:"business-eshops",capability:"commerce:checkout:create"
  });
});

test("requires every route capability from the product authorization repository",async()=>{
  const {adapters,calls}=setup();
  const identity=await adapters.authenticate("token");
  assert.deepEqual(await adapters.authorize({
    productId:"business-eshops",
    requiredCapabilities:["commerce:checkout:create","commerce:orders:read"]
  },identity),{allowed:true});
  assert.equal(calls.filter(x=>x.capability).length,2);
});

test("fails closed when token verifier rejects",async()=>{
  const adapters=createSharedIdentityGatewayAdapters({
    verifyAccessToken:async()=>{throw new Error("bad signature");},
    accountRepository:{resolveExternalIdentity:async()=>null,getAccountStatus:async()=>"active"},
    authorizationRepository:{hasCapability:async()=>true},
    allowedIssuers:["https://identity.example.test/"]
  });
  assert.equal(await adapters.authenticate("bad-token"),null);
});
