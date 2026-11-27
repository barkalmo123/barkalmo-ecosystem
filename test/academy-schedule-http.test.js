import test from "node:test";
import assert from "node:assert/strict";
import {createAcademyScheduleDispatch} from "../src/academy/academy-schedule-http.js";
const actor="11111111-1111-4111-8111-111111111111",courseId="22222222-2222-4222-8222-222222222222";
function req(path,method="GET",body,identity={subject:actor}){return {identity,pathname:path,method,body:body===undefined?undefined:new TextEncoder().encode(JSON.stringify(body))}}
function setup({caps=["academy:tutor:workspace"],query}={}){const calls=[];const pool={query:async(sql,values=[])=>{calls.push({sql,values});return query?query(sql,values):{rowCount:0,rows:[]}},connect:async()=>({query:async()=>({rowCount:0,rows:[]}),release(){}})};return {dispatch:createAcademyScheduleDispatch({pool,resolveAccess:async()=>({capabilities:caps})}),calls}}
test("public certificate verification is read-only and does not require a learner session",async()=>{const {dispatch,calls}=setup({query:async()=>({rowCount:1,rows:[{certificateNumber:"BKA-2026-ABCDEF123456",valid:true}]})});const r=await dispatch({id:"academy-certificate-verify"},req("/api/public/academy/certificates/verify/BKA-2026-ABCDEF123456","GET",undefined,null));assert.equal(r.status,200);assert.match(calls[0].sql,/identity_private\.accounts/);});
test("tutor scheduling requires the tutor or Academy administrator capability",async()=>{const {dispatch,calls}=setup({caps:[]});const r=await dispatch({id:"academy-tutor-sessions"},req("/api/tutor/academy/course-sessions/course/data-analysis"));assert.equal(r.status,403);assert.equal(calls.length,0)});
test("assigned tutor can create a valid course session",async()=>{const session={id:"33333333-3333-4333-8333-333333333333",title:"Live class",status:"scheduled"};const {dispatch,calls}=setup({query:async(sql)=>{if(sql.includes("select id,tutor_account_id"))return {rowCount:1,rows:[{id:courseId,tutor_account_id:actor}]};if(sql.includes("insert into academy_private.course_sessions"))return {rowCount:1,rows:[session]};return {rowCount:0,rows:[]}}});const r=await dispatch({id:"academy-tutor-sessions"},req("/api/tutor/academy/course-sessions/course/data-analysis","POST",{title:"Live class",startsAt:"2026-11-28T10:00:00+03:00",endsAt:"2026-11-28T11:00:00+03:00",deliveryMode:"online",timezone:"Africa/Nairobi"}));assert.equal(r.status,201);assert.equal((await r.json()).data.id,session.id);assert.ok(calls.some(x=>x.sql.includes("insert into academy_private.course_sessions")))});
test("learner attendance and schedule APIs require an authenticated account",async()=>{const {dispatch}=setup();const r=await dispatch({id:"academy-learner-attendance"},req("/api/academy/attendance","GET",undefined,null));assert.equal(r.status,401)});

function completionHarness({revokedAt=null,certificateNumber="BKA-2026-ABCDEF123456",caps=[]}={}){
 const log=[];
 const client={query:async(sql,values=[])=>{log.push(sql);
  if(sql==="begin"||sql==="commit"||sql==="rollback")return {rowCount:0,rows:[]};
  if(sql.includes("select e.id,e.status,c.id as course_id"))return {rowCount:1,rows:[{id:"44444444-4444-4444-8444-444444444444",status:"active",course_id:courseId}]};
  if(sql.includes("select id,status from academy_private.enrollments"))return {rowCount:1,rows:[{id:"44444444-4444-4444-8444-444444444444",status:"active"}]};
  if(sql.includes("from academy_private.assessments x"))return {rowCount:1,rows:[{total:1,passed:1}]};
  if(sql.includes("from academy_private.lessons l"))return {rowCount:1,rows:[{total:2,completed:2}]};
  if(sql.includes("select certificate_number as"))return {rowCount:1,rows:[{certificateNumber,issuedAt:"2026-11-27T00:00:00Z",revokedAt}]};
  return {rowCount:1,rows:[]};
 },release(){}};
 const pool={query:async()=>({rowCount:0,rows:[]}),connect:async()=>client};
 return {dispatch:createAcademyScheduleDispatch({pool,resolveAccess:async()=>({capabilities:caps})}),log};
}
test("learner cannot reissue or restore a revoked certificate",async()=>{
 const {dispatch,log}=completionHarness({revokedAt:"2026-11-26T00:00:00Z"});
 const r=await dispatch({id:"academy-learner-completion"},req("/api/academy/completion/course/data-analysis","POST",{}));
 assert.equal(r.status,409);assert.match((await r.json()).error.code,/CERTIFICATE_REVOKED/);assert.ok(log.includes("rollback"));assert.ok(!log.includes("commit"));
});
test("repeat completion request returns the existing valid certificate without reissuing it",async()=>{
 const {dispatch,log}=completionHarness();
 const r=await dispatch({id:"academy-learner-completion"},req("/api/academy/completion/course/data-analysis","POST",{}));
 const j=await r.json();assert.equal(r.status,200);assert.equal(j.data.certificateNumber,"BKA-2026-ABCDEF123456");assert.match(j.message,/already certified/);assert.ok(log.includes("commit"));assert.ok(!log.some(x=>x.includes("insert into academy_private.certificates")));
});

