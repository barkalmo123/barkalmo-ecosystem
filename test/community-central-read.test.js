import test from "node:test";
import assert from "node:assert/strict";
import { createCommunityCentralDispatcher } from "../src/community/community-central-dispatch.js";
import { createCommunityAuthorizationRepository } from "../src/community/postgres-community-authorization-repository.js";
import { communityGatewayRoutes } from "../src/gateway/community-routes.js";
import { validateEcosystemRoutes, ecosystemDispatcherMap } from "../src/gateway/ecosystem-routes.js";
import { isCentralModuleApiRoute } from "../src/platform/central-module-api-paths.js";

const principal={communityUserId:"7",username:"member",role:"member",permissions:[]};
const route=id=>communityGatewayRoutes.find(item=>item.id===id);
const req=(pathname,search="")=>({method:"GET",pathname,search,identity:{subject:"central-user"}});
const json=async response=>({status:response.status,body:await response.json()});

test("Community read routes are registered, dispatched and allowlisted centrally",()=>{
  assert.deepEqual(validateEcosystemRoutes(),[]);
  for(const id of ["community-groups-read","community-messages-read","community-members-read"]) assert.equal(ecosystemDispatcherMap[id],"communityCentral");
  for(const path of ["/api/community/groups","/api/community/messages","/api/community/members"]) {
    assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:path},"GET"),true);
  }
});

test("group list is returned only through the resolved central Community principal",async()=>{
  let seenIdentity=null;
  const dispatch=createCommunityCentralDispatcher({authorization:{
    resolvePrincipal:async identity=>(seenIdentity=identity,principal),
    linkProfile:async()=>({linked:true}),listGroups:async p=>{assert.equal(p.communityUserId,"7");return [{id:2,name:"Group"}];},
    listMessages:async()=>[],listGroupMembers:async()=>[]
  }});
  const result=await json(await dispatch(route("community-groups-read"),req("/api/community/groups")));
  assert.equal(seenIdentity.subject,"central-user");
  assert.equal(result.status,200);
  assert.deepEqual(result.body,[{id:2,name:"Group"}]);
});

test("messages and member lists require valid group IDs and preserve group authorization",async()=>{
  let accessed=null;
  const dispatch=createCommunityCentralDispatcher({authorization:{
    resolvePrincipal:async()=>principal,linkProfile:async()=>({linked:true}),listGroups:async()=>[],
    listMessages:async(p,id,limit)=>{accessed={id,limit};return [{id:11,body:"hello"}];},
    listGroupMembers:async(p,id)=>{accessed={id};return [{id:7,username:"member"}];}
  }});
  const invalid=await json(await dispatch(route("community-messages-read"),req("/api/community/messages","?groupId=0")));
  assert.equal(invalid.status,400);
  const messages=await json(await dispatch(route("community-messages-read"),req("/api/community/messages","?groupId=2&limit=500")));
  assert.equal(messages.status,200);
  assert.deepEqual(accessed,{id:"2",limit:100});
  const members=await json(await dispatch(route("community-members-read"),req("/api/community/members","?groupId=2")));
  assert.equal(members.status,200);
  assert.deepEqual(members.body,[{id:7,username:"member"}]);
});

test("authorization denial is returned without exposing group messages",async()=>{
  const dispatch=createCommunityCentralDispatcher({authorization:{
    resolvePrincipal:async()=>principal,linkProfile:async()=>({linked:true}),listGroups:async()=>[],
    listMessages:async()=>{const error=new Error("denied");error.status=403;error.code="COMMUNITY_ACCESS_DENIED";throw error;},
    listGroupMembers:async()=>[]
  }});
  const result=await json(await dispatch(route("community-messages-read"),req("/api/community/messages","?groupId=99")));
  assert.equal(result.status,403);
  assert.equal(result.body.error.code,"COMMUNITY_ACCESS_DENIED");
  assert.equal(result.body.data,undefined);
});

test("PostgreSQL repository uses only existing Community records and never returns password/token fields",async()=>{
  const calls=[];
  const pool={query:async(sql,params)=>{calls.push({sql,params});return {rows:sql.includes("community.messages")?[{id:11,ts:"1700000000000"}]:[{id:2,name:"Group",member_count:4}],rowCount:1};}};
  const repository=createCommunityAuthorizationRepository({pool});
  const groups=await repository.listGroups("7");
  assert.equal(groups[0].name,"Group");
  assert.match(calls[0].sql,/community\.chat_groups/);
  assert.match(calls[0].sql,/community\.members/);
  assert.doesNotMatch(calls[0].sql,/pass|token|reset_hash/i);
  const messages=await repository.listMessages("2",50);
  assert.equal(messages[0].ts,1700000000000);
  assert.match(calls[1].sql,/community\.messages/);
  assert.match(calls[1].sql,/ORDER BY m\.ts DESC/);
  assert.equal(calls[1].params[1],50);
  await assert.rejects(()=>repository.listMessages("0",50),/positive integer/);
});
