import test from "node:test";
import assert from "node:assert/strict";
import { createCommunityAuthorizationService } from "../src/community/community-authorization-service.js";
import { createCommunityCentralDispatcher } from "../src/community/community-central-dispatch.js";
import { createCommunityAuthorizationRepository } from "../src/community/postgres-community-authorization-repository.js";
import { communityGatewayRoutes } from "../src/gateway/community-routes.js";
import { validateEcosystemRoutes, ecosystemDispatcherMap } from "../src/gateway/ecosystem-routes.js";
import { isCentralModuleApiRoute } from "../src/platform/central-module-api-paths.js";

const identity={subject:"123e4567-e89b-42d3-a456-426614174000"};
const member={communityUserId:"7",id:"7",username:"member",role:"member",permissions:[],perms:[],displayName:"Member"};
const admin={...member,role:"admin",permissions:["announce"],perms:["announce"]};
const route=id=>communityGatewayRoutes.find(item=>item.id===id);
const request=(method,pathname,body)=>({method,pathname,identity,body:new TextEncoder().encode(JSON.stringify(body))});
const json=async response=>({status:response.status,body:await response.json()});

test("Community announcement routes are authenticated central routes",()=>{
  assert.deepEqual(validateEcosystemRoutes(),[]);
  for(const id of ["community-announcements-read","community-announcement-create","community-announcement-delete"]) {
    assert.equal(ecosystemDispatcherMap[id],"communityCentral");
    assert.ok(route(id));
  }
  assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/announcements"},"GET"),true);
  assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/announcements"},"POST"),true);
  assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/announcements/12"},"DELETE"),true);
  assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/announcements/0"},"DELETE"),false);
});

test("announcement service allows members to read but requires announce permission to write",async()=>{
  const calls=[];
  const service=createCommunityAuthorizationService({
    identity:{resolve:async()=>({centralSubject:identity.subject,communityUserId:"7"})},
    repository:{findUserAuthorization:async()=>member,canAccessGroup:async()=>true,
      listAnnouncements:async limit=>(calls.push(["read",limit]),[{id:1,title:"News"}]),
      createAnnouncement:async input=>(calls.push(["create",input]),{id:2,...input}),
      deleteAnnouncement:async input=>(calls.push(["delete",input]),{ok:true,id:input.announcementId})}
  });
  const p=await service.resolvePrincipal("Bearer token");
  assert.equal((await service.listAnnouncements(p,{limit:500}))[0].id,1);
  await assert.rejects(service.createAnnouncement(p,{title:"News",body:"Update"}),e=>e.status===403&&e.code==="COMMUNITY_PERMISSION_REQUIRED");
  await assert.rejects(service.deleteAnnouncement(p,{id:1}),e=>e.status===403&&e.code==="COMMUNITY_PERMISSION_REQUIRED");
  const elevated={...p,role:admin.role,permissions:admin.permissions};
  const created=await service.createAnnouncement(elevated,{title:"  News  ",body:"  Update  "});
  assert.equal(created.title,"News");
  await service.deleteAnnouncement(elevated,{id:"2"});
  assert.deepEqual(calls,[["read",100],["create",{communityUserId:"7",title:"News",body:"Update"}],["delete",{communityUserId:"7",announcementId:"2"}]]);
  await assert.rejects(service.createAnnouncement(elevated,{title:"",body:""}),e=>e.status===400);
});

test("central dispatcher serves announcements and rejects invalid write bodies",async()=>{
  const calls=[];
  const authorization={
    resolvePrincipal:async()=>member,
    linkProfile:async()=>({ok:true}),
    listAnnouncements:async (_p,input)=>(calls.push(["read",input]),[{id:1}]),
    createAnnouncement:async (_p,input)=>(calls.push(["create",input]),{id:2,title:input.title}),
    deleteAnnouncement:async (_p,input)=>(calls.push(["delete",input]),{ok:true,id:input.id})
  };
  const dispatch=createCommunityCentralDispatcher({authorization});
  assert.deepEqual(await json(await dispatch(route("community-announcements-read"),{method:"GET",pathname:"/api/community/announcements",identity,search:"limit=20"})),{status:200,body:[{id:1}]});
  assert.deepEqual(await json(await dispatch(route("community-announcement-create"),request("POST","/api/community/announcements",{title:"News",body:"Update"}))),{status:201,body:{data:{ok:true,announcement:{id:2,title:"News"}}}});
  assert.deepEqual(await json(await dispatch(route("community-announcement-delete"),{method:"DELETE",pathname:"/api/community/announcements/2",identity})),{status:200,body:{data:{ok:true,id:"2"}}});
  assert.deepEqual(await json(await dispatch(route("community-announcement-create"),{...request("POST","/api/community/announcements",{}),body:new TextEncoder().encode("{")})),{status:400,body:{error:{code:"INVALID_JSON",message:"A valid announcement JSON object is required."}}});
  assert.deepEqual(calls,[["read",{limit:20}],["create",{title:"News",body:"Update"}],["delete",{id:"2"}]]);
});

test("announcement create/delete use existing Community tables and commit audit rows atomically",async()=>{
  const calls=[];
  const client={
    async query(sql,params=[]){
      calls.push({sql,params});
      if(["BEGIN","COMMIT","ROLLBACK"].includes(sql))return {rows:[]};
      if(sql.includes("SELECT id,username FROM community.users"))return {rows:[{id:7,username:"admin"}]};
      if(sql.includes("INSERT INTO community.announcements"))return {rows:[{id:12,title:"Notice",body:"Body",ts:"1700000000000"}]};
      if(sql.includes("DELETE FROM community.announcements"))return {rows:[{id:12,title:"Notice"}]};
      if(sql.includes("INSERT INTO community.audit_logs"))return {rows:[]};
      throw new Error("Unexpected query: "+sql);
    },
    release(){calls.push({sql:"RELEASE",params:[]});}
  };
  const repository=createCommunityAuthorizationRepository({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
  const created=await repository.createAnnouncement({communityUserId:"7",title:"Notice",body:"Body"});
  assert.equal(created.id,12);
  assert.equal(created.ts,1700000000000);
  assert.ok(calls.some(c=>c.sql.includes("announcement.create")));
  assert.equal(calls.find(c=>c.sql.includes("INSERT INTO community.announcements")).params[0],"7");
  assert.equal(calls.filter(c=>c.sql==="COMMIT").length,1);
  const deleted=await repository.deleteAnnouncement({communityUserId:"7",announcementId:"12"});
  assert.deepEqual(deleted,{ok:true,id:"12"});
  assert.ok(calls.some(c=>c.sql.includes("announcement.delete")));
  assert.equal(calls.filter(c=>c.sql==="COMMIT").length,2);
  assert.equal(calls.filter(c=>c.sql==="ROLLBACK").length,0);
});