test("administrator completion override cannot restore a revoked certificate",async()=>{
 const {dispatch,log}=completionHarness({revokedAt:"2026-11-26T00:00:00Z",caps:["admin:academy:courses:manage"]});
 const enrollment="44444444-4444-4444-8444-444444444444";
 const r=await dispatch({id:"academy-admin-completion-override"},req("/api/admin/academy/enrollments/"+enrollment+"/completion-override","POST",{note:"Verified supporting completion records."}));
 assert.equal(r.status,409);assert.match((await r.json()).error.code,/CERTIFICATE_REVOKED/);assert.ok(log.includes("rollback"));assert.ok(!log.includes("commit"));
});

test("certificate administration candidate list includes certificate IDs and requires learner-read access",async()=>{
 const certificateId="33333333-3333-4333-8333-333333333333";
 const {dispatch,calls}=setup({caps:["admin:academy:courses:manage","admin:academy:learners:read"],query:async(sql)=>sql.includes("from academy_private.enrollments e")?{rowCount:1,rows:[{certificateId,certificateNumber:"BKA-2026-ABCDEF123456"}]}:{rowCount:0,rows:[]}});
 const r=await dispatch({id:"academy-admin-completion-candidates"},req("/api/admin/academy/completion-candidates"));
 const j=await r.json();assert.equal(r.status,200);assert.equal(j.data[0].certificateId,certificateId);assert.ok(calls[0].sql.includes('x.id as "certificateId"'));assert.ok(calls[0].sql.includes("academy_private.certificate_events"));assert.ok(calls[0].sql.includes('revoker.display_name as "certificateRevokedBy"'));
});
test("certificate administration candidate list rejects accounts without learner-read access",async()=>{
 const {dispatch,calls}=setup({caps:["admin:academy:courses:manage"]});
 const r=await dispatch({id:"academy-admin-completion-candidates"},req("/api/admin/academy/completion-candidates"));
 assert.equal(r.status,403);assert.equal(calls.length,0);
});
test("certificate revocation requires Academy admin and learner-read permissions",async()=>{
 const {dispatch}=setup({caps:["admin:academy:courses:manage"]});
 const r=await dispatch({id:"academy-admin-certificate-revoke"},req("/api/admin/academy/certificates/33333333-3333-4333-8333-333333333333/revoke","POST",{reason:"Verified duplicate issuance."}));
 assert.equal(r.status,403);
});
test("administrator revokes a certificate with an immutable audit reason",async()=>{
 const certId="33333333-3333-4333-8333-333333333333",enrollmentId="44444444-4444-4444-8444-444444444444",log=[];
 const client={query:async(sql,values=[])=>{log.push({sql,values});if(sql.includes("select id,enrollment_id,certificate_number,revoked_at"))return {rowCount:1,rows:[{id:certId,enrollment_id:enrollmentId,certificate_number:"BKA-2026-ABCDEF123456",revoked_at:null}]};if(sql.includes("insert into academy_private.certificate_events"))return {rowCount:1,rows:[{id:"event-id"}]};return {rowCount:1,rows:[]};},release(){}};
 const pool={query:async()=>({rowCount:0,rows:[]}),connect:async()=>client};
 const dispatch=createAcademyScheduleDispatch({pool,resolveAccess:async()=>({capabilities:["admin:academy:courses:manage","admin:academy:learners:read"]})});
 const r=await dispatch({id:"academy-admin-certificate-revoke"},req("/api/admin/academy/certificates/"+certId+"/revoke","POST",{reason:"Duplicate record confirmed by registrar."}));
 assert.equal(r.status,200);assert.equal((await r.json()).data.revoked,true);
 assert.ok(log.some(x=>x.sql.includes("update academy_private.certificates set revoked_at=now()")));
 const audit=log.find(x=>x.sql.includes("insert into academy_private.certificate_events"));
 assert.ok(audit);assert.equal(audit.values[2],actor);assert.equal(audit.values[3],"Duplicate record confirmed by registrar.");
 assert.ok(log.some(x=>x.sql==="commit"));
});
test("already revoked certificates cannot be revoked again",async()=>{
 const client={query:async(sql)=>sql.includes("select id,enrollment_id,certificate_number,revoked_at")?{rowCount:1,rows:[{id:"33333333-3333-4333-8333-333333333333",enrollment_id:"44444444-4444-4444-8444-444444444444",certificate_number:"BKA-2026-ABCDEF123456",revoked_at:"2026-11-26T00:00:00Z"}]}:{rowCount:0,rows:[]},release(){}};
 const pool={query:async()=>({rowCount:0,rows:[]}),connect:async()=>client};
 const dispatch=createAcademyScheduleDispatch({pool,resolveAccess:async()=>({capabilities:["admin:academy:courses:manage","admin:academy:learners:read"]})});
 const r=await dispatch({id:"academy-admin-certificate-revoke"},req("/api/admin/academy/certificates/33333333-3333-4333-8333-333333333333/revoke","POST",{reason:"Duplicate record confirmed by registrar."}));
 assert.equal(r.status,409);
});
