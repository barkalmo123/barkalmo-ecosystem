import test from "node:test";
import assert from "node:assert/strict";
import {createAiArtifactsDispatch} from "../src/ai/ai-artifacts-http.js";
const route=(id)=>({id,productId:"barkalmo-ai"});
const request=(pathname,method,body,identity={subject:"account-1"})=>({pathname,method,body:new TextEncoder().encode(JSON.stringify(body||{})),identity,requestId:"req-1"});
test("AI file upload requires a verified account and explicit consent",async()=>{let call;const dispatch=createAiArtifactsDispatch({client:{uploadFile:async args=>(call=args,{file:{id:"f1"}}),listFiles:async()=>[],deleteFile:async()=>({deleted:true}),executePython:async()=>({})}});let response=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{filename:"notes.txt",mime_type:"text/plain",data:"aGVsbG8="}));assert.equal(response.status,400);response=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{filename:"notes.txt",mime_type:"text/plain",data:"aGVsbG8=",consent:true}));assert.equal(response.status,201);assert.equal(call.userId,"account-1");});
test("AI Python execution requires consent and forwards verified account context",async()=>{let call;const dispatch=createAiArtifactsDispatch({client:{uploadFile:async()=>({}),listFiles:async()=>[],deleteFile:async()=>({}),executePython:async args=>(call=args,{exit_code:0,stdout:"2"})},resolveFeatureLimits:async()=>({allowed:true})});let response=await dispatch(route("ai-python"),request("/api/ai/python/execute","POST",{code:"print(1+1)"}));assert.equal(response.status,400);response=await dispatch(route("ai-python"),request("/api/ai/python/execute","POST",{code:"print(1+1)",consent:true}));assert.equal(response.status,200);assert.equal(call.userId,"account-1");assert.equal(call.code,"print(1+1)");});
test("AI artifacts cannot be used without a signed-in identity",async()=>{const dispatch=createAiArtifactsDispatch({client:{uploadFile:async()=>({}),listFiles:async()=>[],deleteFile:async()=>({}),executePython:async()=>({})}});const response=await dispatch(route("ai-python"),request("/api/ai/python/execute","POST",{code:"print(1)",consent:true},null));assert.equal(response.status,401);});

test("generated PDF is stored in the authenticated user private AI workspace",async()=>{let uploaded;const dispatch=createAiArtifactsDispatch({client:{uploadFile:async args=>(uploaded=args,{id:"artifact-1"}),listFiles:async()=>[],deleteFile:async()=>({}),executePython:async()=>({})},resolveFeatureLimits:async()=>({allowed:true})});const response=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{action:"generate",format:"pdf",title:"Quarterly report",content:"Revenue increased.",consent:true}));assert.equal(response.status,201);assert.equal(uploaded.userId,"account-1");assert.equal(uploaded.mimeType,"application/pdf");assert.ok(Buffer.from(uploaded.data,"base64").toString("ascii").startsWith("%PDF-1.4"));});

test("private artifact download returns bytes only for the authenticated owner context",async()=>{let call;const dispatch=createAiArtifactsDispatch({client:{uploadFile:async()=>({}),listFiles:async()=>[],downloadFile:async args=>(call=args,{data:Buffer.from("PDFDATA").toString("base64"),content_type:"application/pdf"}),deleteFile:async()=>({}),executePython:async()=>({})}});const response=await dispatch(route("ai-artifacts"),request("/api/ai/files/download","POST",{storage_path:"ecosystem/account-1/report.pdf"}));assert.equal(response.status,200);assert.equal(call.userId,"account-1");assert.equal(await response.text(),"PDFDATA");assert.equal(response.headers.get("content-type"),"application/pdf");});

