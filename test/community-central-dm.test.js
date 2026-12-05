import test from "node:test";
import assert from "node:assert/strict";
import { createCommunityAuthorizationService } from "../src/community/community-authorization-service.js";
import { createCommunityAuthorizationRepository } from "../src/community/postgres-community-authorization-repository.js";
import { createCommunityCentralDispatcher } from "../src/community/community-central-dispatch.js";
import { communityGatewayRoutes } from "../src/gateway/community-routes.js";
import { validateEcosystemRoutes, ecosystemDispatcherMap } from "../src/gateway/ecosystem-routes.js";
import { isCentralModuleApiRoute } from "../src/platform/central-module-api-paths.js";

const identity={subject:"123e4567-e89b-42d3-a456-426614174000"};
const principal={communityUserId:"7",id:"7",username:"member",role:"member",permissions:[],perms:[],displayName:"Member"};
const route=id=>communityGatewayRoutes.find(item=>item.id===id);
const request=(method,pathname,body)=>({method,pathname,identity,body:new TextEncoder().encode(JSON.stringify(body))});
const json=async response=>({status:response.status,body:await response.json()});

test("Community DM routes are authenticated central module routes",()=>{
  assert.deepEqual(validateEcosystemRoutes(),[]);
  assert.equal(ecosystemDispatcherMap["community-dm-conversations"],"communityCentral");
  assert.equal(ecosystemDispatcherMap["community-dm-messages-read"],"communityCentral");
  assert.equal(ecosystemDispatcherMap["community-dm-message-create"],"communityCentral");
  assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/dm/conversations"},"GET"),true);
  assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/dm/messages"},"GET"),true);
  assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/dm/messages"},"POST"),true);
  assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/dm/messages"},"DELETE"),false);
});

test("service scopes direct-message reads and sends to the linked user and verified recipient",async()=>{
  const calls=[];
  const service=createCommunityAuthorizationService({
    identity:{resolve:async()=>({centralSubject:identity.subject,communityUserId:"7"})},
    repository:{
      findUserAuthorization:async()=>principal,
      canAccessGroup:async()=>true,
      listDmConversations:async userId=>(calls.push(["conversations",userId]),[{id:8,last_message:"hi"}]),
      listDmMessages:async (userId,recipientId,limit)=>(calls.push(["messages",userId,recipientId,limit]),[]),
      createDmMessage:async input=>(calls.push(["send",input]),{id:12,body:input.body})
    }
  });
  const p=await service.resolvePrincipal("Bearer token");
  assert.equal((await service.listDmConversations(p))[0].id,8);
  await service.listDmMessages(p,{userId:"8",limit:500});
  const sent=await service.sendDmMessage(p,{userId:"8",body:"  Hello privately  "});
  assert.equal(sent.id,12);
  assert.deepEqual(calls,[
    ["conversations","7"],
    ["messages","7","8",100],
    ["send",{communityUserId:"7",recipientId:"8",body:"Hello privately"}]
  ]);
  await assert.rejects(service.listDmMessages(p,{userId:"7"}),e=>e.status===400&&e.code==="COMMUNITY_DM_SELF");
  await assert.rejects(service.sendDmMessage(p,{userId:"7",body:"hello"}),e=>e.status===400&&e.code==="COMMUNITY_DM_SELF");
  await assert.rejects(service.sendDmMessage(p,{userId:"8",body:"x".repeat(2001)}),e=>e.status===400&&e.code==="COMMUNITY_DM_MESSAGE_TOO_LONG");
});

