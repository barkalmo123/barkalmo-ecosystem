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
