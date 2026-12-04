import test from "node:test";
import assert from "node:assert/strict";
import {createCodeStudioRuntimeDispatch} from "../src/code-studio/runtime-http.js";
const route={id:"code-studio-runtime-jobs",productId:"code-studio"};
const request=(method,pathname,body,identity={subject:"verified-account-uuid"})=>({method,pathname,body:body===undefined?null:new TextEncoder().encode(JSON.stringify(body)),identity,requestId:"runtime-test-12345678"});
test("runtime submission uses verified identity and keeps worker token server-side",async()=>{
 let call;const dispatch=createCodeStudioRuntimeDispatch({env:{BARKALMO_EXECUTION_GATEWAY_URL:"https://worker.example",BARKALMO_EXECUTION_GATEWAY_TOKEN:"private"},fetchImpl:async(url,options)=>{call={url,options};return new Response(JSON.stringify({job_id:"123e4567-e89b-12d3-a456-426614174000",status:"completed"}),{status:200});}});
 const response=await dispatch(route,request("POST","/api/code-studio/runtime/jobs",{language:"cpp",source:"int main(){}"}));
 assert.equal(response.status,202);assert.equal((await response.json()).jobToken,"123e4567-e89b-12d3-a456-426614174000");
 assert.equal(call.url,"https://worker.example/v1/jobs");assert.equal(call.options.headers.authorization,"Bearer private");
 assert.equal(JSON.parse(call.options.body).owner_id,"verified-account-uuid");
});
test("runtime result lookup scopes the job to the verified account",async()=>{
 let call;const dispatch=createCodeStudioRuntimeDispatch({env:{BARKALMO_EXECUTION_GATEWAY_URL:"https://worker.example",BARKALMO_EXECUTION_GATEWAY_TOKEN:"private"},fetchImpl:async(url,options)=>{call={url,options};return new Response(JSON.stringify({status:"completed",stdout:"ok",exit_code:0}),{status:200});}});
 const response=await dispatch(route,request("GET","/api/code-studio/runtime/jobs/123e4567-e89b-12d3-a456-426614174000"));
 assert.equal(response.status,200);assert.equal(call.options.headers["x-barkalmo-owner-id"],"verified-account-uuid");
 assert.equal((await response.json()).stdout,"ok");
});
test("Render hostname-only worker bindings are normalized to HTTPS",async()=>{
 let calledUrl;
 const dispatch=createCodeStudioRuntimeDispatch({env:{BARKALMO_EXECUTION_GATEWAY_URL:"barkalmo-runtime-worker-7ce8.onrender.com",BARKALMO_EXECUTION_GATEWAY_TOKEN:"private"},fetchImpl:async(url)=>{calledUrl=url;return new Response(JSON.stringify({job_id:"123e4567-e89b-12d3-a456-426614174000"}),{status:200});}});
 const response=await dispatch(route,request("POST","/api/code-studio/runtime/jobs",{language:"c",source:"int main(){}"}));
 assert.equal(response.status,202);
 assert.equal(calledUrl,"https://barkalmo-runtime-worker-7ce8.onrender.com/v1/jobs");
});
test("worker URL rejects insecure remote origins and URL injection",async()=>{
 for(const value of ["http://worker.example","https://user:pass@worker.example","https://worker.example/path","https://worker.example?override=1"]){
  const dispatch=createCodeStudioRuntimeDispatch({env:{BARKALMO_EXECUTION_GATEWAY_URL:value,BARKALMO_EXECUTION_GATEWAY_TOKEN:"private"},fetchImpl:async()=>{throw new Error("must not call");}});
  const response=await dispatch(route,request("POST","/api/code-studio/runtime/jobs",{language:"c",source:"int main(){}"}));
  assert.equal(response.status,503);
  assert.equal((await response.json()).error.code,"RUNTIME_NOT_CONFIGURED");
 }
});
test("runtime endpoint fails closed when worker credentials are missing",async()=>{
 const dispatch=createCodeStudioRuntimeDispatch({env:{},fetchImpl:async()=>{throw new Error("must not call");}});
 const response=await dispatch(route,request("POST","/api/code-studio/runtime/jobs",{language:"c",source:"int main(){}"}));
 assert.equal(response.status,503);assert.equal((await response.json()).error.code,"RUNTIME_NOT_CONFIGURED");
});
test("runtime rejects unsupported languages and oversized source before upstream calls",async()=>{
 let called=false;const dispatch=createCodeStudioRuntimeDispatch({env:{BARKALMO_EXECUTION_GATEWAY_URL:"https://worker.example",BARKALMO_EXECUTION_GATEWAY_TOKEN:"private"},fetchImpl:async()=>{called=true;}});
 assert.equal((await dispatch(route,request("POST","/api/code-studio/runtime/jobs",{language:"python",source:"print(1)"}))).status,422);
 assert.equal((await dispatch(route,request("POST","/api/code-studio/runtime/jobs",{language:"c",source:"x".repeat(128*1024+1)}))).status,413);
 assert.equal(called,false);
});

