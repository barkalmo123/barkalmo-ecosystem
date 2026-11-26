import test from "node:test";
import assert from "node:assert/strict";
import {createPrivateHrDocumentAdapter} from "../src/hr/private-document-adapter.js";
const env={
 BARKALMO_HR_STORAGE_URL:"https://hr-project.supabase.co",
 BARKALMO_HR_STORAGE_SERVICE_ROLE_KEY:"test-service-role-key",
 BARKALMO_HR_STORAGE_BUCKET:"hr-private-documents",
 BARKALMO_HR_MALWARE_SCAN_URL:"https://scanner.example",
 BARKALMO_HR_MALWARE_SCAN_KEY:"test-scanner-key"
};
const response=(body,status=200)=>({ok:status>=200&&status<300,status,headers:new Headers({"content-length":String(body.length)}),arrayBuffer:async()=>body.buffer.slice(body.byteOffset,body.byteOffset+body.byteLength),json:async()=>JSON.parse(new TextDecoder().decode(body))});
test("HR private documents require dedicated storage and malware scanner configuration",async()=>{
 const adapter=createPrivateHrDocumentAdapter({env:{}});
 assert.equal(adapter.configured,false);
 await assert.rejects(()=>adapter.getPrivateFile({fileId:"candidate/file.pdf",ownerId:"candidate"}),{code:"DOCUMENT_STORAGE_NOT_CONFIGURED"});
});
test("HR documents must be stored beneath the verified candidate path",async()=>{
 const adapter=createPrivateHrDocumentAdapter({env,fetchImpl:async()=>{throw new Error("must not fetch");}});
 await assert.rejects(()=>adapter.getPrivateFile({fileId:"another-user/file.pdf",ownerId:"candidate"}),{code:"DOCUMENT_NOT_SECURE"});
 await assert.rejects(()=>adapter.getPrivateFile({fileId:"candidate/../file.pdf",ownerId:"candidate"}),{code:"DOCUMENT_NOT_SECURE"});
});
test("HR private PDF is accepted only after a clean malware verdict",async()=>{
 const pdf=new TextEncoder().encode("%PDF-1.7\nprivate");
 const calls=[];
 const adapter=createPrivateHrDocumentAdapter({env,fetchImpl:async(url,options)=>{calls.push({url,options});return calls.length===1?response(pdf):{ok:true,json:async()=>({status:"clean"})};}});
 const result=await adapter.getPrivateFile({fileId:"candidate/onboarding/file.pdf",ownerId:"candidate"});
 assert.equal(result.status,"scanned_clean");
 assert.equal(result.visibility,"private");
 assert.equal(calls.length,2);
 assert.match(calls[0].url,/hr-private-documents\/candidate\/onboarding\/file.pdf$/);
 assert.equal(calls[0].options.headers.apikey,env.BARKALMO_HR_STORAGE_SERVICE_ROLE_KEY);
 assert.equal(calls[1].options.headers["x-api-key"],env.BARKALMO_HR_MALWARE_SCAN_KEY);
});
test("infected or unavailable scans never return a clean document",async()=>{
 const pdf=new TextEncoder().encode("%PDF-1.7\nprivate");
 let infectedCalls=0;
 const infected=createPrivateHrDocumentAdapter({env,fetchImpl:async()=>++infectedCalls===1?response(pdf):{ok:true,json:async()=>({status:"infected"})}});
 await assert.rejects(()=>infected.getPrivateFile({fileId:"candidate/file.pdf",ownerId:"candidate"}),{code:"DOCUMENT_MALWARE_DETECTED"});
 const unavailable=createPrivateHrDocumentAdapter({env,fetchImpl:async(url)=>url.includes("/storage/")?response(pdf):{ok:false}});
 await assert.rejects(()=>unavailable.getPrivateFile({fileId:"candidate/file.pdf",ownerId:"candidate"}),{code:"DOCUMENT_SCAN_UNAVAILABLE"});
});
test("unsupported extensions and oversized files are rejected",async()=>{
 const adapter=createPrivateHrDocumentAdapter({env,fetchImpl:async()=>{throw new Error("must not fetch");}});
 await assert.rejects(()=>adapter.getPrivateFile({fileId:"candidate/file.exe",ownerId:"candidate"}),{code:"DOCUMENT_TYPE_NOT_ALLOWED"});
 const huge=new Uint8Array(10*1024*1024+1);
 const tooLarge=createPrivateHrDocumentAdapter({env,fetchImpl:async()=>({ok:true,headers:new Headers({"content-length":String(huge.length)})})});
 await assert.rejects(()=>tooLarge.getPrivateFile({fileId:"candidate/file.pdf",ownerId:"candidate"}),{code:"DOCUMENT_TOO_LARGE"});
});

