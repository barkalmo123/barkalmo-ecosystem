import test from "node:test";
import assert from "node:assert/strict";
import { createCommunityAuthorizationService } from "../src/community/community-authorization-service.js";
import { createCommunityAuthorizationRepository } from "../src/community/postgres-community-authorization-repository.js";
import { createCommunityCentralDispatcher } from "../src/community/community-central-dispatch.js";
import { communityGatewayRoutes } from "../src/gateway/community-routes.js";
import { validateEcosystemRoutes, ecosystemDispatcherMap } from "../src/gateway/ecosystem-routes.js";
import { isCentralModuleApiRoute } from "../src/platform/central-module-api-paths.js";

const identity={subject:"123e4567-e89b-42d3-a456-426614174000"};
const principal={communityUserId:"7",id:"7",username:"member",role:"member",permissions:[],perms:[],displayName:"Member",bio:"Hello",email:"member@example.test",phone:"+254700000000",aiAutoReply:false};
const route=id=>communityGatewayRoutes.find(item=>item.id===id);
const request=(method,pathname,body)=>({method,pathname,identity,body:new TextEncoder().encode(JSON.stringify(body))});
const json=async response=>({status:response.status,body:await response.json()});

test("Community message and profile write routes are centrally registered and allowlisted",()=>{
  assert.deepEqual(validateEcosystemRoutes(),[]);
  assert.equal(ecosystemDispatcherMap["community-message-create"],"communityCentral");
  assert.equal(ecosystemDispatcherMap["community-profile-update"],"communityCentral");
  assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/messages"},"POST"),true);
  assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/me"},"PATCH"),true);
  assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/messages"},"DELETE"),false);
  assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/me"},"PUT"),false);
});

test("service permits only bounded text posts after group access checks",async()=>{
  const calls=[];
  const service=createCommunityAuthorizationService({
    identity:{resolve:async()=>({centralSubject:identity.subject,communityUserId:"7"})},
    repository:{
      findUserAuthorization:async()=>principal,
      canAccessGroup:async(userId,groupId)=>(calls.push({userId,groupId}),true),
      createMessage:async input=>(calls.push(input),{id:90,group_id:input.groupId,body:input.body,kind:"text"}),
      updateOwnProfile:async()=>principal
    }
  });
  const p=await service.resolvePrincipal("Bearer token");
  const result=await service.sendMessage(p,{groupId:"2",body:"  Hello group  ",replyToId:"3",kind:"contact"});
  assert.equal(result.id,90);
  assert.deepEqual(calls[0],{userId:"7",groupId:"2"});
  assert.deepEqual(calls[1],{communityUserId:"7",groupId:"2",body:"Hello group",replyToId:"3"});
  await assert.rejects(service.sendMessage(p,{groupId:"2",body:"   "}),e=>e.status===400&&e.code==="COMMUNITY_MESSAGE_EMPTY");
  await assert.rejects(service.sendMessage(p,{groupId:"2",body:"x".repeat(2001)}),e=>e.status===400);
  await assert.rejects(service.sendMessage(p,{groupId:"0",body:"hello"}),e=>e.status===400);
});

test("service updates only the signed-in user's public profile fields",async()=>{
  let update;
  const service=createCommunityAuthorizationService({
    identity:{resolve:async()=>({centralSubject:identity.subject,communityUserId:"7"})},
    repository:{
      findUserAuthorization:async()=>principal,
      canAccessGroup:async()=>true,
      createMessage:async()=>null,
      updateOwnProfile:async(userId,values)=>(update={userId,values},{...principal,...values})
    }
  });
  const p=await service.resolvePrincipal("Bearer token");
  const result=await service.updateOwnProfile(p,{displayName:"  New Name ",phone:"+254711111111",bio:"Updated",role:"superadmin",permissions:["all"],email:"other@example.test"});
  assert.equal(update.userId,"7");
  assert.deepEqual(update.values,{displayName:"New Name",phone:"+254711111111",bio:"Updated"});
  assert.equal(result.role,"member");
  assert.equal(result.email,"member@example.test");
  await assert.rejects(service.updateOwnProfile(p,{phone:{number:"1"}}),e=>e.status===400&&e.code==="COMMUNITY_PROFILE_FIELD_INVALID");
});

test("dispatcher accepts central authenticated text posts and returns created message",async()=>{
  let received;
  const dispatch=createCommunityCentralDispatcher({authorization:{
    resolvePrincipal:async value=>(assert.equal(value,identity),principal),
    linkProfile:async()=>({linked:true}),
    sendMessage:async(p,input)=>(received={p,input},{id:90,group_id:2,body:"Hello",kind:"text"})
  }});
  const result=await json(await dispatch(route("community-message-create"),request("POST","/api/community/messages",{groupId:2,body:"Hello"})));
  assert.equal(result.status,201);
  assert.deepEqual(result.body,{data:{ok:true,message:{id:90,group_id:2,body:"Hello",kind:"text"}}});
  assert.equal(received.p,principal);
  assert.deepEqual(received.input,{groupId:2,body:"Hello"});
});

