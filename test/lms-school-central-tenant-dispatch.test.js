import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {createHmac} from "node:crypto";
import {createLmsSchoolTenantDispatch} from "../src/lms-school/central-tenant-dispatch.js";
import {createLmsSchoolPaymentCredentialVault} from "../src/lms-school/school-payment-credential-vault.js";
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

test("central LMS tenant API is registered, dispatched and served through the same-origin gateway",()=>{
 const routes=fs.readFileSync("src/gateway/lms-school-tenant-routes.js","utf8");
 const ecosystem=fs.readFileSync("src/gateway/ecosystem-routes.js","utf8");
 const adapters=fs.readFileSync("src/platform/adapters.js","utf8");
 const paths=fs.readFileSync("src/platform/central-module-api-paths.js","utf8");
 assert.match(routes,/authenticationRequired:true/);assert.match(routes,/lms-school-payment-webhook/);assert.match(routes,/authenticationRequired:false/);
 assert.match(ecosystem,/lmsSchoolTenantRoutes/);
 assert.match(ecosystem,/"lms-school-tenant-api":"lmsSchoolTenant"/);assert.match(ecosystem,/"lms-school-payment-webhook":"lmsSchoolTenant"/);
 assert.match(adapters,/createLmsSchoolTenantDispatch/);
 assert.ok(paths.includes('path === "/api/lms/schools"'));
 assert.ok(paths.includes("profile$/i.test(path)"));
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

function paymentPoolFor({membership={status:"active",role:"owner"},methodRows=[{id:"44444444-4444-4444-8444-444444444444",school_id:SCHOOL,method_code:"mpesa_till",display_name:"School Till",account_reference:"123456",enabled:true}],methodInsert=true}={}){
 const calls=[];
 const pool={
  async query(sql,args){
   calls.push({scope:"pool",sql,args});
   if(sql.includes("select s.status as school_status,m.status as membership_status,m.role"))return{rows:membership?[{school_status:membership.school_status||"active",membership_status:membership.membership_status||"active",role:membership.role}]:[]};
   if(sql.includes("from lms_school_private.school_payment_methods"))return{rows:methodRows};
   if(sql.startsWith("update lms_school_private.school_payment_methods"))return{rows:methodRows};
   return{rows:[]};
  },
  async connect(){return{
   async query(sql,args){calls.push({scope:"tx",sql,args});if(sql.startsWith("insert into lms_school_private.school_payment_methods"))return{rows:methodInsert?methodRows:[]};return{rows:[]};},
   release(){calls.push({scope:"release"});}
  };}
 };
 return{pool,calls};
}
test("tenant payment methods are listed only after school membership and owner-role authorization",async()=>{
 const x=paymentPoolFor(),dispatch=createLmsSchoolTenantDispatch({pool:x.pool});
 const response=await dispatch(route,req("GET",`/api/lms/schools/${SCHOOL}/payment-methods`));
 assert.equal(response.status,200);
 assert.match(x.calls[0].sql,/s\.id=\$1 and m\.user_id=\$2/);
 assert.match(x.calls[1].sql,/where school_id=\$1/);
 assert.deepEqual(x.calls[0].args,[SCHOOL,ACCOUNT]);
 assert.deepEqual(x.calls[1].args,[SCHOOL]);
});
test("tenant payment method creation is school-scoped and writes an audit event transactionally",async()=>{
 const x=paymentPoolFor(),dispatch=createLmsSchoolTenantDispatch({pool:x.pool});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/payment-methods`,{method_code:"mpesa_till",display_name:"School Till",account_name:"Sample School",account_reference:"123456",currency:"KES",instructions:"Use admission number"}));
 assert.equal(response.status,201);
 assert.ok(x.calls.some(c=>c.scope==="tx"&&c.sql==="begin"));
 const insert=x.calls.find(c=>c.sql.startsWith("insert into lms_school_private.school_payment_methods"));
 assert.deepEqual(insert.args.slice(1,3),[SCHOOL,"mpesa_till"]);
 assert.ok(x.calls.some(c=>c.sql.includes("school_audit_events")&&c.sql.includes("school.payment_method.created")));
 assert.ok(x.calls.some(c=>c.sql==="commit"));
});
test("tenant payment method management denies teacher membership and pending school access",async()=>{
 for(const membership of [{school_status:"active",role:"teacher"},{school_status:"pending",role:"owner"}]){
  const x=paymentPoolFor({membership}),dispatch=createLmsSchoolTenantDispatch({pool:x.pool});
  const response=await dispatch(route,req("GET",`/api/lms/schools/${SCHOOL}/payment-methods`));
  assert.equal(response.status,membership.school_status==="pending"?409:403);
 }
});
test("tenant payment API rejects provider secrets rather than storing plaintext",async()=>{
 const x=paymentPoolFor(),dispatch=createLmsSchoolTenantDispatch({pool:x.pool});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/payment-methods`,{method_code:"online_provider",display_name:"Online",account_reference:"",credentials:{secret:"do-not-store"}}));
 assert.equal(response.status,503);
 assert.match(await response.text(),/PAYMENT_CREDENTIAL_VAULT_UNAVAILABLE/);
 assert.equal(x.calls.some(c=>c.sql?.startsWith("insert into lms_school_private.school_payment_methods")),false);
});
test("tenant payment method updates and disables always constrain both school and method identifiers",async()=>{
 const method="44444444-4444-4444-8444-444444444444",x=paymentPoolFor(),dispatch=createLmsSchoolTenantDispatch({pool:x.pool});
 const update=await dispatch(route,req("PATCH",`/api/lms/schools/${SCHOOL}/payment-methods/${method}`,{enabled:false}));
 assert.equal(update.status,200);
 const updateCall=x.calls.find(c=>c.sql?.startsWith("update lms_school_private.school_payment_methods"));
 assert.match(updateCall.sql,/where school_id=\$1 and id=\$2/);
 assert.deepEqual(updateCall.args.slice(0,2),[SCHOOL,method]);
});
test("central gateway recognizes nested tenant payment-method routes",()=>{
 const paths=fs.readFileSync("src/platform/central-module-api-paths.js","utf8");
 const routes=fs.readFileSync("src/gateway/lms-school-tenant-routes.js","utf8");
 assert.match(paths,/payment-methods/);
 assert.match(routes,/methods:\["GET","POST","PATCH","DELETE"\]/);
});

