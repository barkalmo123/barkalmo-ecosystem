import test from "node:test";
import assert from "node:assert/strict";
import {createAcademyAssessmentDispatch} from "../src/academy/academy-assessment-http.js";
const actor="11111111-1111-4111-8111-111111111111",assessmentId="22222222-2222-4222-8222-222222222222",enrollmentId="33333333-3333-4333-8333-333333333333";
const questions=[{id:"q1",prompt:"2 + 2?",options:[{id:"a",text:"4"},{id:"b",text:"5"}],correctOptionId:"a",points:2},{id:"q2",prompt:"Capital of Kenya?",options:[{id:"a",text:"Nairobi"},{id:"b",text:"Mombasa"}],correctOptionId:"a",points:1}];
function req(path,method="GET",body){return {identity:{subject:actor},pathname:path,method,body:body===undefined?undefined:new TextEncoder().encode(JSON.stringify(body))};}
function setup({caps=["academy:tutor:workspace"],attemptCount=0}={}){
 const calls=[];const pool={query:async(sql,values=[])=>{calls.push({sql,values});if(sql.includes("select a.id,a.questions,a.pass_mark"))return {rowCount:1,rows:[{id:assessmentId,questions,pass_mark:"60",attempts_allowed:2,enrollment_id:enrollmentId}]};if(sql.includes("select count(*)::int as count"))return {rowCount:1,rows:[{count:attemptCount}]};if(sql.includes("insert into academy_private.assessment_attempts"))return {rowCount:1,rows:[{id:"attempt-id",score:100,passed:true,submittedAt:"2026-11-27T00:00:00Z"}]};return {rowCount:0,rows:[]};}};
 const client={query:async(sql,values=[])=>{calls.push({sql,values});if(sql.includes("select a.id,a.questions,a.pass_mark"))return {rowCount:1,rows:[{id:assessmentId,questions,pass_mark:"60",attempts_allowed:2,integrity_mode:"standard",ai_use_policy:"allowed_with_disclosure",enrollment_id:enrollmentId}]};if(sql.includes("select id,deadline_at,status"))return {rowCount:1,rows:[{id:"attempt-id",deadline_at:null,status:"active"}]};if(sql.includes("update academy_private.assessment_attempts set answers="))return {rowCount:1,rows:[{id:"attempt-id",score:100,passed:true,submitted_at:"2026-11-27T00:00:00Z"}]};if(sql.includes("select a.id,a.attempts_allowed"))return {rowCount:1,rows:[{id:assessmentId,attempts_allowed:2,duration_minutes:30,enrollment_id:enrollmentId}]};if(sql.includes("select id,started_at"))return {rowCount:0,rows:[]};if(sql.includes("select count(*)::int as used"))return {rowCount:1,rows:[{used:attemptCount}]};if(sql.includes("insert into academy_private.assessment_attempts"))return {rowCount:1,rows:[{attemptId:"attempt-id",startedAt:"2026-11-27T00:00:00Z",deadlineAt:"2026-11-27T00:30:00Z"}]};return {rowCount:0,rows:[]}},release(){}};pool.connect=async()=>client;return {dispatch:createAcademyAssessmentDispatch({pool,resolveAccess:async()=>({capabilities:caps})}),calls};
}
test("assessment authoring requires tutor or Academy administrator access",async()=>{const {dispatch}=setup({caps:[]});const r=await dispatch({id:"academy-tutor-assessments"},req("/api/tutor/academy/courses/data-analysis/assessments","POST",{title:"Quiz",questions}));assert.equal(r.status,403)});
test("assessment scoring is server-side and returns score without answer key",async()=>{const {dispatch,calls}=setup();const r=await dispatch({id:"academy-learner-assessment-attempt"},req("/api/academy/assessments/"+assessmentId+"/attempts","POST",{attemptId:"44444444-4444-4444-8444-444444444444",aiUseDeclaration:"no_ai_used",answers:{q1:"a",q2:"a"}}));assert.equal(r.status,201);assert.ok(calls.some(x=>x.sql.includes("update academy_private.assessment_attempts set answers=")));assert.equal(JSON.parse(calls.find(x=>x.sql.includes("update academy_private.assessment_attempts set answers=")).values[1]).q1,"a")});
test("assessment attempt limit is enforced before a new attempt starts",async()=>{const {dispatch,calls}=setup({attemptCount:2});const r=await dispatch({id:"academy-learner-assessment-attempt"},req("/api/academy/assessments/"+assessmentId+"/attempts/start","POST",{}));assert.equal(r.status,409);assert.equal(calls.some(x=>x.sql.includes("insert into academy_private.assessment_attempts")),false)});
test("assessment rejects unknown question identifiers",async()=>{const {dispatch,calls}=setup();const r=await dispatch({id:"academy-learner-assessment-attempt"},req("/api/academy/assessments/"+assessmentId+"/attempts","POST",{attemptId:"44444444-4444-4444-8444-444444444444",aiUseDeclaration:"no_ai_used",answers:{q999:"a"}}));assert.equal(r.status,400);assert.equal(calls.some(x=>x.sql.includes("insert into academy_private.assessment_attempts")),false)});

