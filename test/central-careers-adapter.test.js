import test from "node:test";
import assert from "node:assert/strict";
import {createCentralCareersDispatcher} from "../src/careers/central-careers-adapter.js";
const id="123e4567-e89b-42d3-a456-426614174000";
const request=(overrides={})=>({method:"GET",pathname:"/api/careers/me/profile",identity:{subject:id},body:new Uint8Array(),...overrides});
test("central Careers adapter requires the shared transaction-capable pool",()=>{assert.throws(()=>createCentralCareersDispatcher(),/transaction-capable/);});
test("central Careers adapter refuses requests without a verified UUID subject",async()=>{const dispatch=createCentralCareersDispatcher({pool:{query:async()=>({rows:[]}),connect:async()=>({})}});const response=await dispatch({id:"careers-candidate-api"},request({identity:null}));assert.equal(response.status,401);});
test("central Careers profile endpoint returns an empty private profile for a new candidate",async()=>{const pool={query:async(sql)=>{assert.match(sql,/careers_private\.candidate_profiles/);return {rows:[]};},connect:async()=>({})};const dispatch=createCentralCareersDispatcher({pool});const response=await dispatch({id:"careers-candidate-api"},request());assert.equal(response.status,200);assert.deepEqual(await response.json(),{data:{profile:{},version:0,updatedAt:null}});});
test("central Careers adapter rejects unsupported profile fields",async()=>{const pool={query:async()=>({rows:[{profile:{},version:0}]}),connect:async()=>({})};const dispatch=createCentralCareersDispatcher({pool});const response=await dispatch({id:"careers-candidate-api"},request({method:"PATCH",pathname:"/api/careers/me/profile",body:new TextEncoder().encode(JSON.stringify({expectedVersion:0,patch:{admin:true}}))}));assert.equal(response.status,400);});

test("public Careers vacancy route does not require a user session",async()=>{const pool={query:async()=>({rows:[{id:"vacancy-1",title:"Analyst"}]}),connect:async()=>({})};const dispatch=createCentralCareersDispatcher({pool});const response=await dispatch({id:"careers-public-vacancies"},{method:"GET",pathname:"/api/public/careers/vacancies",body:new Uint8Array()});assert.equal(response.status,200);assert.deepEqual(await response.json(),{data:[{id:"vacancy-1",title:"Analyst"}]});});

