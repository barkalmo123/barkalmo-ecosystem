import test from "node:test";
import assert from "node:assert/strict";
import {createWorkspaceHomeService} from "../src/admin/workspace-home-service.js";
import {createWorkspaceHomeDispatch} from "../src/admin/workspace-home-http.js";
const accountId="11111111-1111-4111-8111-111111111111";
test("returns only workspaces backed by trusted capability grants",async()=>{
 const service=createWorkspaceHomeService({resolveAccess:async()=>({roles:[{key:"super-admin",name:"Super Administrator"},{key:"hr-manager",name:"HR Manager"}],capabilities:["admin:dashboard:read","hr:employees:read","hr:employees:manage","admin:billing:manage"]})});
 const result=await service.getHome({actor:{accountId}});
 assert.equal(result.state,"ready");
 assert.deepEqual(result.workspaces.map(x=>x.id),["admin","hr-manager"]);
 assert.equal(result.roles.length,2);
 assert.ok(result.workspaces.every(x=>!Object.hasOwn(x,"capability")));
 assert.equal(result.workspaces[0].status,"preview");
 assert.ok(result.workspaces[1].description.includes("still require verification"));
});
test("returns an explicit unassigned state without inventing a role",async()=>{
 const service=createWorkspaceHomeService({resolveAccess:async()=>({roles:[],capabilities:[]})});
 const result=await service.getHome({actor:{accountId}});
 assert.equal(result.state,"no_workspace_assigned");
 assert.deepEqual(result.workspaces,[]);
});
test("fails closed if authoritative access cannot be resolved",async()=>{
 const service=createWorkspaceHomeService({resolveAccess:async()=>null});
 await assert.rejects(service.getHome({actor:{accountId}}),{code:"ACCESS_UNAVAILABLE"});
});
test("dispatch requires a verified gateway identity and fixed route",async()=>{
 const dispatch=createWorkspaceHomeDispatch({service:createWorkspaceHomeService({resolveAccess:async()=>({roles:[],capabilities:[]})})});
 const route={id:"workspace-home",productId:"workspace"};
 const unauthorized=await dispatch(route,{method:"GET",pathname:"/v1/workspace/home",search:"",identity:null,requestId:"request-12345678"});
 assert.equal(unauthorized.status,401);
 const ok=await dispatch(route,{method:"GET",pathname:"/v1/workspace/home",search:"",identity:{subject:accountId},requestId:"request-12345678"});
 assert.equal(ok.status,200);
});
