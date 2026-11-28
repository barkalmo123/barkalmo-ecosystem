import test from "node:test";import assert from "node:assert/strict";import {createWorkspaceBootstrapService} from "../src/admin/workspace-bootstrap-service.js";
const id="11111111-1111-4111-8111-111111111111";
test("builds navigation only from server-resolved permissions",async()=>{const service=createWorkspaceBootstrapService({resolveAccess:async()=>({capabilities:["admin:dashboard:read","admin:permissions:manage","admin:audit:read"]}),resolveDepartmentScope:async()=>({allDepartments:false,departmentIds:["dept-1"]})});const result=await service.getBootstrap({actor:{accountId:id}});const links=result.navigation.flatMap(g=>g.items);assert.ok(links.some(x=>x.href==="/admin-permissions.html"));assert.ok(links.some(x=>x.href==="/admin-audit.html"));assert.equal(result.scope.allDepartments,false);});
test("does not grant workspace navigation without dashboard capability",async()=>{const service=createWorkspaceBootstrapService({resolveAccess:async()=>({capabilities:["hr:employees:read"]}),resolveDepartmentScope:async()=>({allDepartments:false,departmentIds:["dept-1"]})});await assert.rejects(service.getBootstrap({actor:{accountId:id}}),{code:"FORBIDDEN"});});
test("fails closed when department scope is unavailable",async()=>{const service=createWorkspaceBootstrapService({resolveAccess:async()=>({capabilities:["admin:dashboard:read"]}),resolveDepartmentScope:async()=>null});await assert.rejects(service.getBootstrap({actor:{accountId:id}}),{code:"SCOPE_UNAVAILABLE"});});

test("opens the central control centre for a delegated administrator with only assigned workspace authority",async()=>{
 const service=createWorkspaceBootstrapService({resolveAccess:async()=>({roles:[{key:"support-admin"}],capabilities:["support:cases:manage"]}),resolveDepartmentScope:async()=>({allDepartments:false,departmentIds:["dept-1"]})});
 const result=await service.getBootstrap({actor:{accountId:id}});
 const links=result.navigation.flatMap(group=>group.items);
 assert.deepEqual(links.map(item=>item.id),["customer-care"]);
 assert.equal(result.scope.allDepartments,false);
});
test("does not expose workspaces merely because an account has a non-admin product capability",async()=>{
 const service=createWorkspaceBootstrapService({resolveAccess:async()=>({capabilities:["commerce:customer:workspace"]}),resolveDepartmentScope:async()=>({allDepartments:false,departmentIds:[]})});
 await assert.rejects(service.getBootstrap({actor:{accountId:id}}),{code:"FORBIDDEN"});
});