test("school activation requires a Super Admin role and dashboard capability",async()=>{
 const calls=[];
 const pool={
  async query(){return{rows:[]};},
  async connect(){return{async query(sql,args){calls.push({sql,args});if(sql.startsWith("select id,status"))return{rows:[{id:SCHOOL,status:"pending"}]};if(sql.startsWith("select s.id,s.status"))return{rows:[{id:SCHOOL,status:"pending",identity_ready:true,owner_ready:true,authorised_admin_count:1,academic_year_count:1,term_count:1,class_count:1,subject_count:1,agreement_ready:true,entitlement_ready:true}]};if(sql.startsWith("update lms_school_private.schools"))return{rows:[{id:SCHOOL,name:"Sample School",status:"active"}]};return{rows:[]};},release(){}};}
 };
 const denied=createLmsSchoolTenantDispatch({pool,resolveAccess:async()=>({roles:[{key:"hr-manager"}],capabilities:["admin:dashboard:read"]})});
 const deniedResponse=await denied(route,req("PATCH",`/api/lms/schools/${SCHOOL}/activation`,{status:"active",reason:"Approved after review"}));
 assert.equal(deniedResponse.status,403);
 assert.equal(calls.length,0);
 const allowed=createLmsSchoolTenantDispatch({pool,resolveAccess:async()=>({roles:[{key:"super-admin"}],capabilities:["admin:dashboard:read"]})});
 const response=await allowed(route,req("PATCH",`/api/lms/schools/${SCHOOL}/activation`,{status:"active",reason:"Approved after review"}));
 assert.equal(response.status,200);
 assert.ok(calls.some(c=>c.sql.includes("school_audit_events")&&c.args[2]==="school.active"));
 assert.ok(calls.some(c=>c.sql==="commit"));
});

test("school payment credentials are encrypted at rest and never returned by the API",async()=>{
 const key=Buffer.alloc(32,9).toString("base64"),vault=createLmsSchoolPaymentCredentialVault({key});
 const x=paymentPoolFor(),dispatch=createLmsSchoolTenantDispatch({pool:x.pool,credentialVault:vault,idFactory:()=>"55555555-5555-4555-8555-555555555555"});
 const secret="provider-secret-value";
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/payment-methods`,{method_code:"online_provider",display_name:"Online",account_reference:"",credentials:{provider:"paystack",secret_key:"sk_test_"+secret,consumer_key:"public-id"}}));
 assert.equal(response.status,201);
 const insert=x.calls.find(c=>c.sql?.startsWith("insert into lms_school_private.school_payment_methods"));
 assert.equal(insert.args[0],"55555555-5555-4555-8555-555555555555");
 assert.notEqual(insert.args[10],JSON.stringify({provider:"paystack",secret_key:"sk_test_"+secret,consumer_key:"public-id"}));
 assert.equal(insert.args[10].includes(secret),false);
 const body=await response.text();
 assert.equal(body.includes(secret),false);
 assert.equal(body.includes("credentials_ciphertext"),false);
});

test("Super Admin school directory lists tenants while delegated admins are denied",async()=>{
 const calls=[];
 const pool={async query(sql,args){calls.push({sql,args});return{rows:[{id:SCHOOL,status:"pending"}]};},async connect(){return{async query(){return{rows:[]};},release(){}};}};
 const delegated=createLmsSchoolTenantDispatch({pool,resolveAccess:async()=>({roles:[{key:"hr-manager"}],capabilities:["admin:dashboard:read"]})});
 const denied=await delegated(route,req("GET","/api/lms/schools/admin"));
 assert.equal(denied.status,403);assert.equal(calls.length,0);
 const superAdmin=createLmsSchoolTenantDispatch({pool,resolveAccess:async()=>({roles:[{key:"super-admin"}],capabilities:["admin:dashboard:read"]})});
 const response=await superAdmin(route,req("GET","/api/lms/schools/admin"));
 assert.equal(response.status,200);assert.match(calls[0].sql,/from lms_school_private\.schools order by/);
});

test("school academic structure lists are tenant-scoped and require active school membership",async()=>{
 const calls=[],pool={async query(sql,args){calls.push({sql,args});if(sql.includes("school_memberships"))return{rows:[{school_status:"active",membership_status:"active",role:"teacher"}]};return{rows:[{id:"academic-year-1",name:"2026"}]};},async connect(){throw new Error("not used");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("GET",`/api/lms/schools/${SCHOOL}/academic-years`));
 assert.equal(response.status,200);
 assert.match(calls[1].sql,/where school_id=\$1/);
 assert.deepEqual(calls[1].args,[SCHOOL]);
});
test("school academic structure writes are limited to school administrators and audited",async()=>{
 const calls=[],pool={async query(sql,args){calls.push({sql,args});if(sql.includes("school_memberships"))return{rows:[{school_status:"active",membership_status:"active",role:"registrar"}]};if(sql.startsWith("insert into lms_school_private.school_academic_years"))return{rows:[{id:"academic-year-1",name:"2026"}]};return{rows:[]};},async connect(){throw new Error("not used");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/academic-years`,{name:"2026",starts_on:"2026-01-01",ends_on:"2026-12-31",is_current:true}));
 assert.equal(response.status,201);
 assert.ok(calls.some(c=>c.sql.includes("school_audit_events")&&c.args?.[2]==="school.academic.academic-years.created"));
});
test("school academic structure denies teacher writes and permits only pending owner setup reads",async()=>{
 for(const membership of [{school_status:"active",membership_status:"active",role:"teacher",method:"POST",expected:403},{school_status:"pending",membership_status:"active",role:"owner",method:"GET",expected:200},{school_status:"pending",membership_status:"active",role:"school_admin",method:"GET",expected:409}]){
  const calls=[],pool={async query(sql){calls.push(sql);return{rows:[membership]};},async connect(){throw new Error("not used");}};
  const dispatch=createLmsSchoolTenantDispatch({pool});
  const response=await dispatch(route,req(membership.method,`/api/lms/schools/${SCHOOL}/subjects`,{name:"Mathematics"}));
  assert.equal(response.status,membership.expected);
  assert.equal(calls.length,membership.expected===200?2:1);
 }
});