test("multi-file submissions reject traversal, absolute paths, duplicate paths and malformed entries",async()=>{
 let called=false;const dispatch=createCodeStudioRuntimeDispatch({env:{BARKALMO_EXECUTION_GATEWAY_URL:"https://worker.example",BARKALMO_EXECUTION_GATEWAY_TOKEN:"private"},fetchImpl:async()=>{called=true;return new Response(JSON.stringify({job_id:"123e4567-e89b-12d3-a456-426614174000"}),{status:200});}});
 for(const files of [
  [{path:"../escape.c",content:"x"}],
  [{path:"/etc/passwd",content:"x"}],
  [{path:"src\\\\main.c",content:"x"}],
  [{path:"src/main.c",content:"x"},{path:"src/main.c",content:"y"}],
  [{path:"main.c"}],
  ["not-a-file"]
 ]){
  const response=await dispatch(route,request("POST","/api/code-studio/runtime/jobs",{language:"c",source:"int main(){}",files}));
  assert.equal(response.status,400);
 }
 assert.equal(called,false);
});
test("multi-file submissions forward only validated relative paths and text",async()=>{
 let sent;const dispatch=createCodeStudioRuntimeDispatch({env:{BARKALMO_EXECUTION_GATEWAY_URL:"https://worker.example",BARKALMO_EXECUTION_GATEWAY_TOKEN:"private"},fetchImpl:async(url,options)=>{sent=JSON.parse(options.body);return new Response(JSON.stringify({job_id:"123e4567-e89b-12d3-a456-426614174000"}),{status:200});}});
 const response=await dispatch(route,request("POST","/api/code-studio/runtime/jobs",{language:"cpp",source:"int main(){}",filename:"main.cpp",files:[{name:"include/math.hpp",content:"#pragma once",ignored:"not forwarded"}]}));
 assert.equal(response.status,202);
 assert.deepEqual(sent.files,[{path:"include/math.hpp",content:"#pragma once"}]);
 assert.equal(sent.filename,"main.cpp");
});

test("runtime cancellation forwards the verified owner and never exposes the worker credential",async()=>{
 let call;
 const dispatch=createCodeStudioRuntimeDispatch({env:{BARKALMO_EXECUTION_GATEWAY_URL:"https://worker.example",BARKALMO_EXECUTION_GATEWAY_TOKEN:"private"},fetchImpl:async(url,options)=>{call={url,options};return new Response(JSON.stringify({status:"cancelled",cancelled:true}),{status:200});}});
 const response=await dispatch(route,request("DELETE","/api/code-studio/runtime/jobs/123e4567-e89b-12d3-a456-426614174000"));
 assert.equal(response.status,200);
 assert.equal(call.url,"https://worker.example/v1/jobs/123e4567-e89b-12d3-a456-426614174000");
 assert.equal(call.options.headers.authorization,"Bearer private");
 assert.equal(call.options.headers["x-barkalmo-owner-id"],"verified-account-uuid");
 assert.deepEqual(await response.json(),{status:"cancelled",cancelled:true});
});
