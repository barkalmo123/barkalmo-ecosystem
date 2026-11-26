import test from "node:test";
import assert from "node:assert/strict";
import {createEmployeeOnboardingDispatch} from "../src/hr/employee-onboarding-http.js";
import {employeeOnboardingRoutes} from "../src/gateway/employee-onboarding-routes.js";
import {validateEcosystemRoutes,ecosystemDispatcherMap} from "../src/gateway/ecosystem-routes.js";

const route=id=>employeeOnboardingRoutes.find(item=>item.id===id);
const request=({identity={subject:"account-1"},method="POST",pathname,body,search=""}={})=>({identity,method,pathname,body:body===undefined?undefined:new TextEncoder().encode(JSON.stringify(body)),search,requestId:"request-12345678"});
test("HR onboarding routes are registered without collisions and map to the onboarding dispatcher",()=>{
 assert.deepEqual(validateEcosystemRoutes(),[]);
 for(const item of employeeOnboardingRoutes)assert.equal(ecosystemDispatcherMap[item.id],"hrEmployeeOnboarding");
});
test("onboarding dispatcher requires verified gateway identity",async()=>{
 const dispatch=createEmployeeOnboardingDispatch({onboardingService:{}});
 const response=await dispatch(route("hr-onboarding-receive-hire"),request({identity:null,pathname:"/v1/hr/onboarding/handoffs",body:{handoffId:"h1",reason:"Accepted"}}));
 assert.equal(response.status,401);
});
test("accepted hire dispatch uses verified actor and strict body allowlist",async()=>{
 let received;
 const dispatch=createEmployeeOnboardingDispatch({onboardingService:{receiveAcceptedHire:async input=>(received=input,{id:"onb-1"})}});
 const response=await dispatch(route("hr-onboarding-receive-hire"),request({pathname:"/v1/hr/onboarding/handoffs",body:{handoffId:"h1",reason:"Accepted"}}));
 assert.equal(response.status,201);
 assert.deepEqual(received,{actor:{accountId:"account-1"},handoffId:"h1",reason:"Accepted"});
 const bad=await dispatch(route("hr-onboarding-receive-hire"),request({pathname:"/v1/hr/onboarding/handoffs",body:{handoffId:"h1",reason:"Accepted",actorId:"forged"}}));
 assert.equal(bad.status,400);
});
test("approved hire endpoint passes only whitelisted employment payload",async()=>{
 let received;
 const dispatch=createEmployeeOnboardingDispatch({onboardingService:{approveAndCreateEmployee:async input=>(received=input,{employee:{id:"emp-1"}})}});
 const response=await dispatch(route("hr-onboarding-approve-create-employee"),request({pathname:"/v1/hr/onboarding/approvals",body:{onboardingId:"onb-1",employment:{displayName:"A",jobTitle:"Analyst",employeeNumber:"BK-1",employmentType:"full_time",startDate:"2026-12-01"},reason:"Approved",expectedVersion:1}}));
 assert.equal(response.status,201);
 assert.equal(received.actor.accountId,"account-1");
 assert.equal(received.employment.employeeNumber,"BK-1");
});
test("onboarding list validates query parameters before service invocation",async()=>{
 let calls=0;
 const dispatch=createEmployeeOnboardingDispatch({onboardingService:{listOnboarding:async()=>{calls++;return [];}}});
 const bad=await dispatch(route("hr-onboarding-directory"),request({method:"GET",pathname:"/v1/hr/onboarding/cases",search:"?limit=10&includePrivate=true"}));
 assert.equal(bad.status,400);
 assert.equal(calls,0);
 const good=await dispatch(route("hr-onboarding-directory"),request({method:"GET",pathname:"/v1/hr/onboarding/cases",search:"?limit=10"}));
 assert.equal(good.status,200);
 assert.equal(calls,1);
});

test("HR onboarding departments endpoint returns only service-authorized department data",async()=>{
 let actor;
 const dispatch=createEmployeeOnboardingDispatch({onboardingService:{listActiveDepartments:async input=>{actor=input.actor;return [{id:"d1",name:"Technology"}];}}});
 const response=await dispatch(route("hr-onboarding-departments"),request({method:"GET",pathname:"/v1/hr/onboarding/departments"}));
 assert.equal(response.status,200);assert.equal(actor.accountId,"account-1");
});
test("HR routing endpoint passes the verified HR actor and strict routing payload",async()=>{
 let received;
 const dispatch=createEmployeeOnboardingDispatch({onboardingService:{routeAcceptedHireHandoff:async input=>(received=input,{status:"pending_hr_onboarding"})}});
 const response=await dispatch(route("hr-onboarding-receive-hire"),request({method:"PATCH",pathname:"/v1/hr/onboarding/handoffs/123e4567-e89b-42d3-a456-426614174000/route",body:{departmentId:"30000000-0000-4000-8000-000000000003",reason:"Assigned"}}));
 assert.equal(response.status,200);assert.equal(received.actor.accountId,"account-1");
 const bad=await dispatch(route("hr-onboarding-receive-hire"),request({method:"PATCH",pathname:"/v1/hr/onboarding/handoffs/123e4567-e89b-42d3-a456-426614174000/route",body:{departmentId:"d1",reason:"Assigned",actorId:"forged"}}));
 assert.equal(bad.status,400);
});
