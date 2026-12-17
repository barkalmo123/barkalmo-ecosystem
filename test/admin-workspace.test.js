import test from "node:test";
import assert from "node:assert/strict";
import {createAdminWorkspaceService} from "../src/admin/admin-workspace-service.js";
import {createAdminWorkspaceDispatch} from "../src/admin/admin-workspace-http.js";
import {adminWorkspaceRoutes} from "../src/gateway/admin-workspace-routes.js";

test("workspace navigation is derived from authoritative capabilities",async()=>{
 const service=createAdminWorkspaceService({resolveAccess:async({accountId})=>{assert.equal(accountId,"acct-verified");return {version:"v7",roles:[{key:"super-admin"}],capabilities:["admin:dashboard:read","admin:accounts:read","admin:accounts:manage","finance:company:read","hr:payroll:payment-status:read","hr:payroll:amounts:read","made-up:root","admin:dashboard:read"]};}});
 const result=await service.getBootstrap({actor:{accountId:"acct-verified"}});
 const ids=result.navigation.flatMap(group=>group.items.map(item=>item.id));
 assert.deepEqual(ids,["overview","company-profile","accounts","company-partners","payroll","compensation","company-finance"]);
 const accountItem=result.navigation.flatMap(group=>group.items).find(item=>item.id==="accounts");assert.deepEqual(accountItem.requiredCapabilities,["admin:accounts:read","admin:accounts:manage"]);
 assert.equal(result.accessVersion,"v7");
});
test("delegated administrator does not receive Control Centre overview",async()=>{
 const service=createAdminWorkspaceService({resolveAccess:async()=>({roles:[{key:"hr-manager"}],capabilities:["hr:employees:read"]})});
 const result=await service.getBootstrap({actor:{accountId:"hr-manager-account"}});
 assert.equal(result.navigation.flatMap(group=>group.items).some(item=>item.id==="overview"||item.href==="/admin-dashboard.html"),false);
});
test("missing actor and unavailable grants fail closed",async()=>{
 const service=createAdminWorkspaceService({resolveAccess:async()=>null});
 await assert.rejects(()=>service.getBootstrap({}),{code:"AUTH_REQUIRED"});
 await assert.rejects(()=>service.getBootstrap({actor:{accountId:"acct"}}),{code:"ACCESS_UNAVAILABLE"});
});
test("browser cannot submit roles or permissions as query parameters",async()=>{
 const dispatch=createAdminWorkspaceDispatch({workspaceService:{getBootstrap:async()=>({navigation:[]})}});
 const response=await dispatch(adminWorkspaceRoutes[0],{method:"GET",pathname:"/v1/admin/workspace/bootstrap",search:"?role=CEO",identity:{subject:"acct"},requestId:"req-12345678"});
 assert.equal(response.status,400);
});
test("workspace response is derived only from verified gateway identity",async()=>{
 let received;
 const dispatch=createAdminWorkspaceDispatch({workspaceService:{getBootstrap:async({actor})=>{received=actor;return {navigation:[]};}}});
 const response=await dispatch(adminWorkspaceRoutes[0],{method:"GET",pathname:"/v1/admin/workspace/bootstrap",search:"",identity:{subject:"verified-subject",role:"CEO"},requestId:"req-12345678"});
 assert.equal(response.status,200);assert.deepEqual(received,{accountId:"verified-subject"});
 const data=await response.json();assert.deepEqual(data.data.navigation,[]);
});
