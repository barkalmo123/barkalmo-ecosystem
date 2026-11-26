import test from "node:test";
import assert from "node:assert/strict";
import {createAcademyOperationsDispatch} from "../src/academy/academy-operations-http.js";
const actor="11111111-1111-4111-8111-111111111111";
const tutor="22222222-2222-4222-8222-222222222222";
function req(path,method="GET",body){return {identity:{subject:actor},pathname:path,method,body:body===undefined?undefined:new TextEncoder().encode(JSON.stringify(body))};}
function setup({caps=["admin:academy:courses:manage","admin:academy:tutors:manage"],assigned=tutor}={}){
 const calls=[];
 const pool={query:async(sql,values=[])=>{calls.push({sql,values});if(sql.includes("select id,tutor_account_id from academy_private.courses"))return {rowCount:1,rows:[{id:"33333333-3333-4333-8333-333333333333",tutor_account_id:assigned}]};if(sql.startsWith("insert into academy_private.course_modules"))return {rowCount:1,rows:[{id:"44444444-4444-4444-8444-444444444444",moduleNumber:1,title:values[2],summary:values[3],published:false}]};if(sql.startsWith("update academy_private.courses"))return {rowCount:1,rows:[{courseKey:values[0],title:values[1]}]};return {rowCount:0,rows:[]};},connect:async()=>({query:async()=>({rows:[]}),release(){}})};
 const dispatch=createAcademyOperationsDispatch({pool,resolveAccess:async()=>({capabilities:caps})});return {dispatch,calls};
}
test("Academy admin can update course metadata with parameterized values",async()=>{const {dispatch,calls}=setup();const response=await dispatch({id:"academy-admin-course-update"},{...req("/api/admin/academy/courses/digital-marketing-beginner","PATCH",{title:"Digital Marketing Basics",priceAmount:3000,pricingStatus:"fixed",currency:"KES"}),requestId:"r1"});assert.equal(response.status,200);assert.match(calls[0].sql,/update academy_private\.courses/);assert.deepEqual(calls[0].values.slice(0,4),["digital-marketing-beginner","Digital Marketing Basics",3000,"fixed"]);});
test("Academy tutor can create a module only for an assigned course",async()=>{const {dispatch,calls}=setup({caps:["academy:tutor:workspace"]});const response=await dispatch({id:"academy-tutor-modules"},{...req("/api/tutor/academy/courses/digital-marketing-beginner/modules","POST",{title:"Module one"}),identity:{subject:tutor}});assert.equal(response.status,201);assert.ok(calls.some(x=>x.sql.startsWith("insert into academy_private.course_modules")));});
test("Academy tutor cannot author a course assigned to another account",async()=>{const {dispatch}=setup({caps:["academy:tutor:workspace"],assigned:actor});const response=await dispatch({id:"academy-tutor-modules"},{...req("/api/tutor/academy/courses/digital-marketing-beginner/modules","POST",{title:"Module one"}),identity:{subject:tutor}});assert.equal(response.status,403);});
test("Unprivileged account cannot access Academy administration",async()=>{const {dispatch}=setup({caps:[]});const response=await dispatch({id:"academy-admin-courses"},req("/api/admin/academy/courses"));assert.equal(response.status,403);});
