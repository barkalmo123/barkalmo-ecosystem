import test from "node:test";
import assert from "node:assert/strict";
import {createAfricaTalkingCommerceSmsSender} from "../src/commerce/africastalking-commerce-sms-sender.js";
test("Africa's Talking sender submits an international number and records message ID",async()=>{
 let request;const send=createAfricaTalkingCommerceSmsSender({username:"sandbox",apiKey:"test-api-key",fetchImpl:async(url,options)=>(request={url,options},{ok:true,json:async()=>({SMSMessageData:{Recipients:[{status:"Success",messageId:"ATX-1"}]}})})});
 const result=await send({to:"+254712345678",text:"Order received"});
 assert.equal(result.messageId,"ATX-1");assert.match(request.url,/africastalking/);assert.match(request.options.body,/254712345678/);
});
test("Africa's Talking sender rejects invalid destinations",async()=>{
 const send=createAfricaTalkingCommerceSmsSender({username:"sandbox",apiKey:"test-api-key",fetchImpl:async()=>{throw new Error("must not call");}});
 await assert.rejects(()=>send({to:"0712345678",text:"Update"}),{code:"INVALID_SMS"});
});
