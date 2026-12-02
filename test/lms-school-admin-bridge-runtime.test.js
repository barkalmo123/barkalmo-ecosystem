import test from "node:test";
import assert from "node:assert/strict";
import {createLmsSchoolAdminDispatch} from "../src/lms-school/admin-bridge-dispatch.js";

const ACTOR="11111111-1111-4111-8111-111111111111";
const SCHOOL="22222222-2222-4222-8222-222222222222";
const USER="33333333-3333-4333-8333-333333333333";
const SECRET="test-bridge-secret-".padEnd(48,"x");
const route=id=>({id});
const request=(method,pathname,body={},identity={subject:ACTOR})=>({method,pathname,body,identity});

function setup({env={BARKALMO_LMS_ADMIN_URL:"https://lms.example.test",BARKALMO_LMS_ADMIN_BRIDGE_SECRET:SECRET},accountId="44444444-4444-4444-8444-444444444444",fetchImpl}={}) {
 const calls=[];
 const pool={async query(sql,args){calls.push({sql,args});return{rows:accountId?[{id:accountId}]:[]};}};
 const fetchCalls=[];
 const dispatch=createLmsSchoolAdminDispatch({env,pool,fetchImpl:fetchImpl||(async(url,options)=>{fetchCalls.push({url,options});return new Response(JSON.stringify({ok:true}),{status:200,headers:{"content-type":"application/json"}});})});
 return{dispatch,calls,fetchCalls};
}

test("LMS admin bridge refuses requests without a verified UUID actor",async()=>{
 const x=setup();
 const response=await x.dispatch(route("lms-school-admin-directory"),request("GET","/api/admin/lms-schools",{},{}));
 assert.equal(response.status,401);
 assert.equal(x.fetchCalls.length,0);
});

test("LMS admin bridge fails closed when URL or strong shared secret is missing",async()=>{
 for(const env of [{},{BARKALMO_LMS_ADMIN_URL:"http://lms.example.test",BARKALMO_LMS_ADMIN_BRIDGE_SECRET:SECRET},{BARKALMO_LMS_ADMIN_URL:"https://lms.example.test",BARKALMO_LMS_ADMIN_BRIDGE_SECRET:"short"}]){
  const x=setup({env});
  const response=await x.dispatch(route("lms-school-admin-directory"),request("GET","/api/admin/lms-schools"));
  assert.equal(response.status,503);
  assert.equal(x.fetchCalls.length,0);
 }
});

test("school directory bridge forwards only the verified actor and server-held credential",async()=>{
 const x=setup();
 const response=await x.dispatch(route("lms-school-admin-directory"),request("GET","/api/admin/lms-schools"));
 assert.equal(response.status,200);
 assert.equal(x.fetchCalls[0].url,"https://lms.example.test/api/internal/platform/schools");
 assert.equal(x.fetchCalls[0].options.headers["x-barkalmo-actor-id"],ACTOR);
 assert.equal(x.fetchCalls[0].options.headers["x-barkalmo-lms-bridge-secret"],SECRET);
 assert.equal(x.fetchCalls[0].options.body,undefined);
});

test("school account linking resolves an active ecosystem account and never forwards an email as identity",async()=>{
 const x=setup();
 const response=await x.dispatch(route("lms-school-admin-account-link"),request("POST",`/api/admin/lms-school-account-links/${SCHOOL}`,{account_email:" Owner@Example.org ",confirm_relink:true}));
 assert.equal(response.status,200);
 assert.deepEqual(x.calls[0].args,["owner@example.org"]);
 assert.equal(x.fetchCalls[0].url,`https://lms.example.test/api/internal/platform/schools/${SCHOOL}/link-account`);
 assert.deepEqual(JSON.parse(x.fetchCalls[0].options.body),{account_id:"44444444-4444-4444-8444-444444444444",confirm_relink:true});
});

test("invalid account link and approval identifiers are rejected before any upstream call",async()=>{
 const x=setup();
 const badLink=await x.dispatch(route("lms-school-admin-account-link"),request("POST","/api/admin/lms-school-account-links/not-a-uuid",{account_email:"owner@example.org"}));
 const badApproval=await x.dispatch(route("lms-school-admin-user-approve"),request("POST","/api/admin/lms-school-users/not-a-uuid/approve"));
 assert.equal(badLink.status,400);
 assert.equal(badApproval.status,400);
 assert.equal(x.fetchCalls.length,0);
});

test("unknown accounts and upstream outages do not leak internal details",async()=>{
 const missing=setup({accountId:null});
 const notFound=await missing.dispatch(route("lms-school-admin-account-link"),request("POST",`/api/admin/lms-school-account-links/${SCHOOL}`,{account_email:"missing@example.org"}));
 assert.equal(notFound.status,404);
 assert.equal(missing.fetchCalls.length,0);
 const unavailable=setup({fetchImpl:async()=>{throw new Error("private upstream secret detail");}});
 const failed=await unavailable.dispatch(route("lms-school-admin-directory"),request("GET","/api/admin/lms-schools"));
 assert.equal(failed.status,503);
 assert.doesNotMatch(await failed.text(),/private upstream secret detail/);
});
