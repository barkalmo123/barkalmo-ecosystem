import test from "node:test";
import assert from "node:assert/strict";
import {createCommerceChannelDeliveryWorker} from "../src/commerce/commerce-channel-delivery-worker.js";
function fakePool(rows){const calls=[];return{calls,pool:{async connect(){return{async query(sql,args){calls.push({sql,args});if(String(sql).includes("select d.delivery_id"))return{rows};return{rows:[],rowCount:1};},release(){}};}}};}
test("channel worker sends queued SMS and WhatsApp with provider IDs",async()=>{
 const {pool,calls}=fakePool([
  {delivery_id:"sms-1",notification_id:"n1",channel:"sms",destination:"+254712345678",payload:{text:"Order received"},attempts:0},
  {delivery_id:"wa-1",notification_id:"n1",channel:"whatsapp",destination:"+254712345678",payload:{orderId:"ord-1",eventLabel:"Payment confirmed",storeName:"Shop"},attempts:0}
 ]);
 const sent=[];const worker=createCommerceChannelDeliveryWorker({pool,smsSender:async x=>(sent.push(["sms",x]),{messageId:"sms-id"}),whatsappSender:async x=>(sent.push(["whatsapp",x]),{messageId:"wa-id"})});
 assert.deepEqual(await worker.runOnce(),{claimed:2,sent:2,failed:0,skipped:0});
 assert.equal(sent.length,2);assert.ok(calls.filter(c=>c.sql.includes("status='sent'")).length===2);
});
test("channel worker retries provider failures with bounded backoff",async()=>{
 const {pool,calls}=fakePool([{delivery_id:"sms-2",notification_id:"n2",channel:"sms",destination:"+254712345678",payload:{text:"Update"},attempts:1}]);
 const worker=createCommerceChannelDeliveryWorker({pool,smsSender:async()=>{throw Object.assign(new Error("temporary"),{code:"AFRICASTALKING_TEMPORARY_ERROR"});}});
 assert.deepEqual(await worker.runOnce(),{claimed:1,sent:0,failed:1,skipped:0});
 const failed=calls.find(c=>c.sql.includes("last_error_code=$5"));assert.equal(failed.args[4],"AFRICASTALKING_TEMPORARY_ERROR");
});