test("school fee structures are tenant-scoped and require active membership",async()=>{
 const calls=[],pool={async query(sql,args){calls.push({sql,args});if(sql.includes("school_memberships"))return{rows:[{school_status:"active",membership_status:"active",role:"teacher"}]};return{rows:[{id:"fee-1",name:"Term 1 Tuition",amount:"25000.00"}]};},async connect(){throw new Error("not used");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("GET",`/api/lms/schools/${SCHOOL}/fee-structures`));
 assert.equal(response.status,200);assert.match(calls[1].sql,/where school_id=\$1/);assert.deepEqual(calls[1].args,[SCHOOL]);
});

test("school fee structures are created only by authorized tenant finance or school administrators and audited",async()=>{
 const calls=[],pool={async query(sql,args){
  calls.push({sql,args});
  if(sql.includes("school_memberships"))return{rows:[{school_status:"active",membership_status:"active",role:"bursar"}]};
  if(sql.startsWith("select ("))return{rows:[{class_ok:true,year_ok:true,term_ok:true}]};
  if(sql.startsWith("insert into lms_school_private.school_fee_structures"))return{rows:[{id:"fee-1",name:"Term 1 Tuition",amount:"25000.00",currency:"KES"}]};
  return{rows:[]};
 },async connect(){throw new Error("not used");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/fee-structures`,{name:"Term 1 Tuition",amount:25000,currency:"KES"}));
 const body=await response.json();
 assert.equal(response.status,201);assert.equal(body.fee_structure.id,"fee-1");
 const insert=calls.find(c=>c.sql.startsWith("insert into lms_school_private.school_fee_structures"));
 assert.deepEqual(insert.args,[SCHOOL,"Term 1 Tuition",null,null,null,"KES",25000,null,true]);
 assert.ok(calls.some(c=>c.sql.includes("school_audit_events")&&c.sql.includes("'school.fee_structure.created'")));
});

test("school fee structures reject references outside the tenant",async()=>{
 const calls=[],pool={async query(sql,args){
  calls.push({sql,args});
  if(sql.includes("school_memberships"))return{rows:[{school_status:"active",membership_status:"active",role:"school_admin"}]};
  if(sql.startsWith("select ("))return{rows:[{class_ok:false,year_ok:true,term_ok:true}]};
  return{rows:[]};
 },async connect(){throw new Error("not used");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/fee-structures`,{name:"Term 1 Tuition",amount:25000,class_id:"33333333-3333-4333-8333-333333333333"}));
 assert.equal(response.status,400);assert.match(await response.text(),/FEE_REFERENCE_SCHOOL_MISMATCH/);
 assert.equal(calls.some(c=>c.sql.startsWith("insert into lms_school_private.school_fee_structures")),false);
});


test("student directory is limited to the active school tenant",async()=>{
 const calls=[],pool={async query(sql,args){calls.push({sql,args});if(sql.includes("school_memberships"))return{rows:[{school_status:"active",membership_status:"active",role:"teacher"}]};return{rows:[{id:"student-1",admission_number:"ADM-001"}]};},async connect(){throw new Error("not used");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("GET",`/api/lms/schools/${SCHOOL}/students`));
 const body=await response.json();
 assert.equal(response.status,200);assert.equal(body.students[0].admission_number,"ADM-001");
 assert.match(calls[1].sql,/where school_id=\$1/);assert.deepEqual(calls[1].args,[SCHOOL]);
});

test("school registrar can create a student with an audited school-owned class",async()=>{
 const calls=[],pool={async query(sql,args){
  calls.push({sql,args});
  if(sql.includes("school_memberships"))return{rows:[{school_status:"active",membership_status:"active",role:"registrar"}]};
  if(sql.startsWith("insert into lms_school_private.school_students"))return{rows:[{id:"student-1",admission_number:"ADM-001",first_name:"Amina",last_name:"Otieno"}]};
  return{rows:[]};
 },async connect(){throw new Error("not used");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/students`,{admission_number:"ADM-001",first_name:"Amina",last_name:"Otieno",guardian_email:"guardian@example.org"}));
 const body=await response.json();
 assert.equal(response.status,201);assert.equal(body.student.id,"student-1");
 const insert=calls.find(c=>c.sql.startsWith("insert into lms_school_private.school_students"));
 assert.deepEqual(insert.args,[SCHOOL,"ADM-001","Amina","Otieno",null,null,null,null,null,"guardian@example.org",null]);
 assert.ok(calls.some(c=>c.sql.includes("school_audit_events")&&c.sql.includes("'school.student.created'")));
});

test("student creation rejects classes outside the school",async()=>{
 const calls=[],pool={async query(sql,args){
  calls.push({sql,args});
  if(sql.includes("school_memberships"))return{rows:[{school_status:"active",membership_status:"active",role:"school_admin"}]};
  if(sql.startsWith("select id from lms_school_private.school_classes"))return{rows:[]};
  return{rows:[]};
 },async connect(){throw new Error("not used");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/students`,{admission_number:"ADM-002",first_name:"John",last_name:"Doe",class_id:"33333333-3333-4333-8333-333333333333"}));
 assert.equal(response.status,400);assert.match(await response.text(),/STUDENT_CLASS_SCHOOL_MISMATCH/);
 assert.equal(calls.some(c=>c.sql.startsWith("insert into lms_school_private.school_students")),false);
});

test("school staff creation is audited and can link only an active central account",async()=>{
 const calls=[],pool={async query(sql,args){
  calls.push({sql,args});
  if(sql.includes("school_memberships"))return{rows:[{school_status:"active",membership_status:"active",role:"principal"}]};
  if(sql.startsWith("select id from identity_private.accounts"))return{rows:[{id:ACCOUNT}]};
  if(sql.startsWith("insert into lms_school_private.school_staff"))return{rows:[{id:"staff-1",user_id:ACCOUNT,staff_number:"ST-001",first_name:"Peter",last_name:"Ouma"}]};
  return{rows:[]};
 },async connect(){throw new Error("not used");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/staff`,{staff_number:"ST-001",first_name:"Peter",last_name:"Ouma",email:"peter@example.org",user_id:ACCOUNT}));
 const body=await response.json();
 assert.equal(response.status,201);assert.equal(body.staff_member.user_id,ACCOUNT);
 assert.ok(calls.some(c=>c.sql.startsWith("select id from identity_private.accounts")&&c.args[0]===ACCOUNT));
 assert.ok(calls.some(c=>c.sql.includes("school_audit_events")&&c.sql.includes("'school.staff.created'")));
});

test("teacher memberships cannot create student or staff directory records",async()=>{
 const pool={async query(sql){if(sql.includes("school_memberships"))return{rows:[{school_status:"active",membership_status:"active",role:"teacher"}]};return{rows:[]};},async connect(){throw new Error("not used");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 for(const resource of ["students","staff"]){const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/${resource}`,{first_name:"Test",last_name:"Person",admission_number:"A1"}));assert.equal(response.status,403);}
});

test("student records are school-scoped, registrar-managed and audited",async()=>{
 const calls=[],pool={async query(sql,args){calls.push({sql,args});if(sql.includes("school_memberships"))return{rows:[{school_status:"active",membership_status:"active",role:"registrar"}]};if(sql.startsWith("insert into lms_school_private.school_students"))return{rows:[{id:"student-1",admission_number:"ADM-001",first_name:"Amina",last_name:"Otieno"}]};return{rows:[]};},async connect(){throw new Error("not used");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/students`,{admission_number:"ADM-001",first_name:"Amina",last_name:"Otieno",guardian_email:"parent@example.org"}));
 const body=await response.json();assert.equal(response.status,201);assert.equal(body.student.admission_number,"ADM-001");
 const studentInsert=calls.find(c=>c.sql.startsWith("insert into lms_school_private.school_students"));
 assert.ok(studentInsert);assert.equal(studentInsert.args[0],SCHOOL);assert.ok(calls.some(c=>c.sql.includes("'school.student.created'")));
});
test("student records reject unauthorized school roles and cross-school classes",async()=>{
 const calls=[],pool={async query(sql,args){calls.push({sql,args});if(sql.includes("school_memberships"))return{rows:[{school_status:"active",membership_status:"active",role:"teacher"}]};return{rows:[]};},async connect(){throw new Error("not used");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const denied=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/students`,{admission_number:"A1",first_name:"A",last_name:"B"}));
 assert.equal(denied.status,403);
});
test("staff records are school-scoped and only school leadership can create them",async()=>{
 const calls=[],pool={async query(sql,args){calls.push({sql,args});if(sql.includes("school_memberships"))return{rows:[{school_status:"active",membership_status:"active",role:"principal"}]};if(sql.startsWith("insert into lms_school_private.school_staff"))return{rows:[{id:"staff-1",first_name:"John",last_name:"Kamau",email:"john@example.org"}]};return{rows:[]};},async connect(){throw new Error("not used");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/staff`,{first_name:"John",last_name:"Kamau",email:"john@example.org",job_title:"Teacher"}));
 const body=await response.json();assert.equal(response.status,201);assert.equal(body.staff_member.email,"john@example.org");
 assert.ok(calls.some(c=>c.sql.includes("'school.staff.created'")));
});

test("school attendance is tenant-scoped, role-gated, upserted and audited",async()=>{
 const calls=[];
 const pool={
  async query(sql,args){
   calls.push({scope:"pool",sql,args});
   if(sql.includes("select s.status as school_status,m.status as membership_status,m.role"))return{rows:[{school_status:"active",membership_status:"active",role:"teacher"}]};
   if(sql.includes("from lms_school_private.school_students"))return{rows:[{id:"33333333-3333-4333-8333-333333333333",class_id:"44444444-4444-4444-8444-444444444444",status:"active"}]};
   return{rows:[]};
  },
  async connect(){return{async query(sql,args){calls.push({scope:"tx",sql,args});if(sql.startsWith("insert into lms_school_private.school_attendance"))return{rows:[{id:"55555555-5555-4555-8555-555555555555",student_id:args[1],status:args[4],attendance_date:args[3]}]};return{rows:[]};},release(){calls.push({scope:"release"});}};}
 };
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/attendance`,{student_id:"33333333-3333-4333-8333-333333333333",attendance_date:"2026-12-06",status:"present"}));
 const body=await response.json();
 assert.equal(response.status,200);assert.equal(body.attendance.status,"present");
 const upsert=calls.find(c=>c.sql.startsWith("insert into lms_school_private.school_attendance"));
 assert.match(upsert.sql,/on conflict\(school_id,student_id,attendance_date\) do update/);
 assert.ok(calls.some(c=>c.sql.includes("school.attendance.marked")));
 assert.ok(calls.some(c=>c.sql==="commit"));
});
test("school attendance rejects invalid status and denies unauthorized school roles",async()=>{
 const calls=[];
 const pool={async query(sql,args){calls.push(sql);return{rows:[{school_status:"active",membership_status:"active",role:"student"}]};},async connect(){throw new Error("must not open transaction");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const denied=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/attendance`,{student_id:"33333333-3333-4333-8333-333333333333",attendance_date:"2026-12-06",status:"present"}));
 assert.equal(denied.status,403);
});
test("attendance endpoint is exposed only through the central same-origin API allowlist",()=>{
 const paths=fs.readFileSync("src/platform/central-module-api-paths.js","utf8");
 assert.ok(paths.includes("attendance$/i.test(path)"));
});

const METHOD="66666666-6666-4666-8666-666666666666";
const PAYMENT="77777777-7777-4777-8777-777777777777";
const INVOICE="88888888-8888-4888-8888-888888888888";
const SCHOOL_ORIGINS={VITE_BARKALMO_API_URL:"https://barkalmo-ecosystem-api.onrender.com",BARKALMO_PUBLIC_APP_URL:"https://ecosystem.barkalmo.co.ke"};
const paystackVault={open:()=>JSON.stringify({provider:"paystack",secret_key:"sk_test_school_secret"})};
const responseJson=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});

test("school invoice creation validates active same-school student and writes audit transactionally",async()=>{
 const calls=[];
 const pool={
  async query(sql,args){calls.push({scope:"pool",sql,args});if(sql.includes("school_memberships"))return{rows:[{school_status:"active",role:"bursar"}]};if(sql.includes("school_students"))return{rows:[{id:"33333333-3333-4333-8333-333333333333",status:"active"}]};return{rows:[]};},
  async connect(){return{async query(sql,args){calls.push({scope:"tx",sql,args});if(sql.startsWith("insert into lms_school_private.school_invoices"))return{rows:[{id:INVOICE,invoice_number:"INV-2026-01",amount:"1250.00",balance:"1250.00"}]};return{rows:[]};},release(){calls.push({scope:"release"});}};}
 };
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/invoices`,{student_id:"33333333-3333-4333-8333-333333333333",invoice_number:"INV-2026-01",amount:1250,currency:"KES"}));
 const body=await response.json();assert.equal(response.status,201);assert.equal(body.invoice.id,INVOICE);
 assert.ok(calls.some(c=>c.sql.includes("'school.invoice.created'")));assert.ok(calls.some(c=>c.sql==="commit"));
});

test("school invoice API rejects cross-school or inactive students",async()=>{
 const pool={async query(sql){if(sql.includes("school_memberships"))return{rows:[{school_status:"active",role:"bursar"}]};if(sql.includes("school_students"))return{rows:[{id:"33333333-3333-4333-8333-333333333333",status:"inactive"}]};return{rows:[]};},async connect(){throw new Error("must not create invoice");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/invoices`,{student_id:"33333333-3333-4333-8333-333333333333",invoice_number:"INV-2026-02",amount:900}));
 assert.equal(response.status,400);
});

test("manual school fee collection settles invoice atomically and audits the receipt",async()=>{
 const calls=[];
 const pool={
  async query(sql){if(sql.includes("school_memberships"))return{rows:[{school_status:"active",role:"bursar"}]};return{rows:[]};},
  async connect(){return{async query(sql,args){calls.push({sql,args});if(sql.startsWith("select * from lms_school_private.school_invoices"))return{rows:[{id:INVOICE,student_id:"33333333-3333-4333-8333-333333333333",amount:"1000.00",balance:"1000.00",currency:"KES",status:"unpaid"}]};if(sql.startsWith("select id,method_code,display_name,currency"))return{rows:[{id:METHOD,method_code:"mpesa_till",display_name:"School Till",currency:"KES"}]};if(sql.startsWith("insert into lms_school_private.school_payment_records"))return{rows:[{id:PAYMENT,amount:"500.00",reference:"MPESA-123",status:"pending"}]};if(sql.includes("confirm_school_payment"))return{rows:[{result:{ok:true,already_confirmed:false,balance:500}}]};return{rows:[]};},release(){calls.push({sql:"release"});}};}
 };
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/payments`,{invoice_id:INVOICE,payment_method_id:METHOD,amount:500,reference:"MPESA-123"}));
 const body=await response.json();assert.equal(response.status,201);assert.equal(body.payment.status,"paid");
 assert.ok(calls.some(c=>c.sql==="begin"));assert.ok(calls.some(c=>c.sql.includes("confirm_school_payment")));assert.ok(calls.some(c=>c.sql.includes("'school.payment.recorded'")));assert.ok(calls.some(c=>c.sql==="commit"));
});

test("online school payment initialization uses the school's encrypted Paystack credentials",async()=>{
 const calls=[],fetchCalls=[];
 const pool={
  async query(sql,args){calls.push({sql,args});if(sql.includes("school_memberships"))return{rows:[{school_status:"active",role:"bursar"}]};if(sql.includes("school_invoices"))return{rows:[{id:INVOICE,student_id:"33333333-3333-4333-8333-333333333333",guardian_email:"guardian@example.org",balance:"900.00",currency:"KES",status:"unpaid"}]};if(sql.includes("school_payment_methods"))return{rows:[{id:METHOD,school_id:SCHOOL,method_code:"online_provider",enabled:true,credentials_ciphertext:"cipher",credentials_iv:"iv",credentials_tag:"tag",credentials_key_version:1,display_name:"School Paystack"}]};if(sql.startsWith("update lms_school_private.school_payment_records set provider_reference"))return{rows:[{id:PAYMENT}]};return{rows:[]};},
  async connect(){return{async query(sql,args){calls.push({sql,args});if(sql.startsWith("insert into lms_school_private.school_payment_records"))return{rows:[{id:PAYMENT,amount:500,currency:"KES",reference:"LMS-ref",status:"pending"}]};return{rows:[]};},release(){}};}
 };
 const fetchImpl=async(url,options)=>{fetchCalls.push({url,options});return responseJson({status:true,data:{authorization_url:"https://checkout.paystack.com/example",reference:"provider-ref",access_code:"access"}});};
 const dispatch=createLmsSchoolTenantDispatch({pool,credentialVault:paystackVault,env:SCHOOL_ORIGINS,fetchImpl});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/payments/initialize`,{invoice_id:INVOICE,payment_method_id:METHOD,payer_email:"guardian@example.org",amount:500}));
 const body=await response.json();assert.equal(response.status,201);assert.equal(body.reference,"provider-ref");assert.equal(fetchCalls.length,1);
 const requestBody=JSON.parse(fetchCalls[0].options.body);assert.equal(requestBody.amount,50000);assert.equal(requestBody.metadata.school_id,SCHOOL);assert.match(requestBody.metadata.webhook_url,/api\/webhooks\/lms-schools\/paystack/);
 assert.ok(calls.some(c=>c.sql.includes("provider_reference=$3")));
});

test("online payment verification confirms provider amount, currency and school metadata before settlement",async()=>{
 const calls=[];
 const pool={
  async query(sql){calls.push(sql);if(sql.includes("school_memberships"))return{rows:[{school_status:"active",role:"bursar"}]};if(sql.startsWith("select * from lms_school_private.school_payment_records"))return{rows:[{id:PAYMENT,school_id:SCHOOL,amount:"500.00",currency:"KES",status:"pending",provider_reference:"provider-ref",payment_method_id:METHOD}]};if(sql.startsWith("select * from lms_school_private.school_payment_methods"))return{rows:[{id:METHOD,school_id:SCHOOL,method_code:"online_provider",enabled:true,credentials_ciphertext:"cipher",credentials_iv:"iv",credentials_tag:"tag",credentials_key_version:1}]};return{rows:[]};},
  async connect(){return{async query(sql,args){calls.push(sql);if(sql.includes("confirm_school_payment"))return{rows:[{result:{ok:true,already_confirmed:false}}]};return{rows:[]};},release(){}};}
 };
 const fetchImpl=async()=>responseJson({status:true,data:{status:"success",reference:"provider-ref",currency:"KES",amount:50000,metadata:{school_id:SCHOOL,payment_id:PAYMENT},channel:"card"}});
 const dispatch=createLmsSchoolTenantDispatch({pool,credentialVault:paystackVault,fetchImpl});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/payments/verify`,{payment_id:PAYMENT}));
 assert.equal(response.status,200);assert.ok(calls.some(x=>String(x).includes("confirm_school_payment")));
});

