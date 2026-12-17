import test from "node:test";
import assert from "node:assert/strict";
import {createSharedNotificationWorker} from "../src/notifications/shared-notification-worker.js";

test("shared worker claims and sends queued transactional email",async()=>{
 const calls=[],sent=[];
 const row={delivery_id:"d1",notification_id:"n1",account_id:"acct-1",attempts:0,template_id:"investor.loan_application_status",variables:{status:"pending_review"},title:"Loan request received",body:"Your loan request is pending review.",email:"investor@example.com",display_name:"Investor"};
 const pool={connect:async()=>({query:async(sql,params=[])=>{calls.push({sql,params});if(sql.includes("select d.delivery_id"))return{rows:[row],rowCount:1};return{rows:[],rowCount:1};},release(){}})};
 const worker=createSharedNotificationWorker({pool,sender:async message=>{sent.push(message);return{messageId:"email-1"};}});
 const result=await worker.runOnce();
 assert.deepEqual(result,{claimed:1,sent:1,failed:0});
 assert.equal(sent[0].to,"investor@example.com");
 assert.equal(sent[0].subject,"Loan request received");
 assert.ok(calls.some(call=>call.sql.includes("set status='sent'")));
});

test("shared worker runs reminder scheduler before claiming deliveries",async()=>{
 const order=[];
 const pool={connect:async()=>({query:async(sql)=>{if(sql.includes("select d.delivery_id")){order.push("claim");return{rows:[],rowCount:0};}return{rows:[],rowCount:0};},release(){}})};
 const worker=createSharedNotificationWorker({pool,beforeRun:async()=>order.push("schedule"),sender:async()=>({messageId:"unused"})});
 await worker.runOnce();
 assert.deepEqual(order,["schedule","claim"]);
});
