import test from "node:test";
import assert from "node:assert/strict";
import {createPublicCompanyTeamDispatch} from "../src/company/public-team-http.js";
const request=(method,pathname,identity=null,body=null)=>({method,pathname,identity,body:body?new TextEncoder().encode(JSON.stringify(body)):null,requestId:"request-12345678"});
test("public directory returns only explicitly published display fields",async()=>{
 let sql="";
 const dispatch=createPublicCompanyTeamDispatch({pool:{query:async(q)=>{sql=q;return {rows:[{id:"1",roleKey:"ceo_director",displayName:"Moses Wanyama",jobTitle:"CEO / Director",departmentName:"",sortOrder:1}]};}},resolveAccess:async()=>({capabilities:[]})});
 const res=await dispatch({id:"public-company-team"},request("GET","/v1/public/company/team"));
 assert.equal(res.status,200);const data=await res.json();assert.equal(data.data.members[0].displayName,"Moses Wanyama");assert.doesNotMatch(sql,/salary|national_id|bank_account/i);
});
test("management writes require central superadmin capability",async()=>{
 const dispatch=createPublicCompanyTeamDispatch({pool:{query:async()=>({rows:[]})},resolveAccess:async()=>({capabilities:[]})});
 const res=await dispatch({id:"admin-company-team"},request("POST","/v1/admin/company/team",{subject:"00000000-0000-0000-0000-000000000001"},{roleKey:"department_head",displayName:"Person",jobTitle:"Head",departmentName:"Technology"}));
 assert.equal(res.status,403);
});
test("management write rejects unsupported public roles",async()=>{
 const dispatch=createPublicCompanyTeamDispatch({pool:{query:async()=>({rows:[]})},resolveAccess:async()=>({capabilities:["admin:accounts:manage"]})});
 const res=await dispatch({id:"admin-company-team"},request("POST","/v1/admin/company/team",{subject:"00000000-0000-0000-0000-000000000001"},{roleKey:"finance_director",displayName:"Person",jobTitle:"Head"}));
 assert.equal(res.status,400);
});

test("Superadmin assignment updates the HR employee with version control and audit",async()=>{
 let captured;
 const dispatch=createPublicCompanyTeamDispatch({
  pool:{query:async(sql,params)=>{captured={sql,params};return {rowCount:1,rows:[{id:"00000000-0000-0000-0000-000000000002",publicTeamRoleKey:"department_head",version:4}]};}},
  resolveAccess:async()=>({capabilities:["admin:accounts:manage"]})
 });
 const res=await dispatch({id:"admin-company-team"},request("PATCH","/v1/admin/company/team/employees/00000000-0000-0000-0000-000000000002/role",{subject:"00000000-0000-0000-0000-000000000001"},{roleKey:"department_head",reason:"Management appointment",expectedVersion:3}));
 assert.equal(res.status,200);assert.equal(captured.params[0],"department_head");assert.equal(captured.params[3],3);
 assert.match(captured.sql,/hr_private\.employees/);assert.match(captured.sql,/hr_private\.audit_events/);
});
test("Superadmin can clear an assignment but unsupported roles and stale versions are rejected",async()=>{
 let params;
 const dispatch=createPublicCompanyTeamDispatch({pool:{query:async(_sql,p)=>{params=p;return {rowCount:0,rows:[]};}},resolveAccess:async()=>({capabilities:["admin:accounts:manage"]})});
 const base="/v1/admin/company/team/employees/00000000-0000-0000-0000-000000000002/role",who={subject:"00000000-0000-0000-0000-000000000001"};
 const invalid=await dispatch({id:"admin-company-team"},request("PATCH",base,who,{roleKey:"ceo_director",reason:"Wrong scope",expectedVersion:3}));
 assert.equal(invalid.status,400);
 const stale=await dispatch({id:"admin-company-team"},request("PATCH",base,who,{roleKey:null,reason:"Remove appointment",expectedVersion:2}));
 assert.equal(stale.status,409);assert.equal(params[0],null);
});

test("staff leadership roles cannot be inserted through the manual directory editor",async()=>{
 let called=false;
 const dispatch=createPublicCompanyTeamDispatch({pool:{query:async()=>{called=true;return {rows:[]};}},resolveAccess:async()=>({capabilities:["admin:accounts:manage"]})});
 const res=await dispatch({id:"admin-company-team"},request("POST","/v1/admin/company/team",{subject:"00000000-0000-0000-0000-000000000001"},{roleKey:"department_head",displayName:"Person",jobTitle:"Head",departmentName:"Technology"}));
 assert.equal(res.status,400);assert.equal(called,false);
});
test("employee public role assignment is denied without Superadmin capability",async()=>{
 const dispatch=createPublicCompanyTeamDispatch({pool:{query:async()=>({rows:[]})},resolveAccess:async()=>({capabilities:[]})});
 const res=await dispatch({id:"admin-company-team"},request("PATCH","/v1/admin/company/team/employees/00000000-0000-0000-0000-000000000002/role",{subject:"00000000-0000-0000-0000-000000000001"},{roleKey:"department_head",reason:"Appointment",expectedVersion:1}));
 assert.equal(res.status,403);
});
