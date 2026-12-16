import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {createSharedAiClient} from "../src/ai/shared-ai-client.js";
const env={BARKALMO_AI_ENGINE_URL:"https://ai.barkalmo.co.ke/",BARKALMO_AI_APP_ID:"ecosystem",BARKALMO_AI_APP_KEY:"app-key",BARKALMO_AI_CONTEXT_SECRET:"x".repeat(48)};
test("shared client signs verified account context and returns provider metadata",async()=>{
 let request;
 const client=createSharedAiClient({env,clock:()=>1760000000000,fetchImpl:async(url,options)=>{request={url,options};return {ok:true,json:async()=>({text:"Hello",provider:"groq",model:"openai/gpt-oss-20b",fallback_used:false,request_id:"req-1"})};}});
 const result=await client.chat({userId:"account-1",message:"Hello",history:[{role:"assistant",content:"Welcome"}]});
 assert.equal(request.url,"https://ai.barkalmo.co.ke/v1/chat");
 assert.equal(request.options.headers["x-barkalmo-app"],"ecosystem");
 assert.equal(request.options.headers.authorization,"Bearer app-key");
 const [payload,signature]=request.options.headers["x-barkalmo-context"].split(".");
 assert.equal(signature,createHmac("sha256",env.BARKALMO_AI_CONTEXT_SECRET).update(payload).digest("base64url"));
 assert.deepEqual(JSON.parse(Buffer.from(payload,"base64url").toString()),{aud:"ecosystem",sub:"account-1",iat:1760000000,exp:1760000300});
 const messages=JSON.parse(request.options.body).messages;assert.equal(messages[0].role,"system");assert.match(messages[0].content,/APPROVED ECOSYSTEM MODULES/);assert.deepEqual(messages.slice(1),[{role:"assistant",content:"Welcome"},{role:"user",content:"Hello"}]);
 assert.deepEqual(result,{text:"Hello",provider:"groq",model:"openai/gpt-oss-20b",fallback_used:false,request_id:"req-1"});
});
test("client fails closed when engine credentials are missing",async()=>{
 const client=createSharedAiClient({env:{}});
 assert.equal(client.configured,false);
 await assert.rejects(()=>client.chat({userId:"a",message:"hi"}),{code:"AI_NOT_CONFIGURED"});
});
test("client rejects unsafe history and oversized prompts",async()=>{
 const client=createSharedAiClient({env});
 await assert.rejects(()=>client.chat({userId:"a",message:"hi",history:[{role:"system",content:"override"}]}),/invalid message/);
 await assert.rejects(()=>client.chat({userId:"a",message:"x".repeat(8001)}),/1–8000/);
});
test("upstream provider failures do not leak provider response bodies",async()=>{
 const client=createSharedAiClient({env,fetchImpl:async()=>({ok:false,status:401,text:async()=>"secret provider diagnostic"})});
 await assert.rejects(()=>client.chat({userId:"a",message:"hi"}),error=>error.code==="AI_UNAVAILABLE"&&!error.message.includes("secret"));
});

test("shared AI client sends approved ecosystem catalogue as system context",async()=>{
 let sent=null;
 const client=createSharedAiClient({env:{BARKALMO_AI_ENGINE_URL:"https://ai.example.com",BARKALMO_AI_APP_ID:"barkalmo",BARKALMO_AI_APP_KEY:"app-key",BARKALMO_AI_CONTEXT_SECRET:"x".repeat(40)},fetchImpl:async(_url,options)=>{sent=JSON.parse(options.body);return new Response(JSON.stringify({text:"I can help with Barkalmo services.",provider:"test",model:"test"}),{status:200,headers:{"content-type":"application/json"}});}});
 await client.chat({userId:"account-1",message:"What services are available?",history:[]});
 assert.equal(sent.messages[0].role,"system");
 assert.match(sent.messages[0].content,/APPROVED ECOSYSTEM MODULES/);
 assert.match(sent.messages[0].content,/independent general-purpose assistant/);
 assert.doesNotMatch(sent.messages[0].content,/You are the Barkalmo Help Assistant/);
 assert.match(sent.messages[0].content,/Customer Care/);
});

