import test from "node:test";
import assert from "node:assert/strict";
import {createCareersNotificationWorker} from "../src/careers/careers-notification-worker.js";

function poolWith(rows){
 const calls=[];
 const pool={async connect(){return {async query(sql,values){calls.push({sql,values});if(sql.startsWith("select id,event_key"))return {rows};return {rows:[],rowCount:1};},release(){}};}};
 return {pool,calls};
}
test("Careers worker claims, sends and settles an outbox batch",async()=>{
 const {pool,calls}=poolWith([{id:"n1",recipient_email:"candidate@example.com",recipient_name:"Candidate",subject:"Interview",text_body:"Details",attempts:0}]);
 let sends=0;const worker=createCareersNotificationWorker({pool,sender:async()=>{sends++;return {messageId:"resend_1"};}});
 const result=await worker.runOnce();
 assert.deepEqual(result,{claimed:1,sent:1,failed:0});assert.equal(sends,1);
 assert.ok(calls.some(x=>x.sql.includes("status='sent'")));
});
test("Careers worker records bounded provider failures for retry",async()=>{
 const {pool,calls}=poolWith([{id:"n2",recipient_email:"candidate@example.com",subject:"Interview",text_body:"Details",attempts:2}]);
 const worker=createCareersNotificationWorker({pool,sender:async()=>{throw Object.assign(new Error("Temporary"),{code:"RESEND_TEMPORARY_ERROR"});}});
 const result=await worker.runOnce();
 assert.deepEqual(result,{claimed:1,sent:0,failed:1});
 const update=calls.find(x=>x.sql.includes("last_error_code=$4"));
 assert.ok(update);assert.equal(update.values[3],"RESEND_TEMPORARY_ERROR");
});
