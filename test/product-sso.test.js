import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createProductSsoService} from "../src/auth/product-sso.js";

const verifier="abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ012";
const challenge=createHash("sha256").update(verifier).digest("base64url");
const env={
 BARKALMO_SSO_REDIRECTS__COMMUNITY_HUB:"https://community.barkalmo.co.ke/auth/barkalmo/callback",
 BARKALMO_SSO_CLIENT_SECRET__COMMUNITY_HUB:"community-secret-for-tests-that-is-long-enough-43chars",
 BARKALMO_SSO_REDIRECTS__LMS_SCHOOL:"https://lms.barkalmo.co.ke/auth/barkalmo/callback",
 BARKALMO_SSO_CLIENT_SECRET__LMS_SCHOOL:"lms-secret-for-tests-that-is-long-enough-43chars",
 BARKALMO_SSO_REDIRECTS__CAREERS:"https://barkalmo-ecosystem-preview.onrender.com/digital/careers/auth/barkalmo/callback,https://ecosystem.barkalmo.co.ke/digital/careers/auth/barkalmo/callback",
 BARKALMO_SSO_CLIENT_SECRET__CAREERS:"careers-secret-for-tests-that-is-long-enough-43chars",
 BARKALMO_SSO_REDIRECTS__CODE_STUDIO:"https://barkalmo-ecosystem-api.onrender.com/digital/code-studio/,https://ecosystem.barkalmo.co.ke/digital/code-studio/,https://barkalmo-code-studio-web-7s3t.onrender.com/",
 BARKALMO_SSO_CLIENT_SECRET__CODE_STUDIO:"code-studio-secret-for-tests-that-is-long-enough-43chars",
 BARKALMO_SSO_REDIRECTS__CONNECT:"https://barkalmo-connect.onrender.com/api/auth/barkalmo/callback",
 BARKALMO_SSO_CLIENT_SECRET__CONNECT:"connect-secret-for-tests-that-is-long-enough-43chars"
};
function fixture(){
 const queries=[];let consumed=false;
 const pool={query:async(sql,values)=>{queries.push({sql,values});if(sql.startsWith("delete")){if(consumed)return{rowCount:0,rows:[]};consumed=true;return{rowCount:1,rows:[{account_id:"11111111-1111-4111-8111-111111111111"}]};}if(sql.startsWith("select lower(coalesce(u.email"))return{rowCount:1,rows:[{email:"verified@example.test",display_name:"Verified User",is_super_admin:true,roles:[{key:"super-admin",name:"Super Administrator"}],capabilities:["connect:workspace:read","connect:workspace:manage"]}]};return{rowCount:1,rows:[]};}};
 const service=createProductSsoService({pool,env,authenticate:async(token)=>token==="valid"?{subject:"11111111-1111-4111-8111-111111111111"}:null,now:()=>1_800_000_000_000,random:()=>Buffer.alloc(32,7)});
 return{service,queries};
}

test("authorization requires a verified Barkalmo account and exact registered callback",async()=>{
 const {service}=fixture();
 await assert.rejects(()=>service.authorize({accessToken:"bad",productId:"community-hub",redirectUri:env.BARKALMO_SSO_REDIRECTS__COMMUNITY_HUB,codeChallenge:challenge,state:"state-state-state"}),{code:"AUTHENTICATION_REQUIRED"});
 await assert.rejects(()=>service.authorize({accessToken:"valid",productId:"community-hub",redirectUri:"https://attacker.example/callback",codeChallenge:challenge,state:"state-state-state"}),{code:"INVALID_SSO_CLIENT"});
});

test("issues only a hashed short-lived code and returns opaque code with state",async()=>{
 const {service,queries}=fixture();
 const result=await service.authorize({accessToken:"valid",productId:"community-hub",redirectUri:env.BARKALMO_SSO_REDIRECTS__COMMUNITY_HUB,codeChallenge:challenge,state:"state-state-state"});
 assert.equal(result.expiresIn,90);
 assert.equal(result.state,"state-state-state");
 assert.equal(result.code.length,43);
 assert.notEqual(queries[0].values[0],result.code);
 assert.equal(queries[0].values[1],"11111111-1111-4111-8111-111111111111");
});

test("Code Studio is accepted only on its exact registered callback URLs",async()=>{
 const {service,queries}=fixture();
 const callback="https://barkalmo-ecosystem-api.onrender.com/digital/code-studio/";
 const result=await service.authorize({
  accessToken:"valid",productId:"code-studio",redirectUri:callback,
  codeChallenge:challenge,state:"code-studio-state-123"
 });
 assert.equal(result.redirectUri,callback);
 assert.equal(queries[0].values[2],"code-studio");
 await assert.rejects(()=>service.authorize({
  accessToken:"valid",productId:"code-studio",
  redirectUri:"https://attacker.example/digital/code-studio/",
  codeChallenge:challenge,state:"code-studio-state-123"
 }),{code:"INVALID_SSO_CLIENT"});
 const authorization="Basic "+Buffer.from("code-studio:code-studio-secret-for-tests-that-is-long-enough-43chars").toString("base64");
 const exchanged=await service.exchange({
  authorization,code:"C".repeat(43),redirectUri:callback,codeVerifier:verifier
 });
 assert.equal(exchanged.productId,"code-studio");
 assert.equal(queries[1].values[1],"code-studio");
});