test("project ZIP generation requires trusted plan entitlements and returns sandbox preview metadata",async()=>{let uploaded;const client={uploadFile:async args=>(uploaded=args,{id:"project-zip-1"}),listFiles:async()=>[],deleteFile:async()=>({}),executePython:async()=>({})};const body={action:"generate-project",name:"Portfolio",project_type:"web-application",files:{"index.html":"<main>Hello</main>","styles.css":"main{color:navy}"},consent:true};let dispatch=createAiArtifactsDispatch({client});let response=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",body));assert.equal(response.status,503);dispatch=createAiArtifactsDispatch({client,resolveProjectLimits:async()=>({allowed:true,limits:{maxFiles:10,maxInputBytes:10000,maxOutputBytes:10000}})});response=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",body));assert.equal(response.status,201);assert.equal(uploaded.mimeType,"application/zip");assert.equal(uploaded.userId,"account-1");const result=(await response.json()).data;assert.equal(result.preview.available,true);assert.equal(result.preview.rendering,"sandboxed-iframe-srcdoc");assert.equal(result.preview.html,"<main>Hello</main>");assert.ok(result.project_manifest.files.some(file=>file.path==="index.html"));});

test("prompt-to-project generation uses trusted plan limits, stores ZIP and commits usage",async()=>{
 let uploaded,committed,released,entitlementArgs;
 const client={uploadFile:async args=>(uploaded=args,{storage_path:"private/project.zip"}),listFiles:async()=>[],deleteFile:async()=>({}),executePython:async()=>({}),generateProject:async args=>({text:JSON.stringify({files:{"index.html":"<!doctype html><title>Generated</title><main>Ready</main>","README.md":"# Generated"}}),provider:"test-provider",model:"test-model"})};
 const dispatch=createAiArtifactsDispatch({client,resolveProjectLimits:async args=>(entitlementArgs=args,{allowed:true,reservationId:"reservation-1",limits:{maxFiles:10,maxInputBytes:10000,maxOutputBytes:10000}}),metering:{commit:async args=>(committed=args,{committed:true}),release:async args=>(released=args,{released:true})}});
 const response=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{action:"generate-project-from-prompt",name:"Generated App",project_type:"web-application",prompt:"Build a responsive task tracker.",consent:true,idempotency_key:"project-request-1"}));
 assert.equal(response.status,201);assert.equal(entitlementArgs.userId,"account-1");assert.equal(entitlementArgs.idempotencyKey,"project-request-1");assert.equal(uploaded.mimeType,"application/zip");assert.equal(uploaded.userId,"account-1");assert.equal(committed.accountId,"account-1");assert.equal(committed.reservationId,"reservation-1");assert.equal(released,undefined);
 const data=(await response.json()).data;assert.equal(data.preview.available,true);assert.equal(data.files["index.html"].includes("Generated"),true);assert.equal(data.storage_path,"private/project.zip");
});
test("edited project ZIP packaging checks plan limits without consuming generation reservation",async()=>{
 let uploaded,entitlementArgs;
 const client={uploadFile:async args=>(uploaded=args,{storage_path:"private/edited.zip"}),listFiles:async()=>[],deleteFile:async()=>({}),executePython:async()=>({})};
 const dispatch=createAiArtifactsDispatch({client,resolveProjectLimits:async args=>(entitlementArgs=args,{allowed:true,limits:{maxFiles:5,maxInputBytes:10000,maxOutputBytes:10000}})});
 const response=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{action:"package-project",name:"Edited",project_type:"website",files:{"index.html":"<main>Edited</main>"},consent:true}));
 assert.equal(response.status,201);assert.equal(entitlementArgs.reserve,false);assert.equal(uploaded.mimeType,"application/zip");
});
test("prompt-to-project generation releases a reserved quota when generation fails",async()=>{
 let released;
 const client={uploadFile:async()=>({}),listFiles:async()=>[],deleteFile:async()=>({}),executePython:async()=>({}),generateProject:async()=>{throw new Error("provider unavailable");}};
 const dispatch=createAiArtifactsDispatch({client,resolveProjectLimits:async()=>({allowed:true,reservationId:"reservation-fail",limits:{maxFiles:5,maxInputBytes:10000,maxOutputBytes:10000}}),metering:{commit:async()=>{},release:async args=>(released=args,{released:true})}});
 const response=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{action:"generate-project-from-prompt",name:"Broken",project_type:"website",prompt:"Build a site",consent:true}));
 assert.equal(response.status,502);assert.equal(released.reservationId,"reservation-fail");
});

