import test from "node:test";
import assert from "node:assert/strict";
import {createResendCareersNotificationSender} from "../src/careers/resend-careers-notification-sender.js";

test("Careers sender escapes untrusted candidate content and sends through Resend",async()=>{
 let sent;
 const sender=createResendCareersNotificationSender({apiKey:"re_test_key_123456789",from:"Barkalmo <careers@barkalmo.co.ke>",appUrl:"https://barkalmo.co.ke",fetchImpl:async(url,options)=>{sent={url,options};return {ok:true,json:async()=>({id:"msg_123"})};}});
 const result=await sender({digitalPathEnabled:true,to:"candidate@example.com",displayName:"<script>alert(1)</script>",subject:"Interview scheduled",textBody:"Interview details\n<script>unsafe</script>"});
 assert.equal(result.messageId,"msg_123");
 const payload=JSON.parse(sent.options.body);
 assert.equal(sent.url,"https://api.resend.com/emails");
 assert.ok(payload.html.includes("&lt;script&gt;"));
 assert.ok(payload.html.includes("https://barkalmo.co.ke/digital/careers/candidate-workspace.html"));
 assert.ok(!payload.html.includes("<script>"));
 assert.equal(payload.to[0],"candidate@example.com");
});

test("Careers sender rejects invalid recipient and untrusted app origins",async()=>{
 assert.throws(()=>createResendCareersNotificationSender({apiKey:"re_test_key_123456789",from:"Barkalmo <careers@barkalmo.co.ke>",appUrl:"http://ecosystem.barkalmo.co.ke"}));
 const sender=createResendCareersNotificationSender({apiKey:"re_test_key_123456789",from:"Barkalmo <careers@barkalmo.co.ke>",appUrl:"https://barkalmo.co.ke",fetchImpl:async()=>({ok:true,json:async()=>({id:"x"})})});
 await assert.rejects(()=>sender({to:"bad",subject:"Valid subject",textBody:"Body"}),{code:"INVALID_DELIVERY"});
});

test("recruiter notifications link to the recruiter workspace only",async()=>{
 let sent;
 const sender=createResendCareersNotificationSender({apiKey:"re_test_key_123456789",from:"Barkalmo <careers@barkalmo.co.ke>",appUrl:"https://barkalmo.co.ke",fetchImpl:async(url,options)=>{sent=JSON.parse(options.body);return {ok:true,json:async()=>({id:"msg_recruiter"})};}});
 await sender({to:"recruiter@example.com",subject:"New Barkalmo Careers application",textBody:"Review the new application.",workspacePath:"/careers/recruiter/",digitalPathEnabled:true});
 assert.ok(sent.html.includes("https://barkalmo.co.ke/digital/careers/recruiter/"));
 assert.ok(sent.text.includes("https://barkalmo.co.ke/digital/careers/recruiter/"));
 await assert.rejects(()=>sender({to:"recruiter@example.com",subject:"New Barkalmo Careers application",textBody:"Review the new application.",workspacePath:"https://evil.example"}),{code:"INVALID_WORKSPACE_PATH"});
});

test("Careers notification links stay on the legacy path until the digital edge is enabled",async()=>{
 let sent;
 const sender=createResendCareersNotificationSender({apiKey:"re_test_key_123456789",from:"Barkalmo <careers@barkalmo.co.ke>",appUrl:"https://ecosystem.barkalmo.co.ke",fetchImpl:async(url,options)=>{sent=JSON.parse(options.body);return {ok:true,json:async()=>({id:"msg_legacy"})};}});
 await sender({to:"candidate@example.com",subject:"Application update",textBody:"Your application has an update.",digitalPathEnabled:false});
 assert.ok(sent.html.includes("https://ecosystem.barkalmo.co.ke/candidate-workspace.html"));
});
