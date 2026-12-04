import test from "node:test";
import assert from "node:assert/strict";
import { careersGatewayRoutes } from "../src/gateway/careers-routes.js";
import { validateEcosystemRoutes, ecosystemRoutes, createEcosystemDispatch } from "../src/gateway/ecosystem-routes.js";
import { createCareersGatewayDispatch } from "../src/careers/gateway-dispatch.js";

const response=(status,body)=>new Response(JSON.stringify(body),{status});
function fixture(){
 const calls=[];
 const workspaceService={getWorkspace:async({actor})=>({accountId:actor.accountId}),updateProfile:async x=>x,getMyMatches:async()=>[],listOpenVacancies:async()=>[],apply:async x=>x,withdraw:async x=>x};
 const profileService={getMyProfile:async()=>({}),importCv:async x=>x,confirmCvExtraction:async x=>x};
 const recruitmentService={};
 const adminProfileService={generateVacancyDraft:async x=>x,updateVacancyDraft:async x=>x,approveVacancyDraft:async x=>x};
 const adminRecruitmentService={listApplications:async x=>x,moveStage:async x=>x,scheduleInterview:async x=>x,submitAssessment:async x=>x,createOffer:async x=>x,approveOffer:async x=>x,approveHireHandoff:async x=>x};
 return {calls,dispatch:createCareersGatewayDispatch({workspaceService,profileService,recruitmentService,applicationRepository:{},adminProfileService,adminRecruitmentService,verifyCsrf:async()=>true})};
}
test("Careers routes are protected and namespace-separated",()=>{assert.equal(careersGatewayRoutes.length,4);const byId=Object.fromEntries(careersGatewayRoutes.map(route=>[route.id,route]));assert.equal(byId["careers-public-vacancies"].authenticationRequired,false);assert.equal(byId["careers-public-jobs-compat"].authenticationRequired,false);assert.equal(byId["careers-candidate-api"].authenticationRequired,true);assert.equal(byId["careers-admin-api"].requiredCapabilities[0],"careers:recruitment:manage");});
test("candidate bridge derives actor from verified gateway identity",async()=>{const {dispatch}=fixture();const r=await dispatch({id:"careers-candidate-api",productId:"careers"},{identity:{subject:"verified-user"},method:"GET",pathname:"/api/careers/me/workspace",headers:new Headers(),body:null,requestId:"req-12345678"});assert.equal(r.status,200);assert.equal((await r.json()).data.accountId,"verified-user");});
test("mutations fail closed when CSRF verifier is absent",async()=>{const f=fixture();const d=createCareersGatewayDispatch({workspaceService:{},profileService:{},recruitmentService:{},applicationRepository:{},adminProfileService:{},adminRecruitmentService:{}});const r=await d({id:"careers-candidate-api",productId:"careers"},{identity:{subject:"u"},method:"PATCH",pathname:"/api/careers/me/profile",headers:new Headers(),body:new TextEncoder().encode("{}")});assert.equal(r.status,403);});
test("admin bridge enforces admin route identity and forwards trusted actor",async()=>{const {dispatch}=fixture();const r=await dispatch({id:"careers-admin-api",productId:"careers"},{identity:{subject:"recruiter"},method:"GET",pathname:"/api/admin/careers/applications",search:"?stage=screening",headers:new Headers(),body:null,requestId:"req-12345678"});assert.equal(r.status,200);assert.equal((await r.json()).data.actor.accountId,"recruiter");});
test("central registry includes Careers without ambiguous prefixes",()=>{assert.deepEqual(validateEcosystemRoutes(),[]);assert.equal(ecosystemRoutes.some(r=>r.id==="careers-candidate-api"),true);});
test("central dispatch maps both Careers route IDs to Careers adapter",async()=>{let n=0;const d=createEcosystemDispatch({dispatchers:{careers:async()=>{n++;return response(200,{ok:true});}}});await d({id:"careers-candidate-api"},{ });await d({id:"careers-admin-api"},{});assert.equal(n,2);});
