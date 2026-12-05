import test from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFile } from "node:fs/promises";
import { createCareersSsoSessionService } from "../src/careers/careers-sso-session-service.js";

const identity={subject:"123e4567-e89b-42d3-a456-426614174000"};
const request={authorization:"Bearer central-token",code:"one-time-code",redirectUri:"https://barkalmo-ecosystem-preview.onrender.com/digital/careers/auth/barkalmo/callback",codeVerifier:"pkce-verifier"};

test("Careers callback consumes a product code only for the currently authenticated central account",async()=>{
  const calls=[];
  const service=createCareersSsoSessionService({
    authenticate:async(token,options)=>(calls.push(["authenticate",token,options]),identity),
    productSso:{exchange:async input=>(calls.push(["exchange",input]),{accountId:identity.subject})},
    clientSecret:"careers-secret"
  });
  assert.deepEqual(await service.exchange(request),{ok:true});
  assert.equal(calls[0][1],"central-token");
  assert.deepEqual(calls[0][2],{audience:"barkalmo-api"});
  assert.equal(calls[1][1].authorization,"Basic "+Buffer.from("careers:careers-secret").toString("base64"));
  assert.equal(calls[1][1].code,"one-time-code");
  assert.equal(calls[1][1].redirectUri,request.redirectUri);
  assert.equal(calls[1][1].codeVerifier,"pkce-verifier");
  assert.equal(JSON.stringify(calls).includes("careers-secret"),false);
});

test("Careers callback requires central authentication before consuming a code",async()=>{
  let exchanges=0;
  const service=createCareersSsoSessionService({
    authenticate:async()=>identity,
    productSso:{exchange:async()=>{exchanges++;return {accountId:identity.subject};}},
    clientSecret:"careers-secret"
  });
  await assert.rejects(service.exchange({...request,authorization:""}),e=>e.status===401&&e.code==="AUTHENTICATION_REQUIRED");
  assert.equal(exchanges,0);
});

test("Careers callback rejects missing configuration, incomplete requests and identity mismatch",async()=>{
  const authenticate=async()=>identity;
  const productSso={exchange:async()=>({accountId:"different-account"})};
  const missingSecret=createCareersSsoSessionService({authenticate,productSso,clientSecret:""});
  await assert.rejects(missingSecret.exchange(request),e=>e.status===503&&e.code==="CAREERS_SSO_NOT_CONFIGURED");
  const configured=createCareersSsoSessionService({authenticate,productSso,clientSecret:"careers-secret"});
  await assert.rejects(configured.exchange({...request,codeVerifier:""}),e=>e.status===400&&e.code==="CAREERS_SSO_REQUEST_INVALID");
  await assert.rejects(configured.exchange(request),e=>e.status===403&&e.code==="CAREERS_SSO_ACCOUNT_MISMATCH");
});

test("Account Centre permits the registered Careers product callback and server exposes its protected exchange route",async()=>{
  const portal=await readFile(new URL("../src/auth/account-portal.js",import.meta.url),"utf8");
  const server=await readFile(new URL("../src/platform/server.js",import.meta.url),"utf8");
  assert.match(portal,/community-hub","lms-school","code-studio","careers/);
  assert.match(server,/url\.pathname===\"\/api\/careers\/sso\/exchange\"/);
  assert.match(server,/BARKALMO_SSO_CLIENT_SECRET__CAREERS/);
});