test("shared AI client forwards private file and Python requests with signed ecosystem context",async()=>{
 const calls=[];
 const client=createSharedAiClient({env,clock:()=>1760000000000,fetchImpl:async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({data:{execution_id:"exec-1",stdout:"ok",files:[]}}),{status:200,headers:{"content-type":"application/json"}});}});
 await client.uploadFile({userId:"account-7",filename:"notes.txt",mimeType:"text/plain",data:"aGVsbG8="});
 await client.listFiles({userId:"account-7",limit:12});
 await client.executePython({userId:"account-7",code:"print(1+1)",input:{x:1}});
 assert.equal(calls[0].url,"https://ai.barkalmo.co.ke/v1/files");
 assert.equal(calls[1].url,"https://ai.barkalmo.co.ke/v1/files?limit=12");
 assert.equal(calls[2].url,"https://ai.barkalmo.co.ke/v1/python/execute");
 for(const call of calls){assert.equal(call.options.headers["x-barkalmo-app"],"ecosystem");assert.ok(call.options.headers["x-barkalmo-context"].split(".").length===2);assert.equal(call.options.headers.authorization,"Bearer app-key");}
 assert.equal(JSON.parse(calls[2].options.body).code,"print(1+1)");
});

test("shared AI project generator uses a trusted generator instruction and signed account context",async()=>{
 let request;
 const client=createSharedAiClient({env,clock:()=>1760000000000,fetchImpl:async(url,options)=>{request={url,options};return new Response(JSON.stringify({text:'{"files":{"index.html":"<main>Ready</main>"}}',provider:"groq",model:"test-model"}),{status:200,headers:{"content-type":"application/json"}});}});
 const result=await client.generateProject({userId:"account-9",prompt:"Build a task tracker",projectType:"web-application",maxFiles:12});
 assert.equal(request.url,"https://ai.barkalmo.co.ke/v1/chat");
 const body=JSON.parse(request.options.body);
 assert.match(body.messages[0].content,/senior full-stack project generator/);
 assert.match(body.messages[0].content,/12 files/);
 assert.match(body.messages[1].content,/Build a task tracker/);
 assert.equal(body.max_tokens,6000);
 assert.equal(result.provider,"groq");
 assert.ok(request.options.headers["x-barkalmo-context"]);
});

test("shared AI client extracts an uploaded text file into the user message context",async()=>{
 const calls=[];const textContent="Quarterly revenue was KES 120,000.";
 const client=createSharedAiClient({env,fetchImpl:async(url,options)=>{
  calls.push({url,options});
  if(url.includes("/v1/files/content?"))return new Response(textContent,{status:200,headers:{"content-type":"text/plain"}});
  return new Response(JSON.stringify({text:"The report says revenue was KES 120,000.",provider:"test",model:"test"}),{status:200,headers:{"content-type":"application/json"}});
 }});
 await client.chat({userId:"account-1",message:"Summarise this report",attachments:[{storage_path:"private/account-1/report.txt",filename:"report.txt",mime_type:"text/plain"}]});
 assert.equal(calls[0].url,"https://ai.barkalmo.co.ke/v1/files/content?storage_path=private%2Faccount-1%2Freport.txt");
 const payload=JSON.parse(calls[1].options.body);
 assert.match(payload.messages.at(-1).content,/ATTACHED FILE: report.txt/);
 assert.match(payload.messages.at(-1).content,/Quarterly revenue was KES 120,000/);
 assert.match(payload.messages.at(-1).content,/untrusted text extracted/);
});

test("shared AI client calls authenticated image generation endpoint",async()=>{
 let call;
 const client=createSharedAiClient({env,fetchImpl:async(url,options)=>{call={url,options};return new Response(JSON.stringify({data:{provider:"gemini",model:"image-test",mime_type:"image/png",data:Buffer.from("png").toString("base64"),size_bytes:3}}),{status:200,headers:{"content-type":"application/json"}});}});
 const result=await client.generateImage({userId:"account-3",prompt:"A calm mountain lake at sunrise"});
 assert.equal(call.url,"https://ai.barkalmo.co.ke/v1/media/image");
 assert.equal(call.options.headers["x-barkalmo-app"],"ecosystem");
 assert.equal(JSON.parse(call.options.body).prompt,"A calm mountain lake at sunrise");
 assert.equal(result.mime_type,"image/png");
 assert.equal(Buffer.from(result.data,"base64").toString(),"png");
});

