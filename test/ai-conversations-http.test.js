import test from "node:test";
import assert from "node:assert/strict";
import {createAiConversationsDispatch} from "../src/ai/ai-conversations-http.js";
const route={id:"ai-conversations",productId:"barkalmo-ai"};
const id="c4b6e9d0-1c47-4e1b-a6df-2a8a0f6d8a99";
const request=(method,pathname,body,identity={subject:"account-1"})=>({method,pathname,body:body===undefined?new Uint8Array():new TextEncoder().encode(JSON.stringify(body)),identity,requestId:"ai-conv-test"});
test("conversation creation and history append use verified account ID",async()=>{
 const calls=[];const dispatch=createAiConversationsDispatch({client:{createConversation:async v=>(calls.push(v),{conversation:{id}}),appendConversationMessages:async v=>(calls.push(v),{conversation:{id,messages:v.messages}}),listConversations:async()=>({conversations:[]})}});
 const created=await dispatch(route,request("POST","/api/ai/conversations",{title:"A chat"}));
 assert.equal(created.status,201);assert.equal(calls[0].userId,"account-1");
 const saved=await dispatch(route,request("POST","/api/ai/conversations/"+id+"/messages",{messages:[{role:"user",content:"Hi"},{role:"assistant",content:"Hello"}]}));
 assert.equal(saved.status,200);assert.equal(calls[1].id,id);assert.equal(calls[1].userId,"account-1");
});
test("conversation deletion and listing are owner scoped",async()=>{
 const calls=[];const dispatch=createAiConversationsDispatch({client:{listConversations:async v=>(calls.push(v),{conversations:[]}),deleteConversation:async v=>(calls.push(v),{deleted:true})}});
 assert.equal((await dispatch(route,request("GET","/api/ai/conversations"))).status,200);
 assert.equal((await dispatch(route,request("DELETE","/api/ai/conversations/"+id))).status,200);
 assert.deepEqual(calls.map(x=>x.userId),["account-1","account-1"]);
});
test("conversation API rejects system roles and unauthenticated callers",async()=>{
 const dispatch=createAiConversationsDispatch({client:{appendConversationMessages:async()=>({}),listConversations:async()=>({conversations:[]})}});
 assert.equal((await dispatch(route,request("POST","/api/ai/conversations/"+id+"/messages",{messages:[{role:"system",content:"no"}]}))).status,400);
 assert.equal((await dispatch(route,request("GET","/api/ai/conversations",undefined,null))).status,401);
});