test("interview lifecycle rejects unsupported actions before opening a transaction",async()=>{
 let connected=false;
 const pool={query:async()=>({rows:[]}),connect:async()=>{connected=true;return {query:async()=>({rows:[]}),release(){}}}};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-admin-api"},request({method:"PATCH",pathname:"/api/admin/careers/interviews/"+id,body:new TextEncoder().encode(JSON.stringify({action:"delete",expectedUpdatedAt:new Date().toISOString()}))}));
 assert.equal(response.status,400);assert.equal(connected,false);
});
test("candidate feedback requires an explicit publish decision",async()=>{
 let queried=false;
 const pool={query:async()=>{queried=true;return {rows:[]}},connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-admin-api"},request({method:"POST",pathname:"/api/admin/careers/applications/"+id+"/feedback",body:new TextEncoder().encode(JSON.stringify({feedback:"Useful feedback"}))}));
 assert.equal(response.status,400);assert.equal(queried,false);
});

test("assessment assignment validates required content before database access",async()=>{
 let queried=false,connected=false;
 const pool={query:async()=>{queried=true;return {rows:[]}},connect:async()=>{connected=true;return {query:async()=>({rows:[]}),release(){}}}};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-admin-api"},request({method:"POST",pathname:"/api/admin/careers/applications/"+id+"/assessments",body:new TextEncoder().encode(JSON.stringify({title:"",instructions:"",dueAt:"not-a-date"}))}));
 assert.equal(response.status,400);assert.equal(queried,false);assert.equal(connected,false);
});
test("candidate assessment submission rejects empty or oversized text before opening a transaction",async()=>{
 let connected=false;
 const pool={query:async()=>({rows:[]}),connect:async()=>{connected=true;return {query:async()=>({rows:[]}),release(){}}}};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-candidate-api"},request({method:"POST",pathname:"/api/careers/assessments/"+id+"/submission",body:new TextEncoder().encode(JSON.stringify({responseText:"   "}))}));
 assert.equal(response.status,400);assert.equal(connected,false);
});

test("employment offer validation rejects invalid currency and expiry before opening a transaction",async()=>{
 let connected=false;
 const pool={query:async()=>({rows:[]}),connect:async()=>{connected=true;return {query:async()=>({rows:[]}),release(){}}}};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-admin-api"},request({method:"POST",pathname:"/api/admin/careers/applications/"+id+"/offer",body:new TextEncoder().encode(JSON.stringify({expiresAt:"yesterday",currency:"XXX"}))}));
 assert.equal(response.status,400);assert.equal(connected,false);
});
test("candidate offer response accepts only an explicit accept or decline choice",async()=>{
 let connected=false;
 const pool={query:async()=>({rows:[]}),connect:async()=>{connected=true;return {query:async()=>({rows:[]}),release(){}}}};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-candidate-api"},request({method:"POST",pathname:"/api/careers/offers/"+id+"/respond",body:new TextEncoder().encode(JSON.stringify({response:"maybe"}))}));
 assert.equal(response.status,400);assert.equal(connected,false);
});

test("HR handoff routing is not exposed through the Careers recruiter API",async()=>{
 const pool={query:async()=>({rows:[]}),connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-admin-api"},request({method:"PATCH",pathname:"/api/admin/careers/hire-handoffs/"+id+"/route",identity:{subject:id},body:new TextEncoder().encode(JSON.stringify({departmentId:id}))}));
 assert.equal(response.status,404);
});
test("HR handoff queue is exposed only through the recruiter administration route",async()=>{
 let sql="";
 const pool={query:async(value)=>{sql=value;return {rows:[]}},connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-admin-api"},request({method:"GET",pathname:"/api/admin/careers/hire-handoffs",identity:{subject:id}}));
 assert.equal(response.status,200);assert.match(sql,/careers_private\.hire_handoffs/);
});

function featureFixture(mode="free"){
 const statements=[];
 const client={query:async(sql,values=[])=>{statements.push({sql,values});if(sql.includes("select id,status,is_featured"))return {rowCount:1,rows:[{id:id,status:"published",is_featured:false}]};if(sql.includes("select pricing_mode,amount,currency,active"))return {rowCount:1,rows:[{pricing_mode:mode,amount:mode==="fixed"?500:null,currency:"KES",active:true}]};if(sql.includes("update careers_private.vacancies set is_featured"))return {rowCount:1,rows:[{id,title:"Analyst",status:"published",featured:true,featuredUntil:null,version:2}]};return {rowCount:1,rows:[]};},release(){}};
 return {statements,pool:{query:async()=>({rowCount:0,rows:[]}),connect:async()=>client}};
}
const featureRequest=(action,body={reason:"Recruiter requested featured placement"})=>request({method:"POST",pathname:"/api/admin/careers/vacancies/"+id+"/"+action,body:new TextEncoder().encode(JSON.stringify(body))});
test("featured vacancy promotion is allowed only when central pricing is explicitly free and is audited",async()=>{
 const {pool,statements}=featureFixture("free"),dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-admin-api"},featureRequest("feature"));
 assert.equal(response.status,200);
 assert.ok(statements.some(x=>x.sql.includes("insert into careers_private.vacancy_feature_events")));
 assert.ok(statements.some(x=>x.sql==="commit"));
});
test("featured vacancy promotion fails closed when pricing is unset",async()=>{
 const {pool,statements}=featureFixture("unset"),dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-admin-api"},featureRequest("feature"));
 assert.equal(response.status,409);assert.equal((await response.json()).error.code,"FEATURED_VACANCY_PRICING_NOT_CONFIGURED");
 assert.ok(statements.some(x=>x.sql==="rollback"));assert.equal(statements.some(x=>x.sql.includes("update careers_private.vacancies set is_featured")),false);
});
test("featured vacancy promotion does not bypass fixed-price checkout",async()=>{
 const {pool,statements}=featureFixture("fixed"),dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-admin-api"},featureRequest("feature"));
 assert.equal(response.status,402);assert.equal((await response.json()).error.code,"FEATURED_VACANCY_PAYMENT_REQUIRED");
 assert.equal(statements.some(x=>x.sql.includes("update careers_private.vacancies set is_featured")),false);
});

test("candidate vacancy matching returns explainable evidence for general vacancy requirements",async()=>{
 const pool={query:async(sql)=>{
  if(sql.includes("select profile from careers_private.candidate_profiles"))return {rows:[{profile:{education:"BSc",skills:["SQL"],hobbies:["Python"]}}]};
  if(sql.includes("select id,title,department,employment_type,location,description,requirements,closing_at"))return {rows:[{id:"v1",title:"Analyst",requirements:{items:["SQL","BSc","Python"]}}]};
  return {rows:[]};
 },connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-candidate-api"},request({pathname:"/api/careers/me/matches"}));
 assert.equal(response.status,200);const [match]=(await response.json()).data;
 assert.equal(match.percentage,67);assert.equal(match.matchedEvidence.length,2);assert.deepEqual(match.gaps.map(x=>x.criterion),["Python"]);assert.match(match.scoringNote,/not a hiring decision/i);
});
test("candidate CV upload route delegates to the shared private file service",async()=>{
 let received;
 const cvService={async createUpload(input){received=input;return {fileId:"cv1",uploadUrl:"https://storage.example/upload"};}};
 const pool={query:async()=>({rows:[]}),connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool,cvService});
 const response=await dispatch({id:"careers-candidate-api"},request({method:"POST",pathname:"/api/careers/me/cv/upload-url",body:new TextEncoder().encode(JSON.stringify({fileName:"cv.pdf",contentType:"application/pdf",sizeBytes:1024,consent:true}))}));
 assert.equal(response.status,201);assert.equal(received.ownerId,id);assert.equal((await response.json()).data.fileId,"cv1");
});

test("new applications queue candidate and recruiter notifications through the shared outbox",async()=>{
 const statements=[];
 const client={async query(sql,values=[]){statements.push({sql,values});
  if(sql.includes("select profile from careers_private.candidate_profiles"))return {rows:[{profile:{personal:{fullName:"Candidate",email:"candidate@example.com"},education:"BSc",professional:{summary:"Analyst"},experience:"2 years",skills:["SQL"]}}],rowCount:1};
  if(sql.includes("select id from careers_private.vacancies"))return {rows:[{id:"v1",status:"published",closing_at:"2099-12-31T00:00:00.000Z"}],rowCount:1};
  if(sql.includes("insert into careers_private.applications"))return {rows:[{id:"app1",stage:"submitted",version:1,submitted_at:new Date()}],rowCount:1};
  if(sql.includes("select u.email"))return {rows:[{email:"candidate@example.com",display_name:"Candidate"}],rowCount:1};
  if(sql.includes("select distinct a.id as account_id"))return {rows:[{account_id:"recruiter-1",email:"recruiter@example.com"}],rowCount:1};
  return {rows:[],rowCount:1};
 },release(){}};
 const pool={query:async()=>({rows:[]}),connect:async()=>client};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-candidate-api"},request({method:"POST",pathname:"/api/careers/applications",body:new TextEncoder().encode(JSON.stringify({vacancyId:"v1",answers:{}}))}));
 assert.equal(response.status,201);
 const notifications=statements.filter(x=>x.sql.includes("insert into careers_private.notification_outbox"));
 assert.equal(notifications.length,2);
 assert.ok(notifications.some(x=>x.values[3]==="candidate@example.com"));
 const recruiterNotice=notifications.find(x=>x.values[3]==="recruiter@example.com");assert.ok(recruiterNotice);assert.match(recruiterNotice.sql,/workspace_path/);assert.match(recruiterNotice.sql,/careers\/recruiter/);
 assert.ok(statements.some(x=>x.sql==="commit"));
});

test("manual free-text vacancy creation is rejected in favour of the HR position catalogue",async()=>{
 const pool={query:async()=>({rows:[]}),connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-admin-api"},request({method:"POST",pathname:"/api/admin/careers/vacancies",identity:{subject:id},body:new TextEncoder().encode(JSON.stringify({title:"Analyst",department:"Data",description:"Role",requirements:{}}))}));
 assert.equal(response.status,409);assert.equal((await response.json()).error.code,"HR_POSITION_REQUIRED");
});
test("linked vacancies cannot be published before HR approves the requisition",async()=>{
 let statement="";
 const pool={query:async(sql)=>{statement=sql;return {rows:[],rowCount:0};},connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-admin-api"},request({method:"POST",pathname:"/api/admin/careers/vacancies/"+id+"/publish",identity:{subject:id},body:new TextEncoder().encode(JSON.stringify({closingAt:"2099-01-01T00:00:00.000Z"}))}));
 assert.equal(response.status,409);assert.match(statement,/workforce_approved_at is not null/);
});

test("legacy public Careers jobs list and detail routes map to the central vacancy repository",async()=>{
 const pool={query:async(sql,values)=>({rows:[{id:id,title:"Analyst",employment_type:"Full time",closing_at:"2099-12-31T00:00:00.000Z",requirements:{items:["SQL","Statistics"]},created_at:"2026-12-01T00:00:00.000Z"}].filter(row=>!values?.[0]||row.id===values[0])}),connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool});
 const list=await dispatch({id:"careers-public-jobs-compat"},{method:"GET",pathname:"/api/jobs",body:new Uint8Array()});
 assert.equal(list.status,200);const payload=await list.json();assert.equal(payload.jobs[0].qualifications.length,2);assert.equal(payload.jobs[0].deadline,"2099-12-31T00:00:00.000Z");
 const detail=await dispatch({id:"careers-public-jobs-compat"},{method:"GET",pathname:"/api/jobs/"+id,body:new Uint8Array()});
 assert.equal(detail.status,200);assert.equal((await detail.json()).job.id,id);
 const missing=await dispatch({id:"careers-public-jobs-compat"},{method:"GET",pathname:"/api/jobs/123e4567-e89b-42d3-a456-426614174001",body:new Uint8Array()});
 assert.equal(missing.status,404);
});