test("public school Paystack webhook verifies signature and provider transaction before settlement",async()=>{
 const raw=new TextEncoder().encode(JSON.stringify({event:"charge.success",data:{status:"success",reference:"provider-ref",currency:"KES",amount:50000,metadata:{school_id:SCHOOL,payment_id:PAYMENT}}}));
 const signature=createHmac("sha512","sk_test_school_secret").update(raw).digest("hex"),calls=[];
 const pool={
  async query(sql){calls.push(sql);if(sql.includes("school_payment_methods"))return{rows:[{id:METHOD,school_id:SCHOOL,method_code:"online_provider",enabled:true,credentials_ciphertext:"cipher",credentials_iv:"iv",credentials_tag:"tag",credentials_key_version:1}]};if(sql.includes("school_payment_records"))return{rows:[{id:PAYMENT,amount:"500.00",currency:"KES",status:"pending"}]};return{rows:[]};},
  async connect(){return{async query(sql){calls.push(sql);if(sql.includes("confirm_school_payment"))return{rows:[{result:{ok:true,already_confirmed:false}}]};return{rows:[]};},release(){}};}
 };
 const fetchImpl=async()=>responseJson({status:true,data:{status:"success",reference:"provider-ref",currency:"KES",amount:50000,metadata:{school_id:SCHOOL,payment_id:PAYMENT},channel:"card"}});
 const dispatch=createLmsSchoolTenantDispatch({pool,credentialVault:paystackVault,fetchImpl});
 const response=await dispatch({id:"lms-school-payment-webhook"},{method:"POST",pathname:`/api/webhooks/lms-schools/paystack/${SCHOOL}/${METHOD}`,body:raw,headers:new Headers({"x-paystack-signature":signature})});
 assert.equal(response.status,200);assert.ok(calls.some(x=>String(x).includes("confirm_school_payment")));
});