test("assigned tutor can create a valid assessment draft",async()=>{
 const calls=[];const pool={query:async(sql,values=[])=>{calls.push({sql,values});if(sql.includes("select id,tutor_account_id"))return {rowCount:1,rows:[{id:"44444444-4444-4444-8444-444444444444",tutor_account_id:actor}]};if(sql.includes("insert into academy_private.assessments"))return {rowCount:1,rows:[{id:assessmentId,title:"Data analysis quiz",passMark:60,attemptsAllowed:2,published:false}]};return {rowCount:0,rows:[]}}};
 const dispatch=createAcademyAssessmentDispatch({pool,resolveAccess:async()=>({capabilities:["academy:tutor:workspace"]})});
 const r=await dispatch({id:"academy-tutor-assessments"},req("/api/tutor/academy/assessments/course/data-analysis", "POST",{title:"Data analysis quiz",passMark:60,attemptsAllowed:2,questions}));
 assert.equal(r.status,201);assert.equal((await r.json()).data.published,false);assert.ok(calls.some(x=>x.sql.includes("insert into academy_private.assessments")));
});
test("assigned tutor can publish an assessment for their course",async()=>{
 let values;const pool={query:async(sql,v=[])=>{if(sql.includes("update academy_private.assessments")){values=v;return {rowCount:1,rows:[{id:assessmentId,title:"Data analysis quiz",published:true}]}}return {rowCount:0,rows:[]}}};
 const dispatch=createAcademyAssessmentDispatch({pool,resolveAccess:async()=>({capabilities:["academy:tutor:workspace"]})});
 const r=await dispatch({id:"academy-tutor-assessment-publish"},req("/api/tutor/academy/assessments/"+assessmentId,"PATCH",{published:true}));
 assert.equal(r.status,200);assert.equal(values[1],true);assert.equal(values[3],actor);
});


test("assessment publication rejects accounts without Academy staff capability",async()=>{
 let updated=false;const pool={query:async(sql)=>{if(sql.includes("update academy_private.assessments"))updated=true;return {rowCount:0,rows:[]}}};
 const dispatch=createAcademyAssessmentDispatch({pool,resolveAccess:async()=>({capabilities:[]})});
 const r=await dispatch({id:"academy-tutor-assessment-publish"},req("/api/tutor/academy/assessments/"+assessmentId,"PATCH",{published:true}));
 assert.equal(r.status,403);assert.equal(updated,false);
});
test("Academy administrator can publish an assessment without tutor assignment",async()=>{
 let values;const pool={query:async(sql,v=[])=>{if(sql.includes("update academy_private.assessments")){values=v;return {rowCount:1,rows:[{id:assessmentId,title:"Data analysis quiz",published:true}]}}return {rowCount:0,rows:[]}}};
 const dispatch=createAcademyAssessmentDispatch({pool,resolveAccess:async()=>({capabilities:["admin:academy:courses:manage"]})});
 const r=await dispatch({id:"academy-tutor-assessment-publish"},req("/api/tutor/academy/assessments/"+assessmentId,"PATCH",{published:true}));
 assert.equal(r.status,200);assert.equal(values[2],true);
});


test("assigned tutor cannot create an assessment for another tutor's course",async()=>{
 let inserted=false;const pool={query:async(sql)=>{if(sql.includes("select id,tutor_account_id"))return {rowCount:1,rows:[{id:"44444444-4444-4444-8444-444444444444",tutor_account_id:"55555555-5555-4555-8555-555555555555"}]};if(sql.includes("insert into academy_private.assessments"))inserted=true;return {rowCount:0,rows:[]}}};
 const dispatch=createAcademyAssessmentDispatch({pool,resolveAccess:async()=>({capabilities:["academy:tutor:workspace"]})});
 const r=await dispatch({id:"academy-tutor-assessments"},req("/api/tutor/academy/assessments/course/data-analysis","POST",{title:"Data analysis quiz",questions}));
 assert.equal(r.status,403);assert.equal(inserted,false);
});
test("Academy administrator can create an assessment draft without tutor assignment",async()=>{
 let inserted=false;const pool={query:async(sql)=>{if(sql.includes("select id,tutor_account_id"))return {rowCount:1,rows:[{id:"44444444-4444-4444-8444-444444444444",tutor_account_id:null}]};if(sql.includes("insert into academy_private.assessments")){inserted=true;return {rowCount:1,rows:[{id:assessmentId,title:"Admin quiz",published:false}]}}return {rowCount:0,rows:[]}}};
 const dispatch=createAcademyAssessmentDispatch({pool,resolveAccess:async()=>({capabilities:["admin:academy:courses:manage"]})});
 const r=await dispatch({id:"academy-tutor-assessments"},req("/api/tutor/academy/assessments/course/data-analysis","POST",{title:"Admin quiz",questions}));
 assert.equal(r.status,201);assert.equal(inserted,true);
});


