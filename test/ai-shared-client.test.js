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
 assert.deepEqual(JSON.parse(request.options.body).messages,[{role:"assistant",content:"Welcome"},{role:"user",content:"Hello"}]);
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