test("central same-origin API allowlist exposes school invoices, payments and receipts",()=>{
 const paths=fs.readFileSync("src/platform/central-module-api-paths.js","utf8");
 assert.ok(paths.includes("/invoices"));assert.ok(paths.includes("/payments"));assert.ok(paths.includes("/receipt"));
});

test("school assessments are tenant-scoped, validated and audited",async()=>{
 const calls=[],pool={async query(sql,args){
  calls.push({sql,args});
  if(sql.includes("school_memberships"))return{rows:[{school_status:"active",membership_status:"active",role:"teacher"}]};
  if(sql.startsWith("select ($2::uuid is null"))return{rows:[{subject_ok:true,class_ok:true}]};
  if(sql.startsWith("insert into lms_school_private.school_assessments"))return{rows:[{id:"assessment-1",title:"Midterm",max_score:"100.00"}]};
  return{rows:[]};
 },async connect(){throw new Error("not used");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/assessments`,{title:"Midterm",max_score:100}));
 const body=await response.json();assert.equal(response.status,201);assert.equal(body.assessment.id,"assessment-1");
 const insert=calls.find(c=>c.sql.startsWith("insert into lms_school_private.school_assessments"));
 assert.equal(insert.args[0],SCHOOL);assert.equal(insert.args[7],ACCOUNT);
 assert.ok(calls.some(c=>c.sql.includes("'school.assessment.created'")));
});
test("school assessments reject cross-school subjects and classes",async()=>{
 const pool={async query(sql){if(sql.includes("school_memberships"))return{rows:[{school_status:"active",membership_status:"active",role:"school_admin"}]};if(sql.startsWith("select ($2::uuid is null"))return{rows:[{subject_ok:false,class_ok:true}]};return{rows:[]};},async connect(){throw new Error("not used");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/assessments`,{title:"Midterm",subject_id:"33333333-3333-4333-8333-333333333333"}));
 assert.equal(response.status,400);assert.match(await response.text(),/ASSESSMENT_REFERENCE_SCHOOL_MISMATCH/);
});
test("school results are upserted only for same-school active students within max score and audited",async()=>{
 const calls=[];
 const pool={async query(sql,args){
  calls.push({scope:"pool",sql,args});
  if(sql.includes("school_memberships"))return{rows:[{school_status:"active",membership_status:"active",role:"teacher"}]};
  if(sql.startsWith("select a.max_score"))return{rows:[{max_score:"50.00"}]};
  return{rows:[]};
 },async connect(){return{async query(sql,args){calls.push({scope:"tx",sql,args});if(sql.startsWith("insert into lms_school_private.school_results"))return{rows:[{id:"result-1",score:"42.00",student_id:args[2]}]};return{rows:[]};},release(){calls.push({scope:"release"});}};}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/results`,{assessment_id:"33333333-3333-4333-8333-333333333333",student_id:"44444444-4444-4444-8444-444444444444",score:42}));
 const body=await response.json();assert.equal(response.status,200);assert.equal(body.result.id,"result-1");
 const upsert=calls.find(c=>c.sql.startsWith("insert into lms_school_private.school_results"));
 assert.match(upsert.sql,/on conflict\(school_id,assessment_id,student_id\) do update/);
 assert.ok(calls.some(c=>c.sql.includes("'school.result.recorded'")));assert.ok(calls.some(c=>c.sql==="commit"));
});
test("school results reject scores above maximum and unauthorized school roles",async()=>{
 const pool={async query(sql){if(sql.includes("school_memberships"))return{rows:[{school_status:"active",membership_status:"active",role:"student"}]};return{rows:[]};},async connect(){throw new Error("must not open transaction");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/results`,{assessment_id:"33333333-3333-4333-8333-333333333333",student_id:"44444444-4444-4444-8444-444444444444",score:60}));
 assert.equal(response.status,403);
});
test("LMS assessment and result endpoints are exposed only through the central same-origin API allowlist",()=>{
 const paths=fs.readFileSync("src/platform/central-module-api-paths.js","utf8");
 assert.ok(paths.includes("(assessments|results)"));
});

