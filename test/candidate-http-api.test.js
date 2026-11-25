import test from "node:test";
import assert from "node:assert/strict";
import {createCandidateHttpApi} from "../src/careers/candidate-http-api.js";
function setup({identity={subject:"account-1",issuer:"https://identity.example"},csrf=true}={}){
 const calls=[];
 const workspaceService={getWorkspace:async({actor})=>({candidate:actor.accountId}),updateProfile:async x=>{calls.push(["patch",x]);return {version:2};},getMyMatches:async()=>[],listOpenVacancies:async()=>[{id:"v1"}],apply:async x=>{calls.push(["apply",x]);return {id:"a1"};},withdraw:async x=>{calls.push(["withdraw",x]);return {id:x.applicationId};}};
 const profileService={getMyProfile:async()=>({version:1,profile:{}}),importCv:async x=>{calls.push(["cv",x]);return {id:"cv1"};},confirmCvExtraction:async x=>({version:2})};
 const api=createCandidateHttpApi({authenticate:async token=>token==="valid"?identity:null,verifyCsrf:async()=>csrf,workspaceService,profileService,recruitmentService:{},applicationRepository:{}});
 const request=(method,path,body={},token="valid")=>api.handle({method,path,body,headers:{authorization:token?"Bearer "+token:""}});
 return {request,calls};
}
test("rejects missing and invalid bearer tokens",async()=>{const {request}=setup();assert.equal((await request("GET","/api/careers/me/workspace",{},"")).status,401);assert.equal((await request("GET","/api/careers/me/workspace",{},"bad")).status,401);});
test("requires CSRF verification for state-changing requests",async()=>{const {request}=setup({csrf:false});assert.equal((await request("PATCH","/api/careers/me/profile",{expectedVersion:1,patch:{}})).status,403);});
test("candidate workspace is scoped to verified identity",async()=>{const {request}=setup();const r=await request("GET","/api/careers/me/workspace");assert.equal(r.status,200);assert.equal(r.body.data.candidate,"account-1");});
test("profile writes require optimistic version and patch object",async()=>{const {request,calls}=setup();assert.equal((await request("PATCH","/api/careers/me/profile",{patch:{}})).status,400);assert.equal((await request("PATCH","/api/careers/me/profile",{expectedVersion:1,patch:{skills:["SQL"]}})).status,200);assert.equal(calls[0][1].actor.accountId,"account-1");});
test("application submission is bound to verified actor and vacancy",async()=>{const {request,calls}=setup();const r=await request("POST","/api/careers/applications",{vacancyId:"v1",answers:{}});assert.equal(r.status,201);assert.equal(calls[0][1].actor.accountId,"account-1");});
test("CV import requires explicit consent",async()=>{const {request}=setup();assert.equal((await request("POST","/api/careers/me/cv/import",{fileId:"f",mediaType:"application/pdf",filename:"cv.pdf"})).status,400);});
test("unknown endpoints return a stable not-found envelope",async()=>{const {request}=setup();assert.equal((await request("GET","/api/careers/nope")).status,404);});