test("HR upload tickets are short-lived, private and scoped to candidate onboarding",async()=>{
 let request;
 const adapter=createPrivateHrDocumentAdapter({env,fetchImpl:async(url,options)=>{request={url,options};return {ok:true,json:async()=>({signedURL:"/object/upload/sign/hr-private-documents/candidate/case/file.pdf",token:"signed-upload-token"})};}});
 const ticket=await adapter.createUploadTicket({ownerId:"candidate",onboardingId:"case-123",filename:"employment.pdf",contentType:"application/pdf",sizeBytes:2048});
 assert.equal(ticket.method,"PUT");
 assert.equal(ticket.expiresIn,7200);
 assert.match(ticket.fileId,/^candidate\/case-123\/[0-9a-f-]+\.pdf$/);
 assert.match(ticket.uploadUrl,/token=signed-upload-token/);
 assert.equal(request.options.method,"POST");
 assert.equal(request.options.headers.apikey,env.BARKALMO_HR_STORAGE_SERVICE_ROLE_KEY);
});
test("HR upload tickets reject unsupported or oversized files before storage calls",async()=>{
 const adapter=createPrivateHrDocumentAdapter({env,fetchImpl:async()=>{throw new Error("must not fetch");}});
 await assert.rejects(()=>adapter.createUploadTicket({ownerId:"candidate",onboardingId:"case-1",filename:"cv.exe",contentType:"application/octet-stream",sizeBytes:100}),{code:"DOCUMENT_TYPE_NOT_ALLOWED"});
 await assert.rejects(()=>adapter.createUploadTicket({ownerId:"candidate",onboardingId:"case-1",filename:"cv.pdf",contentType:"application/pdf",sizeBytes:10*1024*1024+1}),{code:"INVALID_DOCUMENT_UPLOAD"});
});

test("HR download tickets are issued only after a clean scan and expire after five minutes",async()=>{
 const pdf=new TextEncoder().encode("%PDF-1.7\\nprivate");
 const calls=[];
 const adapter=createPrivateHrDocumentAdapter({env,fetchImpl:async(url,options)=>{calls.push({url,options});if(calls.length===1)return response(pdf);if(calls.length===2)return {ok:true,json:async()=>({status:"clean"})};return {ok:true,json:async()=>({signedURL:"/object/sign/hr-private-documents/candidate/case/file.pdf?token=download-token"})};}});
 const ticket=await adapter.createDownloadTicket({fileId:"candidate/case/file.pdf",ownerId:"candidate",onboardingId:"case"});
 assert.equal(ticket.expiresIn,300);
 assert.match(ticket.downloadUrl,/token=download-token/);
 assert.equal(calls.length,3);
 assert.ok(calls[2].url.includes("/storage/v1/object/sign/hr-private-documents/"));
 assert.equal(JSON.parse(calls[2].options.body).expiresIn,300);
});
test("HR download tickets reject a document outside the onboarding case",async()=>{
 const adapter=createPrivateHrDocumentAdapter({env,fetchImpl:async()=>{throw new Error("must not fetch");}});
 await assert.rejects(()=>adapter.createDownloadTicket({fileId:"candidate/other/file.pdf",ownerId:"candidate",onboardingId:"case"}),{code:"DOCUMENT_NOT_SECURE"});
});
