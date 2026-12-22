import test from "node:test";
import assert from "node:assert/strict";
import {createWorkspaceHomeService} from "../src/admin/workspace-home-service.js";
import {ADMIN_MODULES} from "../src/admin/navigation.js";
import {createWorkspaceHomeDispatch} from "../src/admin/workspace-home-http.js";
const accountId="11111111-1111-4111-8111-111111111111";
test("returns only workspaces backed by trusted capability grants",async()=>{
 const service=createWorkspaceHomeService({resolveAccess:async()=>({roles:[{key:"super-admin",name:"Super Administrator"},{key:"hr-manager",name:"HR Manager"}],capabilities:["admin:dashboard:read","hr:employees:read","hr:employees:manage","admin:billing:manage"]})});
 const result=await service.getHome({actor:{accountId}});
 assert.equal(result.state,"ready");
 assert.deepEqual(result.workspaces.map(x=>x.id),["admin","hr-manager"]);
 assert.equal(result.roles.length,2);
 assert.equal(result.landingHref,"/admin-dashboard.html","Superadmin must enter the Control Centre even when additional roles are assigned.");
 assert.ok(result.workspaces.every(x=>!Object.hasOwn(x,"capability")));
 assert.equal(result.workspaces[0].status,"preview");
 assert.deepEqual(result.administratorDirectory.map(item=>item.id),ADMIN_MODULES.filter(item=>["admin:dashboard:read","hr:employees:read","hr:employees:manage","admin:billing:manage"].includes(item.permission)).map(item=>item.id));
 assert.ok(result.administratorDirectory.every(item=>item.accessible===true));
 assert.ok(result.workspaces[1].description.includes("still require verification"));
});
test("routes a public customer account to the customer workspace",async()=>{
 const service=createWorkspaceHomeService({resolveAccess:async()=>({roles:[{key:"customer",name:"Customer"}],capabilities:["commerce:customer:workspace"]})});
 const result=await service.getHome({actor:{accountId}});
 assert.equal(result.state,"ready");
 assert.equal(result.workspaces.length,1);
 assert.equal(result.workspaces[0].id,"customer");
 assert.equal(result.workspaces[0].href,"/customer-dashboard.html");
 assert.equal(result.landingHref,"/customer-dashboard.html");
});
test("public account metadata cannot grant staff or administrator workspaces",async()=>{
 const service=createWorkspaceHomeService({resolveAccess:async()=>({roles:[],capabilities:[]})});
 const result=await service.getHome({actor:{accountId,accountType:"business-client",userMetadata:{account_type:"super-admin"}}});
 assert.equal(result.state,"no_workspace_assigned");
 assert.deepEqual(result.roles,[]);
 assert.deepEqual(result.workspaces,[]);
});
test("routes a single-role candidate account to its candidate workspace",async()=>{
 const service=createWorkspaceHomeService({resolveAccess:async()=>({roles:[{key:"candidate",name:"Candidate"}],capabilities:["careers:candidate:workspace"]})});
 const result=await service.getHome({actor:{accountId}});
 assert.equal(result.state,"ready");
 assert.equal(result.workspaces.length,1);
 assert.equal(result.landingHref,"/candidate-workspace.html");
 assert.equal(result.workspaces[0].id,"candidate");
});
test("does not expose a workspace when the role is present but its capability is absent",async()=>{
 const service=createWorkspaceHomeService({resolveAccess:async()=>({roles:[{key:"candidate",name:"Candidate"}],capabilities:[]})});
 const result=await service.getHome({actor:{accountId}});
 assert.equal(result.state,"no_workspace_assigned");
 assert.equal(result.workspaces.length,0);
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

test("routes a finance manager to the authenticated finance dashboard",async()=>{
 const service=createWorkspaceHomeService({resolveAccess:async()=>({roles:[{key:"finance-manager",name:"Finance Manager"}],capabilities:["finance:dashboard:read"]})});
 const result=await service.getHome({actor:{accountId}});
 assert.equal(result.landingHref,"/finance-dashboard.html");
 assert.equal(result.workspaces[0].status,"verification_pending");
});

test("superadmin sees the full administrator directory without receiving missing capabilities",async()=>{
 const service=createWorkspaceHomeService({resolveAccess:async()=>({roles:[{key:"super-admin",name:"Super Administrator"}],capabilities:["admin:dashboard:read","admin:accounts:read"]})});
 const result=await service.getHome({actor:{accountId}});
 assert.deepEqual(result.administratorDirectory.map(item=>item.id),["overview","accounts"]);
 const accounts=result.administratorDirectory.find(item=>item.id==="accounts");
 assert.equal(accounts.accessible,true); // read-only access opens the workspace; mutation remains separately permission-gated
 assert.ok(result.workspaces.every(item=>item.id!=="payroll"));
});

test("delegated administrators receive only their own capability-authorized admin modules",async()=>{
 const service=createWorkspaceHomeService({resolveAccess:async()=>({roles:[{key:"support-admin"}],capabilities:["support:cases:manage"]})});
 const result=await service.getHome({actor:{accountId}});
 assert.deepEqual(result.administratorDirectory.map(item=>item.id),["customer-care"]);
});

test("an employee sees Ecosystem Intelligence in their workspace only with an explicit analytics read grant",async()=>{const assigned=createWorkspaceHomeService({resolveAccess:async()=>({roles:[{key:"employee",name:"Employee"}],capabilities:["analytics:ecosystem:read"]}),resolveModuleScope:async()=>({moduleIds:["business-commerce"]}),resolveDepartmentScope:async()=>({allDepartments:false,departmentIds:["analytics"]})});const result=await assigned.getHome({actor:{accountId}});assert.deepEqual(result.workspaces.map(x=>x.id),["ecosystem-analytics"]);assert.equal(result.landingHref,"/admin-ecosystem-intelligence.html");assert.ok(result.workspaces[0].description.includes("explicitly assigned"));const unassigned=createWorkspaceHomeService({resolveAccess:async()=>({roles:[{key:"employee",name:"Employee"}],capabilities:[]})});const denied=await unassigned.getHome({actor:{accountId}});assert.deepEqual(denied.workspaces,[]);});

test("analytics read permission without assigned module and department scope does not expose the workspace",async()=>{const service=createWorkspaceHomeService({resolveAccess:async()=>({roles:[{key:"employee",name:"Employee"}],capabilities:["analytics:ecosystem:read"]}),resolveModuleScope:async()=>({moduleIds:[]}),resolveDepartmentScope:async()=>({allDepartments:false,departmentIds:[]})});const result=await service.getHome({actor:{accountId}});assert.equal(result.workspaces.some(x=>x.id==="ecosystem-analytics"),false);assert.equal(result.administratorDirectory.some(x=>x.id==="ecosystem-intelligence"),false);});