test("tutor integrity review is evidence-based and does not alter the grade",async()=>{
 let values;const pool={query:async(sql,v=[])=>{if(sql.includes("update academy_private.assessment_attempts x set integrity_review_status")){values=v;return {rowCount:1,rows:[{attemptId:"66666666-6666-4666-8666-666666666666",reviewStatus:"flagged",reviewNote:v[2]}]}}return {rowCount:0,rows:[]}}};
 const dispatch=createAcademyAssessmentDispatch({pool,resolveAccess:async()=>({capabilities:["academy:tutor:workspace"]})});
 const r=await dispatch({id:"academy-tutor-assessment-reviews"},req("/api/tutor/academy/assessment-reviews/attempt/66666666-6666-4666-8666-666666666666","PATCH",{reviewStatus:"flagged",reviewNote:"Learner declaration requires a follow-up conversation."}));
 assert.equal(r.status,200);assert.equal(values[1],"flagged");assert.match(values[2],/follow-up/);
});

test("learner starts a server-timed assessment attempt",async()=>{
 const {dispatch,calls}=setup();
 const r=await dispatch({id:"academy-learner-assessment-attempt"},req("/api/academy/assessments/"+assessmentId+"/attempts/start","POST",{}));
 const data=await r.json();assert.equal(r.status,201);assert.equal(data.data.attemptId,"attempt-id");assert.ok(data.data.deadlineAt);assert.ok(calls.some(x=>x.sql.includes("insert into academy_private.assessment_attempts")));
});

test("assigned tutor can read completed assessment review history",async()=>{
 const calls=[];const pool={query:async(sql,v=[])=>{calls.push({sql,values:v});if(sql.includes("select id,tutor_account_id"))return {rowCount:1,rows:[{id:"44444444-4444-4444-8444-444444444444",tutor_account_id:actor}]};if(sql.includes("from academy_private.assessment_attempts x join"))return {rowCount:1,rows:[{attemptId:"66666666-6666-4666-8666-666666666666",reviewStatus:"reviewed",reviewNote:"Evidence reviewed with learner."}]};return {rowCount:0,rows:[]}}};
 const dispatch=createAcademyAssessmentDispatch({pool,resolveAccess:async()=>({capabilities:["academy:tutor:workspace"]})});
 const r=await dispatch({id:"academy-tutor-assessment-reviews"},req("/api/tutor/academy/assessment-reviews/history/course/data-analysis"));
 const data=await r.json();assert.equal(r.status,200);assert.equal(data.data[0].reviewStatus,"reviewed");assert.match(calls[1].sql,/integrity_review_status in \('reviewed','flagged'\)/);assert.equal(calls[0].values[0],"data-analysis");
});
test("tutor review history rejects another tutor's course",async()=>{
 let read=false;const pool={query:async(sql)=>{if(sql.includes("select id,tutor_account_id"))return {rowCount:1,rows:[{id:"44444444-4444-4444-8444-444444444444",tutor_account_id:"55555555-5555-4555-8555-555555555555"}]};if(sql.includes("from academy_private.assessment_attempts x join"))read=true;return {rowCount:0,rows:[]}}};
 const dispatch=createAcademyAssessmentDispatch({pool,resolveAccess:async()=>({capabilities:["academy:tutor:workspace"]})});
 const r=await dispatch({id:"academy-tutor-assessment-reviews"},req("/api/tutor/academy/assessment-reviews/history/course/data-analysis"));
 assert.equal(r.status,403);assert.equal(read,false);
});

