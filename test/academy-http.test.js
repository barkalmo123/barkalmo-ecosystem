import test from "node:test";
import assert from "node:assert/strict";
import {createAcademyDispatch} from "../src/academy/academy-http.js";
import {createAcademyOperationsDispatch} from "../src/academy/academy-operations-http.js";
import {validateEcosystemRoutes,ecosystemRoutes,createEcosystemDispatch} from "../src/gateway/ecosystem-routes.js";
const account="account-learner";
function fixture({priceAmount=null,enrollmentOpen=true}={}){
 const calls=[];
 const pool={calls,
  async query(sql,params=[]){
   calls.push({sql,params});
   if(sql.includes("from academy_private.courses where published=true"))return {rowCount:1,rows:[{courseKey:"data-analysis-r",title:"Data Analysis with R"}]};
   if(sql.includes("where c.course_key=$1"))return {rowCount:1,rows:[{id:"course-id",price_amount:priceAmount,pricing_mode:priceAmount===null?"quote_required":"fixed",amount:priceAmount,currency:"KES",published:true,enrollment_open:enrollmentOpen}]};
   if(sql.includes("insert into academy_private.enrollments"))return {rowCount:1,rows:[{id:"enrolment-id",status:priceAmount===null?"awaiting_quote":"awaiting_payment"}]};
   if(sql.includes("from academy_private.enrollments e join academy_private.courses c on c.id=e.course_id where e.learner_account_id=$1 and c.course_key=$2"))return {rowCount:0,rows:[]};
   if(sql.includes("from academy_private.enrollments e join academy_private.courses c on c.id=e.course_id where e.learner_account_id"))return {rowCount:1,rows:[{id:"enrolment-id",status:"awaiting_payment",courseKey:"digital-marketing-beginner",title:"Digital Marketing — Beginner"}]};
   return {rowCount:0,rows:[]};
  },
  async connect(){throw new Error("not used");}
 };
 return pool;
}
const req=(subject,method,pathname,body)=>({identity:subject?{subject}:null,method,pathname,body:body===undefined?null:new TextEncoder().encode(JSON.stringify(body))});
test("Academy routes are registered without conflicts",()=>{assert.deepEqual(validateEcosystemRoutes(),[]);assert.ok(ecosystemRoutes.some(r=>r.id==="academy-public-catalogue"));assert.ok(ecosystemRoutes.some(r=>r.id==="academy-payment-submissions"));assert.ok(ecosystemRoutes.some(r=>r.id==="academy-admin-payment-review"));});
test("public Academy catalogue does not require a learner session",async()=>{const d=createAcademyDispatch({pool:fixture()});const r=await d({id:"academy-public-catalogue"},req(null,"GET","/api/public/academy/courses"));assert.equal(r.status,200);});
test("enrolment requests require an authenticated account",async()=>{const d=createAcademyDispatch({pool:fixture()});const r=await d({id:"academy-enrollments"},req(null,"POST","/api/academy/enrollments",{courseKey:"data-analysis-r"}));assert.equal(r.status,401);});
test("courses without approved fees create quote-pending requests, not free enrolments",async()=>{const d=createAcademyDispatch({pool:fixture({priceAmount:null})});const r=await d({id:"academy-enrollments"},req(account,"POST","/api/academy/enrollments",{courseKey:"data-analysis-r"}));assert.equal(r.status,201);assert.equal((await r.json()).data.status,"awaiting_quote");});
test("fixed-fee courses remain payment-pending and do not grant learning access",async()=>{const d=createAcademyDispatch({pool:fixture({priceAmount:3000})});const r=await d({id:"academy-enrollments"},req(account,"POST","/api/academy/enrollments",{courseKey:"digital-marketing-beginner"}));assert.equal(r.status,201);assert.equal((await r.json()).data.status,"awaiting_payment");});
test("course content is denied until verified activation",async()=>{const d=createAcademyDispatch({pool:fixture()});const r=await d({id:"academy-course-content"},req(account,"GET","/api/academy/courses/digital-marketing-beginner/content"));assert.equal(r.status,403);});
test("central dispatcher maps Academy routes to the Academy adapter",async()=>{let called=0;const dispatch=createEcosystemDispatch({dispatchers:{academy:async()=>{called++;return new Response("ok");}}});await dispatch({id:"academy-public-catalogue"},{});assert.equal(called,1);});

