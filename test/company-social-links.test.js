import test from "node:test";
import assert from "node:assert/strict";
import {createCompanySocialLinksDispatch} from "../src/company/social-links-http.js";
import {companySocialLinksRoutes} from "../src/gateway/company-social-links-routes.js";

const bytes=value=>new TextEncoder().encode(JSON.stringify(value));
function request({method="GET",body,identity={subject:"00000000-0000-4000-8000-000000000001"},pathname="/v1/admin/company/social-links"}={}) {
 return {method,body,identity,pathname,requestId:"test-request"};
}
test("company social links expose only enabled public destinations",async()=>{
 let sql="";
 const pool={query:async query=>{sql=query;return {rows:[{platformKey:"facebook",destinationUrl:"https://facebook.com/barkalmo"}]};}};
 const dispatch=createCompanySocialLinksDispatch({pool,resolveAccess:async()=>({capabilities:[]})});
 const response=await dispatch({id:"public-company-social-links"},request({pathname:"/v1/public/company/social-links"}));
 assert.equal(response.status,200);
 assert.match(sql,/where enabled=true/);
 assert.deepEqual((await response.json()).data.links,[{platformKey:"facebook",destinationUrl:"https://facebook.com/barkalmo"}]);
});
test("company social settings require the Super Admin capability",async()=>{
 const dispatch=createCompanySocialLinksDispatch({pool:{query:async()=>({rows:[]})},resolveAccess:async()=>({capabilities:[]})});
 const response=await dispatch({id:"admin-company-social-links"},request());
 assert.equal(response.status,403);
});
test("company social settings reject non-HTTPS destinations before writing",async()=>{
 let connected=false;
 const pool={query:async()=>({rows:[]}),connect:async()=>{connected=true;return {query:async()=>({rows:[]}),release(){}};}};
 const dispatch=createCompanySocialLinksDispatch({pool,resolveAccess:async()=>({capabilities:["admin:accounts:manage"]})});
 const response=await dispatch({id:"admin-company-social-links"},request({method:"PUT",body:bytes({links:[{platformKey:"facebook",displayLabel:"Facebook",handle:"@barkalmo",destinationUrl:"http://facebook.com/barkalmo",enabled:true,sortOrder:10}]})}));
 assert.equal(response.status,400);
 assert.equal(connected,false);
});
test("company social routes declare public read and authenticated admin write contracts",()=>{
 assert.deepEqual(companySocialLinksRoutes.map(route=>[route.id,route.methods,route.authenticationRequired]),[
  ["public-company-social-links",["GET"],false],
  ["admin-company-social-links",["GET","PUT"],true]
 ]);
});