test("tutor can edit an unpublished assessment before any learner attempt",async()=>{
 const calls=[];const pool={query:async(sql,v=[])=>{calls.push({sql,values:v});if(sql.includes("select a.id,a.course_id,a.published"))return {rowCount:1,rows:[{id:assessmentId,course_id:"44444444-4444-4444-8444-444444444444",published:false,tutor_account_id:actor}]};if(sql.includes("select 1 from academy_private.assessment_attempts"))return {rowCount:0,rows:[]};if(sql.includes("update academy_private.assessments set title="))return {rowCount:1,rows:[{id:assessmentId,title:"Updated quiz",published:false}]};return {rowCount:0,rows:[]}}};
 const dispatch=createAcademyAssessmentDispatch({pool,resolveAccess:async()=>({capabilities:["academy:tutor:workspace"]})});
 const r=await dispatch({id:"academy-tutor-assessment-publish"},req("/api/tutor/academy/assessments/"+assessmentId+"/edit","PATCH",{title:"Updated quiz",instructions:"Revised instructions",passMark:70,attemptsAllowed:3,questions}));
 const data=await r.json();assert.equal(r.status,200);assert.equal(data.data.title,"Updated quiz");assert.ok(calls.some(x=>x.sql.includes("update academy_private.assessments set title=")));
});
test("assessment editing is blocked when learner attempts already exist",async()=>{
 let changed=false;const pool={query:async(sql)=>{if(sql.includes("select a.id,a.course_id,a.published"))return {rowCount:1,rows:[{id:assessmentId,course_id:"44444444-4444-4444-8444-444444444444",published:false,tutor_account_id:actor}]};if(sql.includes("select 1 from academy_private.assessment_attempts"))return {rowCount:1,rows:[{"?column?":1}]};if(sql.includes("update academy_private.assessments set title="))changed=true;return {rowCount:0,rows:[]}}};
 const dispatch=createAcademyAssessmentDispatch({pool,resolveAccess:async()=>({capabilities:["academy:tutor:workspace"]})});
 const r=await dispatch({id:"academy-tutor-assessment-publish"},req("/api/tutor/academy/assessments/"+assessmentId+"/edit","PATCH",{title:"Updated quiz",questions}));
 const data=await r.json();assert.equal(r.status,409);assert.equal(data.error.code,"ASSESSMENT_HAS_ATTEMPTS");assert.equal(changed,false);
});

test("assigned tutor can list reusable course questions with private answer keys",async()=>{
 const calls=[];const saved={id:"77777777-7777-4777-8777-777777777777",prompt:"What is 2 + 2?",options:[{id:"a",text:"4"},{id:"b",text:"5"}],correctOptionId:"a",points:1,tags:["arithmetic"]};
 const pool={query:async(sql,values=[])=>{calls.push({sql,values});if(sql.includes("select id,tutor_account_id"))return {rowCount:1,rows:[{id:"44444444-4444-4444-8444-444444444444",tutor_account_id:actor}]};if(sql.includes("from academy_private.assessment_question_bank"))return {rowCount:1,rows:[saved]};return {rowCount:0,rows:[]}}};
 const dispatch=createAcademyAssessmentDispatch({pool,resolveAccess:async()=>({capabilities:["academy:tutor:workspace"]})});
 const r=await dispatch({id:"academy-tutor-question-bank"},req("/api/tutor/academy/question-bank/course/data-analysis"));
 const data=await r.json();assert.equal(r.status,200);assert.equal(data.data[0].correctOptionId,"a");assert.match(calls[1].sql,/academy_private\.assessment_question_bank/);
});
test("assigned tutor can save a valid reusable question to the course bank",async()=>{
 const calls=[];const pool={query:async(sql,values=[])=>{calls.push({sql,values});if(sql.includes("select id,tutor_account_id"))return {rowCount:1,rows:[{id:"44444444-4444-4444-8444-444444444444",tutor_account_id:actor}]};if(sql.includes("insert into academy_private.assessment_question_bank"))return {rowCount:1,rows:[{id:"77777777-7777-4777-8777-777777777777",prompt:questions[0].prompt}]};return {rowCount:0,rows:[]}}};
 const dispatch=createAcademyAssessmentDispatch({pool,resolveAccess:async()=>({capabilities:["academy:tutor:workspace"]})});
 const r=await dispatch({id:"academy-tutor-question-bank"},req("/api/tutor/academy/question-bank/course/data-analysis","POST",{question:questions[0],tags:["algebra"]}));
 const data=await r.json();assert.equal(r.status,201);assert.equal(data.data.prompt,questions[0].prompt);assert.ok(calls.some(x=>x.sql.includes("insert into academy_private.assessment_question_bank")));
});
test("question bank access is denied to tutors not assigned to the course",async()=>{
 let bankRead=false;const pool={query:async(sql)=>{if(sql.includes("select id,tutor_account_id"))return {rowCount:1,rows:[{id:"44444444-4444-4444-8444-444444444444",tutor_account_id:"55555555-5555-4555-8555-555555555555"}]};if(sql.includes("academy_private.assessment_question_bank"))bankRead=true;return {rowCount:0,rows:[]}}};
 const dispatch=createAcademyAssessmentDispatch({pool,resolveAccess:async()=>({capabilities:["academy:tutor:workspace"]})});
 const r=await dispatch({id:"academy-tutor-question-bank"},req("/api/tutor/academy/question-bank/course/data-analysis"));
 assert.equal(r.status,403);assert.equal(bankRead,false);
});
