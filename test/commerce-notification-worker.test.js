import test from "node:test";
import assert from "node:assert/strict";
import {createCommerceNotificationWorker} from "../src/commerce/commerce-notification-worker.js";
import {createResendCommerceNotificationSender} from "../src/commerce/resend-commerce-notification-sender.js";

function poolWith(rows){const calls=[];const pool={async connect(){return{async query(sql,values){calls.push({sql,values});if(String(sql).includes("select n.notification_id"))return{rows};return{rows:[],rowCount:1};},release(){}};}};return{pool,calls};}
test("commerce notification worker claims and sends order confirmation",async()=>{
 const {pool,calls}=poolWith([{notification_id:"n1",event_type:"order_received",attempts:0,order_id:"ord-123",currency:"KES",total_minor:12500,payment_status:"unpaid",fulfilment_status:"new",email:"buyer@example.test",display_name:"Buyer",store_name:"Shop"}]);
 let sent;const worker=createCommerceNotificationWorker({pool,sender:async message=>{sent=message;return{messageId:"resend-1"};}});
 assert.deepEqual(await worker.runOnce(),{claimed:1,sent:1,failed:0});
 assert.equal(sent.to,"buyer@example.test");assert.match(sent.subject,/received/i);assert.match(sent.textBody,/ord-123/);
 assert.ok(calls.some(x=>x.sql.includes("status='sent'")));
});
test("commerce notification worker retries provider failures with a bounded code",async()=>{
 const {pool,calls}=poolWith([{notification_id:"n2",event_type:"payment_confirmed",attempts:1,order_id:"ord-124",currency:"KES",total_minor:5000,payment_status:"paid",fulfilment_status:"new",email:"buyer@example.test",display_name:"Buyer",store_name:"Shop"}]);
 const worker=createCommerceNotificationWorker({pool,sender:async()=>{throw Object.assign(new Error("temporary"),{code:"RESEND_TEMPORARY_ERROR"});}});
 assert.deepEqual(await worker.runOnce(),{claimed:1,sent:0,failed:1});
 const update=calls.find(x=>x.sql.includes("last_error_code=$5"));assert.ok(update);assert.equal(update.values[4],"RESEND_TEMPORARY_ERROR");
});
test("commerce Resend sender escapes untrusted recipient display name and uses customer orders URL",async()=>{
 let sent;const sender=createResendCommerceNotificationSender({apiKey:"re_test_key_123456789",from:"Barkalmo <orders@barkalmo.co.ke>",appUrl:"https://ecosystem.barkalmo.co.ke",fetchImpl:async(url,options)=>{sent={url,options};return{ok:true,json:async()=>({id:"msg-1"})};}});
 const result=await sender({to:"buyer@example.test",displayName:"<img src=x>",subject:"Order update",textBody:"Order received"});
 assert.equal(result.messageId,"msg-1");const payload=JSON.parse(sent.options.body);assert.ok(payload.html.includes("&lt;img"));assert.ok(!payload.html.includes("<img"));assert.match(payload.text,/customer-dashboard/);
});
test("commerce Resend sender rejects invalid recipients and non-HTTPS app URL",async()=>{
 assert.throws(()=>createResendCommerceNotificationSender({apiKey:"re_test_key_123456789",from:"Barkalmo <orders@barkalmo.co.ke>",appUrl:"http://ecosystem.barkalmo.co.ke"}));
 const sender=createResendCommerceNotificationSender({apiKey:"re_test_key_123456789",from:"Barkalmo <orders@barkalmo.co.ke>",appUrl:"https://ecosystem.barkalmo.co.ke",fetchImpl:async()=>({ok:true,json:async()=>({id:"x"})})});
 await assert.rejects(()=>sender({to:"bad",subject:"Order update",textBody:"Body"}),{code:"INVALID_DELIVERY"});
});
