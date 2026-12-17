import test from "node:test";
import assert from "node:assert/strict";
import {createResendSharedNotificationSender} from "../src/notifications/resend-shared-notification-sender.js";

test("shared Resend sender delivers plain-text and escaped HTML transactional notice",async()=>{
 let request;
 const sender=createResendSharedNotificationSender({apiKey:"resend_test_key_123",from:"Barkalmo <notifications@barkalmo.co.ke>",appUrl:"https://barkalmo.co.ke",fetchImpl:async(url,options)=>{request={url,options};return{ok:true,json:async()=>({id:"re_123"})};}});
 const result=await sender({to:"investor@example.com",displayName:"A <Investor>",subject:"Loan request received",textBody:"Your loan request is pending review."});
 assert.equal(result.messageId,"re_123");
 assert.equal(request.url,"https://api.resend.com/emails");
 const payload=JSON.parse(request.options.body);
 assert.equal(payload.to[0],"investor@example.com");
 assert.match(payload.html,/A &lt;Investor&gt;/);
 assert.match(payload.text,/Barkalmo account/);
});

test("shared Resend sender rejects invalid recipients and unclean app URLs",async()=>{
 const sender=createResendSharedNotificationSender({apiKey:"resend_test_key_123",from:"Barkalmo <notifications@barkalmo.co.ke>",appUrl:"https://barkalmo.co.ke",fetchImpl:async()=>{throw new Error("should not run");}});
 await assert.rejects(()=>sender({to:"not-an-email",subject:"Hi",textBody:"Message"}),{code:"INVALID_DELIVERY"});
 assert.throws(()=>createResendSharedNotificationSender({apiKey:"resend_test_key_123",from:"Barkalmo <notifications@barkalmo.co.ke>",appUrl:"http://barkalmo.co.ke"}),/HTTPS/);
});