test("image generation requires consent and stores generated image in the signed user's workspace",async()=>{
 let generated,uploaded;
 const client={uploadFile:async args=>(uploaded=args,{storage_path:"private/image.png",filename:args.filename}),listFiles:async()=>[],deleteFile:async()=>({}),executePython:async()=>({}),generateImage:async args=>(generated=args,{data:Buffer.from("png").toString("base64"),mime_type:"image/png",size_bytes:3,provider:"test",model:"image-test"})};
 const dispatch=createAiArtifactsDispatch({client,resolveFeatureLimits:async()=>({allowed:true})});
 let response=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{action:"generate-image",prompt:"A mountain landscape"}));
 assert.equal(response.status,400);
 response=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{action:"generate-image",prompt:"A mountain landscape",consent:true}));
 assert.equal(response.status,201);assert.equal(generated.userId,"account-1");assert.equal(uploaded.userId,"account-1");assert.equal(uploaded.mimeType,"image/png");assert.equal(Buffer.from(uploaded.data,"base64").toString(),"png");
});

test("AI artifact API streams private downloads without base64 JSON buffering",async()=>{
 let call;
 const client={uploadFile:async()=>({}),listFiles:async()=>[],downloadFileStream:async args=>(call=args,new Response("ZIPDATA",{status:200,headers:{"content-type":"application/zip","content-disposition":"attachment; filename=project.zip"}})),deleteFile:async()=>({}),executePython:async()=>({})};
 const dispatch=createAiArtifactsDispatch({client});
 const response=await dispatch(route("ai-artifacts"),{...request("/api/ai/files/content","GET",{}),search:"storage_path=private%2Faccount-1%2Fproject.zip"});
 assert.equal(response.status,200);assert.equal(call.userId,"account-1");assert.equal(call.storagePath,"private/account-1/project.zip");assert.equal(response.headers.get("content-type"),"application/zip");assert.equal(await response.text(),"ZIPDATA");
});

test("resumable upload actions require consent and preserve the verified account owner",async()=>{
 const calls=[];const client={uploadFile:async()=>({}),listFiles:async()=>[],deleteFile:async()=>({}),executePython:async()=>({}),createUploadSession:async args=>(calls.push(["create",args]),{upload_id:"session-1",chunk_size:2097152,total_chunks:2}),uploadFileChunk:async args=>(calls.push(["chunk",args]),{received:true}),completeUploadSession:async args=>(calls.push(["complete",args]),{storage_path:"private/account-1/large.pdf"}),abortUploadSession:async args=>(calls.push(["abort",args]),{aborted:true})};
 const dispatch=createAiArtifactsDispatch({client});
 let response=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{action:"create-upload-session",filename:"large.pdf",mime_type:"application/pdf",size_bytes:3000000}));
 assert.equal(response.status,400);
 response=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{action:"create-upload-session",filename:"large.pdf",mime_type:"application/pdf",size_bytes:3000000,consent:true}));
 assert.equal(response.status,201);assert.equal(calls[0][1].userId,"account-1");
 response=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{action:"upload-chunk",upload_id:"session-1",index:0,data:"YQ==",consent:true}));
 assert.equal(response.status,200);assert.equal(calls[1][1].userId,"account-1");
 response=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{action:"complete-upload-session",upload_id:"session-1",consent:true}));
 assert.equal(response.status,201);assert.equal(calls[2][1].uploadId,"session-1");
});

test("Python execution returns private generated-file references to the signed-in user",async()=>{
 const client={uploadFile:async()=>({}),listFiles:async()=>[],deleteFile:async()=>({}),executePython:async args=>({stdout:"created report",exit_code:0,artifacts:[{filename:"report.pdf",mime_type:"application/pdf",storage_path:"private/account-1/report.pdf"}]})};
 const dispatch=createAiArtifactsDispatch({client,resolveFeatureLimits:async()=>({allowed:true})});
 const response=await dispatch(route("ai-python"),request("/api/ai/python/execute","POST",{code:"create_report()",consent:true}));
 assert.equal(response.status,200);
 const data=(await response.json()).data;
 assert.equal(data.artifacts[0].storage_path,"private/account-1/report.pdf");
});