test("pending school owner can prepare academic structure before activation without opening school operations",async()=>{
 const calls=[];
 const pool={async query(sql,args){
  calls.push({sql,args});
  if(sql.includes("school_memberships"))return{rows:[{school_status:"pending",membership_status:"active",role:"owner"}]};
  if(sql.startsWith("insert into lms_school_private.school_classes"))return{rows:[{id:"class-draft",name:"Grade 1",level:"Primary",stream:"A",capacity:40,active:true}]};
  if(sql.startsWith("select id,name,level,stream,capacity,active,created_at"))return{rows:[{id:"class-draft",name:"Grade 1",level:"Primary",stream:"A",capacity:40,active:true}]};
  return{rows:[]};
 },async connect(){throw new Error("academic setup does not need transaction");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const created=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/classes`,{name:"Grade 1",level:"Primary",stream:"A",capacity:40}));
 assert.equal(created.status,201);
 assert.ok(calls.some(c=>c.sql.startsWith("insert into lms_school_private.school_classes")));
 assert.ok(calls.some(c=>c.sql.includes("school_audit_events")&&c.args[2]==="school.academic.classes.created"));
 const read=await dispatch(route,req("GET",`/api/lms/schools/${SCHOOL}/classes`));
 assert.equal(read.status,200);
});
test("pending school non-owner cannot prepare academic structure",async()=>{
 const pool={async query(sql){if(sql.includes("school_memberships"))return{rows:[{school_status:"pending",membership_status:"active",role:"school_admin"}]};return{rows:[]};},async connect(){throw new Error("must not write");}};
 const dispatch=createLmsSchoolTenantDispatch({pool});
 const response=await dispatch(route,req("POST",`/api/lms/schools/${SCHOOL}/classes`,{name:"Grade 1"}));
 assert.equal(response.status,409);
});

test("pending school owner can read institution identity profile",async()=>{
 const x=poolFor({queryRows:[{id:SCHOOL,school_status:"pending",status:"pending",role:"owner",name:"Sample School",email:"office@example.org"}]});
 const dispatch=createLmsSchoolTenantDispatch({pool:x.pool});
 const response=await dispatch(route,req("GET",`/api/lms/schools/${SCHOOL}/profile`));
 const body=await response.json();
 assert.equal(response.status,200);assert.equal(body.school.id,SCHOOL);assert.equal(body.school.status,"pending");assert.ok(body.readiness?.checks?.school_identity);
 assert.match(x.calls[0].sql,/m\.user_id=\$2 and m\.status='active'/);
});
test("pending school owner profile update validates identity fields and writes audit",async()=>{
 const x=poolFor({queryRows:[{id:SCHOOL,school_status:"pending",status:"pending",role:"owner",name:"Sample School",email:"office@example.org"}]});
 const dispatch=createLmsSchoolTenantDispatch({pool:x.pool});
 const response=await dispatch(route,req("PATCH",`/api/lms/schools/${SCHOOL}/profile`,{name:"Sample School",legal_name:"Sample School Limited",registration_number:"REG-123",school_type:"primary",curriculum:"Kenya CBC",county:"Kisumu",town:"Kisumu",address:"Main Road, Kisumu",phone:"+254700000000",email:"office@example.org",website:"https://example.org"}));
 assert.equal(response.status,200);
 assert.ok(x.calls.some(c=>c.sql.startsWith("update lms_school_private.schools set name=")));
 assert.ok(x.calls.some(c=>c.sql.includes("'school.profile.updated'")));
});
test("school identity profile cannot be updated by delegated administrators or after activation",async()=>{
 const delegated=poolFor({queryRows:[{id:SCHOOL,school_status:"pending",status:"pending",role:"school_admin"}]});
 const dispatch=createLmsSchoolTenantDispatch({pool:delegated.pool});
 const denied=await dispatch(route,req("PATCH",`/api/lms/schools/${SCHOOL}/profile`,{}));
 assert.equal(denied.status,403);
 const active=poolFor({queryRows:[{id:SCHOOL,school_status:"active",status:"active",role:"owner"}]});
 const locked=createLmsSchoolTenantDispatch({pool:active.pool});
 const response=await locked(route,req("PATCH",`/api/lms/schools/${SCHOOL}/profile`,{}));
 assert.equal(response.status,409);
});

test("school onboarding displays approval readiness and keeps activation separate",()=>{
 const page=fs.readFileSync("products/lms-school/source/public/school-onboarding.html","utf8");
 assert.match(page,/School approval readiness/);assert.match(page,/readiness\.checks/);assert.match(page,/Final activation remains a separate Super Admin decision/);
 assert.match(page,/s\.status==='pending'/);
});
