import test from "node:test";
import assert from "node:assert/strict";
import {dispatchLessonAttendance} from "../src/lms-school/lesson-attendance-dispatch.js";
const ACCOUNT="11111111-1111-4111-8111-111111111111",SCHOOL="22222222-2222-4222-8222-222222222222",STAFF="33333333-3333-4333-8333-333333333333";
const request=(method,path,body={})=>({method,pathname:path,body});
test("school lessons require active membership and validate linked teacher within the tenant",async()=>{
 const calls=[],pool={async query(sql,args){calls.push(sql);if(sql.includes("school_memberships"))return{rows:[{school_status:"active",role:"teacher"}]};if(sql.startsWith("select id from lms_school_private.school_staff"))return{rows:[{id:STAFF}]};if(sql.startsWith("insert into lms_school_private.school_lessons"))return{rows:[{id:"lesson-1",class_label:"Form 2"}]};return{rows:[]};},async connect(){throw Error("unused");}};
 const path="/api/lms/schools/"+SCHOOL+"/lessons",result=await dispatchLessonAttendance({pool,req:request("POST",path,{teacher_staff_id:STAFF,class_label:"Form 2",subject_label:"Math",slot_label:"Monday P1"}),accountId:ACCOUNT,path});
 assert.equal(result.status,201);assert.ok(calls.some(x=>x.includes("school.lesson.created")));
});
test("staff attendance validates active school staff and records transactionally",async()=>{
 const calls=[],pool={async query(sql,args){calls.push(sql);if(sql.includes("school_memberships"))return{rows:[{school_status:"active",role:"principal"}]};if(sql.startsWith("select id,status from lms_school_private.school_staff"))return{rows:[{id:STAFF,status:"active"}]};return{rows:[]};},async connect(){return{async query(sql,args){calls.push(sql);if(sql.startsWith("insert into lms_school_private.school_staff_attendance"))return{rows:[{id:"attendance-1",status:args[3]}]};return{rows:[]};},release(){}};}};
 const path="/api/lms/schools/"+SCHOOL+"/staff-attendance",result=await dispatchLessonAttendance({pool,req:request("POST",path,{staff_id:STAFF,attendance_date:"2026-12-06",status:"present"}),accountId:ACCOUNT,path});
 assert.equal(result.status,200);assert.ok(calls.includes("commit"));assert.ok(calls.some(x=>x.includes("school.staff_attendance.marked")));
});
test("inactive schools cannot create lesson or staff attendance records",async()=>{
 const pool={async query(){return{rows:[{school_status:"pending",role:"student"}]};},async connect(){throw Error("must not write");}};
 const path="/api/lms/schools/"+SCHOOL+"/lessons",result=await dispatchLessonAttendance({pool,req:request("POST",path,{class_label:"F2",subject_label:"Math",slot_label:"P1"}),accountId:ACCOUNT,path});
 assert.equal(result.status,409);
});
test("nonmatching paths are left to the regular LMS dispatcher",async()=>assert.equal(await dispatchLessonAttendance({pool:{},req:{},accountId:ACCOUNT,path:"/api/lms/schools"}),null));
