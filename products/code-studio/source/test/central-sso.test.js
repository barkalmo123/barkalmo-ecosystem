import test from "node:test";
import assert from "node:assert/strict";
import { exchangeCentralSsoCode } from "../server/src/central-sso.js";
const callback = "https://barkalmo-ecosystem-api.onrender.com/digital/code-studio/";
const env = { BARKALMO_SSO_CLIENT_SECRET: "s".repeat(48), BARKALMO_SSO_REDIRECT_URI: callback, BARKALMO_SSO_API_URL: "https://barkalmo-ecosystem-api.onrender.com" };
const valid = { code: "c".repeat(48), redirectUri: callback, codeVerifier: "v".repeat(64) };
test("central SSO rejects unregistered callback before network request", async () => { let called=false; await assert.rejects(exchangeCentralSsoCode({...valid,redirectUri:"https://attacker.example/callback",env,fetchImpl:async()=>{called=true;}}),e=>e.statusCode===400); assert.equal(called,false); });
test("central SSO verifies server-held client secret and exchanges PKCE code", async () => { let request; const identity=await exchangeCentralSsoCode({...valid,env,fetchImpl:async(url,options)=>{request={url,options};return{ok:true,status:200,json:async()=>({data:{accountId:"acct_barkalmo_123",email:"Moses@example.com",displayName:"Moses"}})};}}); assert.equal(request.url,"https://barkalmo-ecosystem-api.onrender.com/api/sso/exchange"); assert.equal(request.options.headers.authorization,"Basic "+Buffer.from("code-studio:"+env.BARKALMO_SSO_CLIENT_SECRET).toString("base64")); assert.deepEqual(identity,{accountId:"acct_barkalmo_123",email:"moses@example.com",displayName:"Moses"}); });
test("central SSO fails closed when client secret or callback is not configured",async()=>{await assert.rejects(exchangeCentralSsoCode({...valid,env:{...env,BARKALMO_SSO_CLIENT_SECRET:"short"}}),e=>e.statusCode===503);});
