import test from "node:test";
import assert from "node:assert/strict";
import {createHybridCyberDispatch} from "../src/cyber/hybrid-cyber-http.js";
import {validateEcosystemRoutes,ecosystemRoutes,createEcosystemDispatch} from "../src/gateway/ecosystem-routes.js";
import {createGatewayHandler} from "../src/gateway/handler.js";
function fixture(){
 const calls=[];
 const pool={
  calls,
  query:async(sql)=>{calls.push(sql);if(sql.includes("from cyber_private.service_catalogue s")&&sql.includes("where s.service_key"))return {rowCount:1,rows:[{service_key:"document-support",delivery_modes:["remote","onsite"]}]};if(sql.includes("from cyber_private.service_catalogue where active"))return {rowCount:1,rows:[{id:"document-support"}]};if(sql.includes("from cyber_private.service_options"))return {rowCount:1,rows:[{id:"option-document",service_key:"document-support",fulfilment_type:"online_application",pricing_mode:"free",amount:null,currency:"KES",name:"Document support"}]};return {rowCount:0,rows:[]};},
  connect:async()=>({query:async(sql)=>{calls.push(sql);if(sql.startsWith("insert into cyber_private.service_requests"))return {rowCount:1,rows:[{id:"7d0a1d90-3c44-4f36-8b5a-21a26f38f0b1",reference:"HC-261127-ABCDEF12",status:"received",version:1}]};if(sql.startsWith("select r.status,r.version"))return {rowCount:1,rows:[{status:"received",version:1,payment_status:"not_required",fulfilment_type:"online_application"}]};if(sql.startsWith("select status,version"))return {rowCount:1,rows:[{status:"received",version:1}]};if(sql.startsWith("update cyber_private.service_requests"))return {rowCount:1,rows:[{id:"7d0a1d90-3c44-4f36-8b5a-21a26f38f0b1",status:"triaged",version:2}]};return {rowCount:1,rows:[]};},release(){}})
 };
 return pool;
}
const req=(identity,method,pathname,body)=>({identity,method,pathname,body:body===undefined?null:new TextEncoder().encode(JSON.stringify(body))});
test("Hybrid Cyber routes are registered without ambiguous matches",()=>{assert.deepEqual(validateEcosystemRoutes(),[]);assert.ok(ecosystemRoutes.some(x=>x.id==="hybrid-cyber-customer-create"));});
test("public catalogue is readable without identity",async()=>{const d=createHybridCyberDispatch({pool:fixture(),resolveAccess:async()=>({capabilities:["cyber:operations:use"]})});const r=await d({id:"hybrid-cyber-public-catalogue"},req(null,"GET","/api/public/hybrid-cyber/services"));assert.equal(r.status,200);});
test("guest request creation validates customer contact details",async()=>{const d=createHybridCyberDispatch({pool:fixture(),resolveAccess:async()=>({capabilities:[]})});const missing=await d({id:"hybrid-cyber-customer-create"},req(null,"POST","/api/hybrid-cyber/requests",{serviceId:"document-support",deliveryMode:"remote",summary:"Please format my CV"}));assert.equal(missing.status,400);const ok=await d({id:"hybrid-cyber-customer-create"},req(null,"POST","/api/hybrid-cyber/requests",{serviceId:"document-support",deliveryMode:"remote",summary:"Please format my CV",optionId:"option-document",customerName:"Test Customer",contactEmail:"test@example.com",contactPhone:"+254700000000"}));assert.equal(ok.status,201);assert.ok((await ok.json()).data.guestTrackingToken);});
test("request creation commits request and timeline event together",async()=>{const pool=fixture(),d=createHybridCyberDispatch({pool,resolveAccess:async()=>({capabilities:["cyber:operations:use"]})});const r=await d({id:"hybrid-cyber-customer-create"},req({subject:"acct_123"},"POST","/api/hybrid-cyber/requests",{serviceId:"document-support",deliveryMode:"remote",summary:"Please format my CV",optionId:"option-document"}));assert.equal(r.status,201);assert.ok(pool.calls.includes("begin"));assert.ok(pool.calls.some(x=>x.includes("request_created")));assert.ok(pool.calls.includes("commit"));});
test("operations reject invalid status transitions",async()=>{const pool=fixture(),d=createHybridCyberDispatch({pool,resolveAccess:async()=>({capabilities:["cyber:operations:use"]})});const r=await d({id:"hybrid-cyber-operations-update"},req({subject:"operator_1"},"PATCH","/api/admin/hybrid-cyber/requests/7d0a1d90-3c44-4f36-8b5a-21a26f38f0b1",{expectedVersion:1,status:"completed"}));assert.equal(r.status,409);});
test("operations status changes are versioned and persisted with timeline",async()=>{const pool=fixture(),d=createHybridCyberDispatch({pool,resolveAccess:async()=>({capabilities:["cyber:operations:use"]})});const r=await d({id:"hybrid-cyber-operations-update"},req({subject:"operator_1"},"PATCH","/api/admin/hybrid-cyber/requests/7d0a1d90-3c44-4f36-8b5a-21a26f38f0b1",{expectedVersion:1,status:"triaged",note:"Reviewed and assigned"}));assert.equal(r.status,200);assert.ok(pool.calls.some(x=>x.includes("status_changed")));assert.ok(pool.calls.includes("commit"));});
test("central dispatcher maps Hybrid Cyber endpoints to its isolated service dispatcher",async()=>{let called=0;const dispatch=createEcosystemDispatch({dispatchers:{hybridCyber:async()=>{called++;return new Response("ok");}}});await dispatch({id:"hybrid-cyber-customer-create"},{});assert.equal(called,1);});

test("guest-capable Hybrid Cyber create route accepts optional verified sessions",async()=>{
 const route=ecosystemRoutes.find(x=>x.id==="hybrid-cyber-customer-create");
 assert.equal(route.optionalAuthentication,true);
 let authenticated=0,seenIdentity="unset";
 const handler=createGatewayHandler({routes:[route],authenticate:async token=>{authenticated++;return {subject:token};},authorize:async()=>({allowed:true}),rateLimit:async()=>({allowed:true}),dispatch:async(_route,request)=>{seenIdentity=request.identity?.subject??null;return new Response("ok");}});
 const guest=await handler(new Request("https://example.test/api/hybrid-cyber/requests",{method:"POST"}));
 assert.equal(guest.status,200);assert.equal(seenIdentity,null);assert.equal(authenticated,0);
 const member=await handler(new Request("https://example.test/api/hybrid-cyber/requests",{method:"POST",headers:{authorization:"Bearer account-123"}}));
 assert.equal(member.status,200);assert.equal(seenIdentity,"account-123");assert.equal(authenticated,1);
});
test("guest request application remains available when administrator pricing is unset",async()=>{
 const d=createHybridCyberDispatch({pool:fixture(),resolveAccess:async()=>({capabilities:[]})});
 const r=await d({id:"hybrid-cyber-customer-create"},req(null,"POST","/api/hybrid-cyber/requests",{serviceId:"document-support",deliveryMode:"remote",summary:"Please format my CV",optionId:"option-document",customerName:"Test Customer",contactEmail:"test@example.com",contactPhone:"+254700000000"}));
 assert.equal(r.status,201);
});