test("exchange requires registered client credentials and PKCE verifier",async()=>{
 const {service,queries}=fixture();
 const code="A".repeat(43);
 const authorization="Basic "+Buffer.from("community-hub:community-secret-for-tests-that-is-long-enough-43chars").toString("base64");
 const result=await service.exchange({authorization,code,redirectUri:env.BARKALMO_SSO_REDIRECTS__COMMUNITY_HUB,codeVerifier:verifier});
 assert.deepEqual(result,{accountId:"11111111-1111-4111-8111-111111111111",productId:"community-hub",email:"verified@example.test",displayName:"Verified User",isSuperAdmin:true,roles:[{key:"super-admin",name:"Super Administrator"}],capabilities:["connect:workspace:read","connect:workspace:manage"]});
 assert.equal(queries[0].values[3],challenge);
});

test("rejects unregistered products, wrong secrets and malformed PKCE",async()=>{
 const {service}=fixture();
 await assert.rejects(()=>service.exchange({authorization:"Basic "+Buffer.from("unknown:secret").toString("base64"),code:"A".repeat(43),redirectUri:"https://unknown.example/callback",codeVerifier:verifier}),{code:"INVALID_CLIENT"});
 await assert.rejects(()=>service.exchange({authorization:"Basic "+Buffer.from("community-hub:wrong").toString("base64"),code:"A".repeat(43),redirectUri:env.BARKALMO_SSO_REDIRECTS__COMMUNITY_HUB,codeVerifier:verifier}),{code:"INVALID_CLIENT"});
 await assert.rejects(()=>service.exchange({authorization:"Basic "+Buffer.from("community-hub:community-secret-for-tests-that-is-long-enough-43chars").toString("base64"),code:"A".repeat(43),redirectUri:env.BARKALMO_SSO_REDIRECTS__COMMUNITY_HUB,codeVerifier:"short"}),{code:"INVALID_SSO_REQUEST"});
});

test("consumes the code with a single atomic delete and rejects replay",async()=>{
 const {service,queries}=fixture();
 const input={authorization:"Basic "+Buffer.from("community-hub:community-secret-for-tests-that-is-long-enough-43chars").toString("base64"),code:"A".repeat(43),redirectUri:env.BARKALMO_SSO_REDIRECTS__COMMUNITY_HUB,codeVerifier:verifier};
 await service.exchange(input);
 await assert.rejects(()=>service.exchange(input),{code:"INVALID_OR_EXPIRED_CODE"});
 assert.match(queries[0].sql,/delete from identity_private\.product_sso_authorization_codes/);
});


test("Careers SSO is registered only for its exact first-party callbacks",async()=>{
 const {service,queries}=fixture();
 const callback="https://barkalmo-ecosystem-preview.onrender.com/digital/careers/auth/barkalmo/callback";
 const result=await service.authorize({
  accessToken:"valid",productId:"careers",redirectUri:callback,
  codeChallenge:challenge,state:"careers-state-123456"
 });
 assert.equal(result.redirectUri,callback);
 assert.equal(queries[0].values[2],"careers");
 await assert.rejects(()=>service.authorize({
  accessToken:"valid",productId:"careers",
  redirectUri:"https://attacker.example/auth/barkalmo/callback",
  codeChallenge:challenge,state:"careers-state-123456"
 }),{code:"INVALID_SSO_CLIENT"});
 const authorization="Basic "+Buffer.from("careers:careers-secret-for-tests-that-is-long-enough-43chars").toString("base64");
 const exchanged=await service.exchange({
  authorization,code:"D".repeat(43),redirectUri:callback,codeVerifier:verifier
 });
 assert.equal(exchanged.productId,"careers");
 assert.equal(queries[1].values[1],"careers");
});

test("Barkalmo Connect is registered as a first-party Account Centre client",async()=>{
 const {service,queries}=fixture();
 const callback="https://barkalmo-connect.onrender.com/api/auth/barkalmo/callback";
 const result=await service.authorize({
  accessToken:"valid",productId:"connect",redirectUri:callback,
  codeChallenge:challenge,state:"connect-state-123456"
 });
 assert.equal(result.redirectUri,callback);
 assert.equal(queries[0].values[2],"connect");
 const authorization="Basic "+Buffer.from("connect:connect-secret-for-tests-that-is-long-enough-43chars").toString("base64");
 const exchanged=await service.exchange({
  authorization,code:"K".repeat(43),redirectUri:callback,codeVerifier:verifier
 });
 assert.equal(exchanged.productId,"connect");
 assert.equal(queries[1].values[1],"connect");
});

test("Connect receives only its own centrally assigned roles and capabilities",async()=>{
 const {service}=fixture();
 const authorization="Basic "+Buffer.from("connect:connect-secret-for-tests-that-is-long-enough-43chars").toString("base64");
 const result=await service.exchange({authorization,code:"Z".repeat(43),redirectUri:env.BARKALMO_SSO_REDIRECTS__CONNECT,codeVerifier:verifier});
 assert.equal(result.productId,"connect");
 assert.equal(result.isSuperAdmin,true);
 assert.deepEqual(result.roles,[{key:"super-admin",name:"Super Administrator"}]);
 assert.deepEqual(result.capabilities,["connect:workspace:read","connect:workspace:manage"]);
});
