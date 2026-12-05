import test from "node:test";
import assert from "node:assert/strict";
import { createCommunityCentralDispatcher } from "../src/community/community-central-dispatch.js";
import { communityGatewayRoutes } from "../src/gateway/community-routes.js";
import { ecosystemDispatcherMap, validateEcosystemRoutes } from "../src/gateway/ecosystem-routes.js";
import { isCentralModuleApiRoute } from "../src/platform/central-module-api-paths.js";

const principal={communityUserId:"7",username:"member",role:"member",permissions:[]};
const route=id=>communityGatewayRoutes.find(item=>item.id===id);
const json=async response=>({status:response.status,body:await response.json()});

test("Community file endpoints are authenticated central routes with an 8 MiB upload cap",()=>{
 for(const id of ["community-files-read","community-file-upload","community-file-delete"]){
  const item=route(id);assert.ok(item);assert.equal(item.authenticationRequired,true);assert.equal(ecosystemDispatcherMap[id],"communityCentral");
 }
 assert.equal(route("community-file-upload").maxBodyBytes,8*1024*1024);
 assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/files"},"GET"),true);
 assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/files/file-1"},"GET"),true);
 assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/files"},"POST"),true);
 assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/files/file-1"},"DELETE"),true);
 assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/community/files/file-1"},"POST"),false);
 assert.deepEqual(validateEcosystemRoutes(),[]);
});

test("central file dispatcher lists group files and returns a protected short-lived download URL",async()=>{
 const calls=[];
 const authorization={
  resolvePrincipal:async()=>principal,linkProfile:async()=>({linked:true}),
  listGroupFiles:async(_p,id)=>(calls.push(["list",id]),[{fid:"file-1",name:"report.pdf"}]),
  downloadGroupFile:async(_p,id,options)=>(calls.push(["download",id,options]),{url:"https://private.example/file",expiresAt:1700000120})
 };
 const dispatch=createCommunityCentralDispatcher({authorization});
 assert.deepEqual(await json(await dispatch(route("community-files-read"),{method:"GET",pathname:"/api/community/files",search:"?groupId=9",identity:{subject:"verified"}})),{status:200,body:[{fid:"file-1",name:"report.pdf"}]});
 assert.deepEqual(await json(await dispatch(route("community-files-read"),{method:"GET",pathname:"/api/community/files/file-1",search:"?inline=1",identity:{subject:"verified"}})),{status:200,body:{data:{url:"https://private.example/file",expiresAt:1700000120}}});
 assert.deepEqual(calls,[["list","9"],["download","file-1",{inline:true}]]);
});

test("central upload passes raw bytes to the malware-gated file service and delete stays identity-bound",async()=>{
 const calls=[];
 const authorization={
  resolvePrincipal:async()=>principal,linkProfile:async()=>({linked:true}),
  uploadGroupFile:async(_p,input)=>(calls.push(["upload",input]),{message:{id:42,kind:"file"}}),
  deleteGroupFile:async(_p,id)=>(calls.push(["delete",id]),{ok:true,id})
 };
 const dispatch=createCommunityCentralDispatcher({authorization});
 const bytes=new Uint8Array([1,2,3]);
 assert.deepEqual(await json(await dispatch(route("community-file-upload"),{method:"POST",pathname:"/api/community/files",search:"?groupId=9&name=report.pdf",identity:{subject:"verified"},body:bytes})),{status:201,body:{data:{ok:true,message:{id:42,kind:"file"}}}});
 assert.deepEqual(await json(await dispatch(route("community-file-delete"),{method:"DELETE",pathname:"/api/community/files/file-1",identity:{subject:"verified"}})),{status:200,body:{data:{ok:true,id:"file-1"}}});
 assert.equal(calls[0][1].bytes,bytes);
 assert.deepEqual(calls[1],["delete","file-1"]);
});

test("invalid file upload requests fail before reaching file storage",async()=>{
 let uploads=0;
 const dispatch=createCommunityCentralDispatcher({authorization:{
  resolvePrincipal:async()=>principal,linkProfile:async()=>({linked:true}),
  uploadGroupFile:async()=>{uploads++;return {message:{}}}
 }});
 const response=await dispatch(route("community-file-upload"),{method:"POST",pathname:"/api/community/files",search:"?groupId=9",identity:{subject:"verified"},body:new Uint8Array([1])});
 assert.equal(response.status,400);assert.equal(uploads,0);
});
