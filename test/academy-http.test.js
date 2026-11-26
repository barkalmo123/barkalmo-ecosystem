import test from "node:test";
import assert from "node:assert/strict";
import {createAcademyDispatch} from "../src/academy/academy-http.js";
import {validateEcosystemRoutes,ecosystemRoutes,createEcosystemDispatch} from "../src/gateway/ecosystem-routes.js";
const account="account-learner";
function fixture({priceAmount=null,enrollmentOpen=true}={}){
 const calls=[];
 const pool={calls,
  async query(sql,params=[]){
   calls.push({sql,params});
   if(sql.includes("from academy_private.courses where published=true"))return {rowCount:1,rows:[{courseKey:"data-analysis-r",title:"Data Analysis with R"}]};
   if(sql.includes("from academy_private.courses where course_key=$1"))return {rowCount:1,rows:[{id:"course-id",price_amount:priceAmount,published:true,enrollment_open:enrollmentOpen}]};
   if(sql.includes("insert into academy_private.enrollments"))return {rowCount:1,rows:[{id:"enrolment-id",status:priceAmount===null?"awaiting_quote":"awaiting_payment"}]};
   if(sql.includes("from academy_private.enrollments e join academy_private.courses c on c.id=e.course_id where e.learner_account_id"))return {rowCount:1,rows:[{id:"enrolment-id",status:"awaiting_payment",courseKey:"digital-marketing-beginner",title:"Digital Marketing — Beginner"}]};
   if(sql.includes("from academy_private.enrollments e join academy_private.courses c on c.id=e.course_id where e.learner_account_id=$1 and c.course_key=$2"))return {rowCount:0,rows:[]};
   return {rowCount:0,rows:[]};
  },
  async connect(){throw new Error("not used");}
 };
 return pool;
}
const req=(subject,method,pathname,body)=>({identity:subject?{subject}:null,method,pathname,body:body===undefined?null:new TextEncoder().encode(JSON.stringify(body))});
test("Academy routes are registered without conflicts",()=>{assert.deepEqual(validateEcosystemRoutes(),[]);assert.ok(ecosystemRoutes.some(r=>r.id==="academy-public-catalogue"));});
test("public Academy catalogue does not require a learner session",async()=>{const d=createAcademyDispatch({pool:fixture()});const r=await d({id:"academy-public-catalogue"},req(null,"GET","/api/public/academy/courses"));assert.equal(r.status,200);});
test("enrolment requests require an authenticated account",async()=>{const d=createAcademyDispatch({pool:fixture()});const r=await d({id:"academy-enrollments"},req(null,"POST","/api/academy/enrollments",{courseKey:"data-analysis-r"}));assert.equal(r.status,401);});
test("courses without approved fees create quote-pending requests, not free enrolments",async()=>{const d=createAcademyDispatch({pool:fixture({priceAmount:null})});const r=await d({id:"academy-enrollments"},req(account,"POST","/api/academy/enrollments",{courseKey:"data-analysis-r"}));assert.equal(r.status,201);assert.equal((await r.json()).data.status,"awaiting_quote");});
test("fixed-fee courses remain payment-pending and do not grant learning access",async()=>{const d=createAcademyDispatch({pool:fixture({priceAmount:3000})});const r=await d({id:"academy-enrollments"},req(account,"POST","/api/academy/enrollments",{courseKey:"digital-marketing-beginner"}));assert.equal(r.status,201);assert.equal((await r.json()).data.status,"awaiting_payment");});
test("course content is denied until verified activation",async()=>{const d=createAcademyDispatch({pool:fixture()});const r=await d({id:"academy-course-content"},req(account,"GET","/api/academy/courses/digital-marketing-beginner/content"));assert.equal(r.status,403);});
test("central dispatcher maps Academy routes to the Academy adapter",async()=>{let called=0;const dispatch=createEcosystemDispatch({dispatchers:{academy:async()=>{called++;return new Response("ok");}}});await dispatch({id:"academy-public-catalogue"},{});assert.equal(called,1);});