test("dispatcher returns the updated central profile and rejects malformed payloads",async()=>{
  let updated;
  const dispatch=createCommunityCentralDispatcher({authorization:{
    resolvePrincipal:async()=>principal,
    linkProfile:async()=>({linked:true}),
    updateOwnProfile:async(p,input)=>(updated={p,input},{...principal,displayName:input.displayName})
  }});
  const result=await json(await dispatch(route("community-profile-update"),request("PATCH","/api/community/me",{displayName:"Updated"})));
  assert.equal(result.status,200);
  assert.equal(result.body.data.displayName,"Updated");
  assert.equal(updated.p,principal);
  assert.deepEqual(updated.input,{displayName:"Updated"});
  const invalid=await json(await dispatch(route("community-profile-update"),{method:"PATCH",pathname:"/api/community/me",identity,body:new TextEncoder().encode("{")}));
  assert.equal(invalid.status,400);
});

test("repository inserts text, reply linkage and audit record in one transaction",async()=>{
  const calls=[];
  const client={
    async query(sql,params=[]){
      calls.push({sql,params});
      if(sql==="BEGIN"||sql==="COMMIT"||sql==="ROLLBACK")return {rows:[]};
      if(sql.includes("SELECT u.id,u.username FROM community.users"))return {rows:[{id:7,username:"member"}]};
      if(sql.includes("SELECT m.id,m.body,u.username FROM community.messages"))return {rows:[{id:3,body:"Earlier",username:"other"}]};
      if(sql.includes("INSERT INTO community.messages"))return {rows:[{id:90}]};
      if(sql.includes("SELECT m.id,m.group_id,m.user_id,m.kind"))return {rows:[{id:90,group_id:2,user_id:7,kind:"text",body:"Hello",ts:"123",reply_to_id:3,username:"member",display_name:"Member",reply_body:"Earlier",reply_username:"other"}]};
      if(sql.includes("INSERT INTO community.audit_logs"))return {rows:[]};
      throw new Error("Unexpected query: "+sql);
    },
    release(){calls.push({sql:"RELEASE",params:[]});}
  };
  const pool={query:async()=>({rows:[]}),connect:async()=>client};
  const repository=createCommunityAuthorizationRepository({pool});
  const message=await repository.createMessage({communityUserId:"7",groupId:"2",body:"Hello",replyToId:"3"});
  assert.equal(message.id,90);
  assert.equal(message.reply_to_id,3);
  assert.equal(message.ts,123);
  assert.deepEqual(calls[0],{sql:"BEGIN",params:[]});
  const insert=calls.find(c=>c.sql.includes("INSERT INTO community.messages"));
  assert.deepEqual(insert.params,["2","7","Hello",insert.params[3],3]);
  assert.match(insert.sql,/VALUES\(\$1,\$2,'text',\$3,\$4,\$5\)/);
  const audit=calls.find(c=>c.sql.includes("INSERT INTO community.audit_logs"));
  assert.equal(audit.params[2],"2");
  assert.match(audit.params[3],/messageId/);
  assert.equal(calls.at(-2).sql,"COMMIT");
  assert.equal(calls.at(-1).sql,"RELEASE");
});

test("repository rolls back when the reply target is not in the requested group",async()=>{
  const calls=[];
  const client={async query(sql){calls.push(sql);if(sql==="BEGIN"||sql==="ROLLBACK")return {rows:[]};if(sql.includes("SELECT u.id,u.username FROM community.users"))return {rows:[{id:7,username:"member"}]};if(sql.includes("SELECT m.id,m.body,u.username FROM community.messages"))return {rows:[]};throw new Error("Unexpected query: "+sql);},release(){}};
  const repository=createCommunityAuthorizationRepository({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
  await assert.rejects(repository.createMessage({communityUserId:"7",groupId:"2",body:"Hello",replyToId:"999"}),e=>e.status===404&&e.code==="COMMUNITY_REPLY_NOT_FOUND");
  assert.ok(calls.includes("ROLLBACK"));
  assert.equal(calls.some(sql=>sql.includes("INSERT INTO community.messages")),false);
});

test("repository profile update cannot change role, permissions, email or username",async()=>{
  const calls=[];
  const client={async query(sql,params=[]){calls.push({sql,params});if(sql==="BEGIN"||sql==="COMMIT"||sql==="ROLLBACK")return {rows:[]};if(sql.includes("UPDATE community.users"))return {rows:[{id:7,username:"member",role:"member",perms:[],display_name:"New",bio:"Bio",email:"member@example.test",phone:"+254711111111",ai_auto_reply:false}]};if(sql.includes("INSERT INTO community.audit_logs"))return {rows:[]};throw new Error("Unexpected query: "+sql);},release(){}};
  const repository=createCommunityAuthorizationRepository({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
  const updated=await repository.updateOwnProfile("7",{displayName:"New",phone:"+254711111111",bio:"Bio"});
  assert.equal(updated.displayName,"New");
  const sql=calls.find(c=>c.sql.includes("UPDATE community.users")).sql;
  const setClause=sql.split("RETURNING")[0];
  assert.match(setClause,/SET display_name=\$1,phone=\$2,bio=\$3/);
  assert.doesNotMatch(setClause,/role\s*=|perms\s*=|email\s*=|username\s*=/i);
  assert.ok(calls.some(c=>c.sql.includes("INSERT INTO community.audit_logs")));
});
