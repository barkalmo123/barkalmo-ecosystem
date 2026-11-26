import test from "node:test";
import assert from "node:assert/strict";
import {createWhatsAppCommerceSender} from "../src/commerce/whatsapp-commerce-sender.js";
test("WhatsApp Cloud sender sends an approved template and captures message ID",async()=>{
 let request;const send=createWhatsAppCommerceSender({token:"test-token",phoneNumberId:"123456789",template:"barkalmo_order_update",fetchImpl:async(url,options)=>(request={url,options},{ok:true,json:async()=>({messages:[{id:"wamid-1"}]})})});
 const result=await send({to:"+254712345678",orderId:"ord-1",eventLabel:"Payment confirmed",storeName:"Shop"});
 assert.equal(result.messageId,"wamid-1");assert.match(request.url,/123456789\/messages/);assert.equal(JSON.parse(request.options.body).template.name,"barkalmo_order_update");
});
test("WhatsApp Cloud sender rejects invalid destinations",async()=>{
 const send=createWhatsAppCommerceSender({token:"test-token",phoneNumberId:"123456789",fetchImpl:async()=>{throw new Error("must not call");}});
 await assert.rejects(()=>send({to:"0712345678",orderId:"ord-1"}),{code:"INVALID_WHATSAPP_DESTINATION"});
});
