import test from "node:test";
import assert from "node:assert/strict";
import {createAiAdminDispatch} from "../src/ai/ai-admin-http.js";
const route={id:"ai-admin",productId:"barkalmo-ai"};
const request=(method,pathname,body,identity={subject:"verified-admin"})=>({method,pathname,body:body===undefined?new Uint8Array():new TextEncoder().encode(JSON.stringify(body)),identity,requestId:"ai-admin-test"});
test("AI admin overview uses verified gateway identity",async()=>{
 let actor;const dispatch=createAiAdminDispatch({client:{getAdminOverview:async value=>(actor=value,{totals:{requests:3}})}});
 const response=await dispatch(route,request("GET","/api/admin/ai/overview"));
 assert.equal(response.status,200);assert.deepEqual(actor,{userId:"verified-admin"});assert.equal((await response.json()).data.totals.requests,3);
});
test("AI admin settings changes are passed through the protected client",async()=>{
 let change;const dispatch=createAiAdminDispatch({client:{getAdminOverview:async()=>({}),getAdminSettings:async()=>({}),updateAdminSettings:async value=>(change=value,{settings:{max_tokens:800}})}});
 const response=await dispatch(route,request("PATCH","/api/admin/ai/settings",{max_tokens:800}));
 assert.equal(response.status,200);assert.equal(change.userId,"verified-admin");assert.equal(change.settings.max_tokens,800);
});
test("AI admin dispatcher rejects unauthenticated and unknown requests",async()=>{
 const dispatch=createAiAdminDispatch({client:{getAdminOverview:async()=>({})}});
 assert.equal((await dispatch(route,request("GET","/api/admin/ai/overview",undefined,null))).status,401);
 assert.equal((await dispatch(route,request("POST","/api/admin/ai/overview"))).status,405);
});