test("dispatcher serves private conversation lists, pair-scoped history and text sends",async()=>{
  const calls=[];
  const dispatch=createCommunityCentralDispatcher({authorization:{
    resolvePrincipal:async()=>principal,
    linkProfile:async()=>({linked:true}),
    listDmConversations:async p=>(calls.push(["list",p]),[{id:8}]),
    listDmMessages:async (p,input)=>(calls.push(["history",p,input]),[{id:1}]),
    sendDmMessage:async (p,input)=>(calls.push(["send",p,input]),{id:2,body:"hello"})
  }});
  const conversations=await json(await dispatch(route("community-dm-conversations"),{method:"GET",pathname:"/api/community/dm/conversations",identity,search:""}));
  assert.deepEqual(conversations,{status:200,body:[{id:8}]});
  const history=await json(await dispatch(route("community-dm-messages-read"),{method:"GET",pathname:"/api/community/dm/messages",identity,search:"userId=8&limit=250"}));
  assert.deepEqual(history,{status:200,body:[{id:1}]});
  const sent=await json(await dispatch(route("community-dm-message-create"),request("POST","/api/community/dm/messages",{userId:8,body:"hello"})));
  assert.deepEqual(sent,{status:201,body:{data:{ok:true,message:{id:2,body:"hello"}}}});
  assert.deepEqual(calls.map(x=>x[0]),["list","history","send"]);
  assert.deepEqual(calls[1][2],{userId:"8",limit:100});
});

test("repository DM history is restricted to the two participants and converts bigint timestamps",async()=>{
  const calls=[];
  const pool={query:async(sql,params)=>{calls.push({sql,params});if(sql.includes("SELECT id FROM community.users"))return {rows:[{id:8}]};return {rows:[{id:44,sender_id:8,recipient_id:7,body:"private",ts:"1700000000000",ai_generated:false,username:"other"}]};}};
  const repository=createCommunityAuthorizationRepository({pool});
  const rows=await repository.listDmMessages("7","8",20);
  assert.equal(rows[0].ts,1700000000000);
  assert.equal(calls[0].params[0],"8");
  assert.match(calls[1].sql,/\(m\.sender_id=\$1 AND m\.recipient_id=\$2\) OR \(m\.sender_id=\$2 AND m\.recipient_id=\$1\)/);
  assert.deepEqual(calls[1].params,["7","8",20]);
});

test("repository creates direct messages and audit rows atomically",async()=>{
  const calls=[];
  const client={async query(sql,params=[]){calls.push({sql,params});if(sql==="BEGIN"||sql==="COMMIT"||sql==="ROLLBACK")return {rows:[]};if(sql.includes("SELECT id,username FROM community.users"))return {rows:[{id:7,username:"member"},{id:8,username:"other"}]};if(sql.includes("INSERT INTO community.dm_messages"))return {rows:[{id:44}]};if(sql.includes("SELECT m.id,m.sender_id,m.recipient_id"))return {rows:[{id:44,sender_id:7,recipient_id:8,body:"private",ts:"1700000000000",ai_generated:false,username:"member"}]};if(sql.includes("INSERT INTO community.audit_logs"))return {rows:[]};throw new Error("Unexpected query: "+sql);},release(){calls.push({sql:"RELEASE",params:[]});}};
  const repository=createCommunityAuthorizationRepository({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
  const message=await repository.createDmMessage({communityUserId:"7",recipientId:"8",body:"private"});
  assert.equal(message.id,44);
  assert.equal(message.ts,1700000000000);
  const insert=calls.find(c=>c.sql.includes("INSERT INTO community.dm_messages"));
  assert.deepEqual(insert.params.slice(0,3),["7","8","private"]);
  assert.match(insert.sql,/VALUES\(\$1,\$2,\$3,\$4,false\)/);
  assert.ok(calls.some(c=>c.sql.includes("INSERT INTO community.audit_logs")));
  assert.equal(calls.at(-2).sql,"COMMIT");
  assert.equal(calls.at(-1).sql,"RELEASE");
});

test("repository refuses self-DMs and unknown or unverified recipients",async()=>{
  const repository=createCommunityAuthorizationRepository({pool:{query:async(sql)=>({rows:sql.includes("SELECT id FROM community.users")?[]:[]})}});
  await assert.rejects(repository.listDmMessages("7","7",20),e=>e.status===400&&e.code==="COMMUNITY_DM_SELF");
  await assert.rejects(repository.listDmMessages("7","8",20),e=>e.status===404&&e.code==="COMMUNITY_DM_MEMBER_NOT_FOUND");
  await assert.rejects(repository.createDmMessage({communityUserId:"7",recipientId:"7",body:"hi"}),e=>e.status===400&&e.code==="COMMUNITY_DM_SELF");
});
