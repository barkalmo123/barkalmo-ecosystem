import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createCentralCareersDispatcher} from "../src/careers/central-careers-adapter.js";
const accountId="123e4567-e89b-42d3-a456-426614174000";
const threadId="223e4567-e89b-42d3-a456-426614174000";
const rowId="323e4567-e89b-42d3-a456-426614174000";
const request=(overrides={})=>({method:"GET",pathname:"/",identity:{subject:accountId},body:new Uint8Array(),search:"",...overrides});
const json=value=>new TextEncoder().encode(JSON.stringify(value));

test("candidate can create a secure central Careers message thread",async()=>{
 let insertSql="",values;
 const pool={query:async(q,v)=>{if(q.startsWith("select distinct a.id"))return {rows:[],rowCount:0};if(q.startsWith("insert into careers_private.messages")){insertSql=q;values=v;return {rows:[{id:rowId,threadId,subject:"Application question",body:"Could you clarify the role?",senderRole:"candidate"}],rowCount:1};}return {rows:[],rowCount:0};},connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-candidate-api"},request({method:"POST",pathname:"/api/careers/me/messages",body:json({subject:"Application question",body:"Could you clarify the role?"})}));
 assert.equal(response.status,201);assert.match(insertSql,/insert into careers_private\.messages/);assert.equal(values[1],accountId);
});

test("recruiter replies stay in the same message thread and queue a candidate notification",async()=>{
 const statements=[];
 const pool={query:async(q,v)=>{statements.push({q,v});if(q.startsWith("select candidate_account_id"))return {rows:[{candidate_account_id:accountId,application_id:null,subject:"Application question"}],rowCount:1};if(q.startsWith("insert into careers_private.messages"))return {rows:[{id:rowId,threadId,subject:"Application question",body:"Thanks for contacting us.",senderRole:"recruiter"}],rowCount:1};if(q.startsWith("select email from identity_private.accounts"))return {rows:[{email:"candidate@example.com"}],rowCount:1};return {rows:[],rowCount:1};},connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-admin-api"},request({method:"POST",pathname:"/api/admin/careers/messages/"+threadId+"/reply",body:json({body:"Thanks for contacting us."})}));
 assert.equal(response.status,201);assert.ok(statements.some(x=>x.q.includes("'recruiter_message'")&&x.q.includes("workspace_path")&&x.q.includes("/digital/careers/")));assert.equal(statements[1].v[0],threadId);
});

test("candidate certificate verification is tied to the signed-in Academy learner",async()=>{
 const statements=[];
 const profile={personal:{fullName:"Candidate"},certifications:[]};
 const pool={query:async(q,v)=>{statements.push({q,v});if(q.startsWith("select c.certificate_number"))return {rows:[{certificateNumber:"BA-2026-001",issuedAt:"2026-10-01T00:00:00.000Z",courseName:"Data Analytics"}],rowCount:1};if(q.startsWith("select profile,version"))return {rows:[{profile,version:2}],rowCount:1};if(q.startsWith("update careers_private.candidate_profiles"))return {rows:[{profile:JSON.parse(v[1]),version:3}],rowCount:1};return {rows:[],rowCount:1};},connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-candidate-api"},request({method:"POST",pathname:"/api/careers/me/certificates/verify",body:json({certificateNumber:"ba-2026-001",expectedVersion:2})}));
 const payload=await response.json();
 assert.equal(response.status,200);assert.equal(payload.data.status,"verified");assert.equal(payload.data.profile.certifications[0].source,"barkalmo_academy");
 assert.deepEqual(statements[0].v,["BA-2026-001",accountId]);
});

test("recruiter CV access is restricted to the applicant's latest scanned-clean document",async()=>{
 const calls=[];
 const cvService={list:async({ownerId})=>{calls.push(ownerId);return [{id:rowId,status:"scanned_clean"}];},createReadUrl:async({ownerId,fileId})=>({url:"https://private.example/read/"+fileId,ownerId})};
 const pool={query:async(q,v)=>{assert.match(q,/select applicant_id from careers_private\.applications/);return {rows:[{applicant_id:accountId}],rowCount:1};},connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool,cvService});
 const response=await dispatch({id:"careers-admin-api"},request({method:"GET",pathname:"/api/admin/careers/applications/"+threadId+"/cv"}));
 const payload=await response.json();
 assert.equal(response.status,200);assert.equal(payload.data.ownerId,accountId);assert.deepEqual(calls,[accountId]);
});

test("Careers migration supports null-application messages and the new workspace path",()=>{
 const migration=readFileSync(new URL("../supabase/migrations/20261217170000_careers_public_updates_and_job_alerts.sql",import.meta.url),"utf8");
 assert.match(migration,/application_id drop not null/);
 assert.match(migration,/candidate_message/);
 assert.match(migration,/recruiter_message/);
 assert.match(migration,/create table if not exists careers_private\.application_review_votes/);
 assert.match(migration,/workspace_path in \([^)]*\/digital\/careers\/[^)]*\)/);
});

test("recruiter panel votes are recorded once per reviewer and application",async()=>{
 let insertSql="";
 const pool={query:async(q,v)=>{if(q.startsWith("select id from careers_private.applications"))return {rows:[{id:threadId}],rowCount:1};if(q.startsWith("insert into careers_private.application_review_votes")){insertSql=q;return {rows:[{vote:"support",note:"Strong role match."}],rowCount:1};}return {rows:[],rowCount:0};},connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-admin-api"},request({method:"POST",pathname:"/api/admin/careers/applications/"+threadId+"/vote",body:json({vote:"support",note:"Strong role match."})}));
 const payload=await response.json();
 assert.equal(response.status,200);assert.equal(payload.data.vote,"support");assert.match(insertSql,/on conflict\(application_id,reviewer_account_id\) do update/);
});

test("recruiter certificate register lists only Academy-verified candidate credentials",async()=>{
 let sql="";
 const pool={query:async(q)=>{sql=q;return {rows:[{candidateEmail:"candidate@example.com",courseName:"Data Analytics",certificateNumber:"BA-2026-001"}],rowCount:1};},connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-admin-api"},request({method:"GET",pathname:"/api/admin/careers/certificates"}));
 const payload=await response.json();
 assert.equal(response.status,200);assert.equal(payload.data[0].certificateNumber,"BA-2026-001");assert.match(sql,/jsonb_array_elements/);
});

