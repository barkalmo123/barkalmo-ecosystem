import test from "node:test";
import assert from "node:assert/strict";
import {createLmsSchoolTenantDispatch} from "../src/lms-school/central-tenant-dispatch.js";
const ACCOUNT="11111111-1111-4111-8111-111111111111";
const SCHOOL="22222222-2222-4222-8222-222222222222";
const route={id:"lms-school-tenant-api"};
const req=(method,pathname,body={},identity={subject:ACCOUNT})=>({method,pathname,body,identity});
function poolFor({queryRows=[],queryError=null,transactionError=null}={}){
 const calls=[];
 const pool={
  async query(sql,args){calls.push({scope:"pool",sql,args});if(queryError)throw queryError;return{rows:queryRows};},
  async connect(){return{async query(sql,args){calls.push({scope:"tx",sql,args});if(transactionError&&sql.startsWith("insert into lms_school_private.schools"))throw transactionError;if(sql.startsWith("insert into lms_school_private.schools"))return{rows:[{id:SCHOOL,slug:"sample-school-12345678",name:"Sample School",status:"pending"}]};return{rows:[]};},release(){calls.push({scope:"release"});}};}
 };
 return{pool,calls};
}
test("school portal API rejects missing or malformed central identities",async()=>{
 const x=poolFor(),dispatch=createLmsSchoolTenantDispatch({pool:x.pool});
 const response=await dispatch(route,req("GET","/api/lms/schools",{},null));
 assert.equal(response.status,401);assert.equal(x.calls.length,0);
});
test("school registration derives owner identity from central account and creates pending tenant membership transactionally",async()=>{
 const x=poolFor({queryRows:[{id:ACCOUNT,email:"owner@example.org",display_name:"School Owner",status:"active"}]});
 const dispatch=createLmsSchoolTenantDispatch({pool:x.pool,idFactory:()=>"33333333-3333-4333-8333-333333333333"});
 const response=await dispatch(route,req("POST","/api/lms/schools",{name:"Sample School",email:"office@example.org",school_type:"primary",county:"Kisumu"}));
 const body=await response.json();
 assert.equal(response.status,201);assert.equal(body.school.status,"pending");
 assert.equal(x.calls[0].args[0],ACCOUNT);
 assert.ok(x.calls.some(c=>c.sql==="begin"));assert.ok(x.calls.some(c=>c.sql.includes("school_memberships")&&c.args[1]===ACCOUNT));
 assert.ok(x.calls.some(c=>c.sql.includes("school_audit_events")));assert.ok(x.calls.some(c=>c.sql==="commit"));assert.ok(x.calls.some(c=>c.scope==="release"));
 assert.equal(x.calls.find(c=>c.sql.includes("insert into lms_school_private.schools")).args[13],ACCOUNT);
});
test("school registration validates input and never accepts a client-selected owner account",async()=>{
 const x=poolFor(),dispatch=createLmsSchoolTenantDispatch({pool:x.pool});
 const response=await dispatch(route,req("POST","/api/lms/schools",{name:"X",email:"not-an-email",owner_account_id:"attacker"}));
 assert.equal(response.status,400);assert.equal(x.calls.length,0);
});
test("school list is scoped to the authenticated central account and active memberships",async()=>{
 const x=poolFor({queryRows:[{id:SCHOOL,name:"Sample School",membership_role:"owner"}]}),dispatch=createLmsSchoolTenantDispatch({pool:x.pool});
 const response=await dispatch(route,req("GET","/api/lms/schools"));
 assert.equal(response.status,200);assert.match(x.calls[0].sql,/m\.user_id=\$1 and m\.status='active'/);assert.deepEqual(x.calls[0].args,[ACCOUNT]);
});
test("school detail lookup requires active membership and hides inactive schools from non-owners",async()=>{
 const x=poolFor(),dispatch=createLmsSchoolTenantDispatch({pool:x.pool});
 const response=await dispatch(route,req("GET","/api/lms/schools/"+SCHOOL));
 assert.equal(response.status,404);assert.match(x.calls[0].sql,/m\.school_id=s\.id/);assert.match(x.calls[0].sql,/m\.user_id=\$2/);assert.match(x.calls[0].sql,/s\.status='active' or m\.role='owner'/);assert.deepEqual(x.calls[0].args,[SCHOOL,ACCOUNT]);
});
test("central schema absence fails closed with a safe readiness response",async()=>{
 const x=poolFor({queryError:{code:"42P01"}}),dispatch=createLmsSchoolTenantDispatch({pool:x.pool});
 const response=await dispatch(route,req("GET","/api/lms/schools"));
 assert.equal(response.status,503);assert.match(await response.text(),/LMS_CENTRAL_SCHEMA_NOT_READY/);
});

import fs from "node:fs";
test("central LMS tenant API is registered, dispatched and served through the same-origin gateway",()=>{
 const routes=fs.readFileSync("src/gateway/lms-school-tenant-routes.js","utf8");
 const ecosystem=fs.readFileSync("src/gateway/ecosystem-routes.js","utf8");
 const adapters=fs.readFileSync("src/platform/adapters.js","utf8");
 const paths=fs.readFileSync("src/platform/central-module-api-paths.js","utf8");
 assert.match(routes,/authenticationRequired:true/);
 assert.match(ecosystem,/lmsSchoolTenantRoutes/);
 assert.match(ecosystem,/"lms-school-tenant-api":"lmsSchoolTenant"/);
 assert.match(adapters,/createLmsSchoolTenantDispatch/);
 assert.ok(paths.includes('path === "/api/lms/schools"'));
});

test("central identity account IDs may use the platform's documented text identifier format",async()=>{
 const accountId="barkalmo-account:owner_2026";
 const x=poolFor({queryRows:[{id:SCHOOL,name:"Sample School",membership_role:"owner"}]});
 const dispatch=createLmsSchoolTenantDispatch({pool:x.pool});
 const response=await dispatch(route,{method:"GET",pathname:"/api/lms/schools",body:{},identity:{subject:accountId}});
 assert.equal(response.status,200);
 assert.deepEqual(x.calls[0].args,[accountId]);
});

test("LMS school onboarding uses central identity and central tenant registration, not legacy payment storage",()=>{
 const page=fs.readFileSync("products/lms-school/source/public/school-onboarding.html","utf8");
 assert.match(page,/centralToken/);
 assert.match(page,/barkalmo-auth-session/);
 assert.match(page,/centralRequest\('\/api\/lms\/schools'/);
 assert.doesNotMatch(page,/\/api\/schools\/register/);
 assert.doesNotMatch(page,/\/api\/schools\/\+encodeURIComponent\(id\)\+\/payment-methods/);
 assert.match(page,/tenant workspace after administrator activation/);
});