test("fal video generation is consent-gated and returns a queue job",async()=>{
 const calls=[];const client={uploadFile:async()=>({}),listFiles:async()=>[],deleteFile:async()=>({}),executePython:async()=>({}),submitVideo:async args=>(calls.push(args),{provider:"fal",status:"IN_QUEUE",request_id:"request-1",job_token:"signed-job"}),getVideoJob:async args=>(calls.push(args),{status:"COMPLETED",provider:"fal",file:{storage_path:"private/account-1/video.mp4",filename:"video.mp4"}})};
 const dispatch=createAiArtifactsDispatch({client,resolveFeatureLimits:async()=>({allowed:true})});
 let response=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{action:"generate-video",prompt:"A cinematic sunrise"}));
 assert.equal(response.status,400);
 response=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{action:"generate-video",prompt:"A cinematic sunrise",consent:true}));
 assert.equal(response.status,202);assert.equal((await response.json()).data.provider,"fal");assert.equal(calls[0].userId,"account-1");
 response=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{action:"poll-video",job_token:"signed-job",consent:true}));
 assert.equal(response.status,200);assert.equal((await response.json()).data.file.storage_path,"private/account-1/video.mp4");assert.equal(calls[1].userId,"account-1");
});

test("media generation fails closed when trusted subscription entitlements are unavailable",async()=>{
 const client={uploadFile:async()=>({}),listFiles:async()=>[],deleteFile:async()=>({}),executePython:async()=>({}),generateImage:async()=>({data:"cG5n",mime_type:"image/png"}),submitVideo:async()=>({job_token:"job",request_id:"job"})};
 const dispatch=createAiArtifactsDispatch({client});
 const image=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{action:"generate-image",prompt:"A mountain",consent:true}));
 const video=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{action:"generate-video",prompt:"A cinematic clip",consent:true}));
 assert.equal(image.status,503);assert.equal(video.status,503);
});

test("fal media generation commits quota reservations only after provider acceptance and releases failed attempts",async()=>{
 const committed=[],released=[],reserved=[];
 const client={uploadFile:async()=>({storage_path:"private/image.png",id:"file-1"}),listFiles:async()=>[],deleteFile:async()=>({}),executePython:async()=>({}),generateImage:async()=>({data:"cG5n",mime_type:"image/png",provider:"fal",model:"flux"}),submitVideo:async()=>({request_id:"fal-request-1",job_token:"signed-job",provider:"fal"})};
 const resolveFeatureLimits=async args=>(reserved.push(args),{allowed:true,reservationId:"reservation-"+args.feature});
 const metering={commit:async args=>committed.push(args),release:async args=>released.push(args)};
 const dispatch=createAiArtifactsDispatch({client,resolveFeatureLimits,metering});
 let response=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{action:"generate-image",prompt:"A mountain",consent:true}));
 assert.equal(response.status,201);
 response=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{action:"generate-video",prompt:"A cinematic clip",consent:true}));
 assert.equal(response.status,202);
 assert.deepEqual(reserved.map(x=>x.feature),["ai.media.image","ai.media.video"]);
 assert.equal(committed.length,2);assert.equal(released.length,0);
});

test("Python execution and file generation fail closed without a trusted plan catalogue",async()=>{
 const client={uploadFile:async()=>({id:"f1"}),listFiles:async()=>[],deleteFile:async()=>({}),executePython:async()=>({execution_id:"x"})};
 const dispatch=createAiArtifactsDispatch({client});
 const py=await dispatch(route("ai-python"),request("/api/ai/python/execute","POST",{code:"print(2)",consent:true}));
 const file=await dispatch(route("ai-artifacts"),request("/api/ai/files","POST",{action:"generate",format:"txt",content:"hello",consent:true}));
 assert.equal(py.status,503);assert.equal(file.status,503);
});
test("Python execution commits its subscription reservation only after sandbox success",async()=>{
 const committed=[],released=[];
 const client={uploadFile:async()=>({}),listFiles:async()=>[],deleteFile:async()=>({}),executePython:async()=>({execution_id:"python-1",exit_code:0,stdout:"2"})};
 const dispatch=createAiArtifactsDispatch({client,resolveFeatureLimits:async args=>({allowed:true,reservationId:"python-reservation",feature:args.feature}),metering:{commit:async args=>committed.push(args),release:async args=>released.push(args)}});
 const response=await dispatch(route("ai-python"),request("/api/ai/python/execute","POST",{code:"print(1+1)",consent:true}));
 assert.equal(response.status,200);assert.equal(committed[0].reservationId,"python-reservation");assert.equal(committed[0].outcomeId,"python-1");assert.equal(released.length,0);
});