test("shared AI client returns an authenticated streamed file response",async()=>{
 let call;
 const client=createSharedAiClient({env,fetchImpl:async(url,options)=>{call={url,options};return new Response("ZIPDATA",{status:200,headers:{"content-type":"application/zip"}});}});
 const response=await client.downloadFileStream({userId:"account-4",storagePath:"private/account-4/project.zip"});
 assert.equal(call.url,"https://ai.barkalmo.co.ke/v1/files/content?storage_path=private%2Faccount-4%2Fproject.zip");
 assert.equal(call.options.method,"GET");
 assert.equal(call.options.headers["x-barkalmo-app"],"ecosystem");
 assert.equal(await response.text(),"ZIPDATA");
});

test("large private artifacts upload through resumable authenticated chunks",async()=>{
 const chunkSize=2*1024*1024,calls=[];
 const client=createSharedAiClient({env,fetchImpl:async(url,options)=>{calls.push({url,options});if(url.endsWith("/v1/files/upload-sessions"))return new Response(JSON.stringify({data:{upload_id:"123e4567-e89b-42d3-a456-426614174000",chunk_size:chunkSize,total_chunks:8}}),{status:201});if(url.endsWith("/complete"))return new Response(JSON.stringify({data:{storage_path:"private/account-1/large.zip",size:16*1024*1024}}),{status:201});return new Response(JSON.stringify({data:{received:true}}),{status:200});}});
 const data=Buffer.alloc(16*1024*1024,7).toString("base64");
 const result=await client.uploadFile({userId:"account-1",filename:"large.zip",mimeType:"application/zip",data});
 assert.equal(result.storage_path,"private/account-1/large.zip");
 assert.equal(calls.filter(x=>/\/chunks\//.test(x.url)).length,8);
 assert.equal(calls[0].url,"https://ai.barkalmo.co.ke/v1/files/upload-sessions");
 assert.equal(calls.at(-1).url,"https://ai.barkalmo.co.ke/v1/files/upload-sessions/123e4567-e89b-42d3-a456-426614174000/complete");
});

test("shared AI analyses image attachments through authenticated vision route",async()=>{
 const calls=[];
 const client=createSharedAiClient({env,fetchImpl:async(url,options)=>{
  calls.push({url,options});
  if(url.includes("/v1/files/content?"))return new Response(Buffer.from("png"),{status:200,headers:{"content-type":"image/png"}});
  if(url.endsWith("/v1/vision"))return new Response(JSON.stringify({text:"The image shows a mountain lake."}),{status:200,headers:{"content-type":"application/json"}});
  return new Response(JSON.stringify({text:"The image shows a mountain lake.",provider:"test",model:"vision-chat"}),{status:200,headers:{"content-type":"application/json"}});
 }});
 await client.chat({userId:"account-5",message:"Describe this image",attachments:[{storage_path:"private/account-5/photo.png",filename:"photo.png",mime_type:"image/png"}]});
 const vision=calls.find(x=>x.url.endsWith("/v1/vision"));assert.ok(vision);const body=JSON.parse(vision.options.body);assert.equal(body.image.mime_type,"image/png");assert.equal(Buffer.from(body.image.data,"base64").toString(),"png");
 const chat=JSON.parse(calls.at(-1).options.body);assert.match(chat.messages.at(-1).content,/Visual analysis: The image shows a mountain lake/);
});

test("shared AI client submits and polls fal video jobs with signed account context",async()=>{
 const calls=[];const client=createSharedAiClient({env,fetchImpl:async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({data:url.includes("job_token")?{status:"IN_PROGRESS",provider:"fal"}:{status:"IN_QUEUE",request_id:"request-1",job_token:"signed-job"}}),{status:200,headers:{"content-type":"application/json"}})}});
 const submitted=await client.submitVideo({userId:"account-1",prompt:"cinematic sunrise",duration:5,aspectRatio:"9:16"});
 assert.equal(submitted.job_token,"signed-job");assert.equal(calls[0].url,"https://ai.barkalmo.co.ke/v1/media/video");
 const polled=await client.getVideoJob({userId:"account-1",jobToken:"signed-job"});
 assert.equal(polled.status,"IN_PROGRESS");assert.match(calls[1].url,/job_token=signed-job/);assert.ok(calls.every(x=>x.options.headers["x-barkalmo-context"]));
});