test("learner payment references remain pending until staff verification",async()=>{
 const calls=[];
 const client={async query(sql,params=[]){calls.push({sql,params});if(sql==="begin"||sql==="commit"||sql==="rollback")return {rows:[]};if(sql.includes("select e.id,e.status,coalesce(e.quoted_amount"))return {rowCount:1,rows:[{id:"enrolment-id",status:"awaiting_payment",expected_amount:"3000.00",expected_currency:"KES"}]};if(sql.includes("insert into academy_private.payment_submissions"))return {rowCount:1,rows:[{id:"payment-id",status:"pending_review"}]};return {rowCount:1,rows:[]};},release(){}};
 const pool={query:async()=>({rowCount:0,rows:[]}),connect:async()=>client};
 const d=createAcademyDispatch({pool});
 const r=await d({id:"academy-payment-submissions"},req(account,"POST","/api/academy/payment-submissions",{enrollmentId:"11111111-1111-4111-8111-111111111111",paymentMethod:"M-Pesa",amount:3000,currency:"KES",paymentReference:"QWE12345"}));
 assert.equal(r.status,201);assert.ok(calls.some(x=>x.sql.includes("insert into academy_private.payment_submissions")));assert.ok(calls.some(x=>x.sql.includes("payment_submitted")));
});

const adminAccess=async()=>({capabilities:["admin:academy:courses:manage","admin:academy:tutors:manage"]});
test("Academy course cannot open enrolment while its modules and lessons remain drafts",async()=>{
 const calls=[];const pool={query:async(sql,params=[])=>{calls.push(sql);if(sql.includes("count(distinct m.id)"))return {rowCount:1,rows:[{modules:4,published_modules:0,lessons:0,published_lessons:0}]};return {rowCount:0,rows:[]};},connect:async()=>({})};
 const dispatch=createAcademyOperationsDispatch({pool,resolveAccess:adminAccess});
 const r=await dispatch({id:"academy-admin-course-update"},req("academy-admin","PATCH","/api/admin/academy/courses/digital-marketing-beginner",{enrollmentOpen:true}));
 assert.equal(r.status,409);assert.equal((await r.json()).error.code,"COURSE_CONTENT_INCOMPLETE");assert.equal(calls.some(x=>x.startsWith("update academy_private.courses")),false);
});
test("Academy module cannot publish without reviewed published lesson content",async()=>{
 const pool={query:async(sql)=>sql.includes("count(l.id)")?{rowCount:1,rows:[{lessons:0,ready_lessons:0}]}:{rowCount:0,rows:[]},connect:async()=>({})};
 const dispatch=createAcademyOperationsDispatch({pool,resolveAccess:adminAccess});
 const r=await dispatch({id:"academy-tutor-module-publish"},req("academy-admin","PATCH","/api/tutor/academy/modules/11111111-1111-4111-8111-111111111111",{published:true}));
 assert.equal(r.status,409);assert.equal((await r.json()).error.code,"MODULE_CONTENT_INCOMPLETE");
});
test("Academy lesson with empty content cannot be published",async()=>{
 const pool={query:async(sql)=>sql.includes("select content")?{rowCount:1,rows:[{content:{}}]}:{rowCount:0,rows:[]},connect:async()=>({})};
 const dispatch=createAcademyOperationsDispatch({pool,resolveAccess:adminAccess});
 const r=await dispatch({id:"academy-tutor-lesson-publish"},req("academy-admin","PATCH","/api/tutor/academy/lessons/11111111-1111-4111-8111-111111111111",{published:true}));
 assert.equal(r.status,409);assert.equal((await r.json()).error.code,"LESSON_CONTENT_EMPTY");
});
