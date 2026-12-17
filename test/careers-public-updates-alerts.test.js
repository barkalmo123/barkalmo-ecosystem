import test from "node:test";
import assert from "node:assert/strict";
import {createCentralCareersDispatcher} from "../src/careers/central-careers-adapter.js";
import {careersGatewayRoutes} from "../src/gateway/careers-routes.js";
import {isCentralModuleApiRoute} from "../src/platform/central-module-api-paths.js";

const id="123e4567-e89b-42d3-a456-426614174000";
const request=(overrides={})=>({method:"GET",pathname:"/",identity:{subject:id},body:new Uint8Array(),search:"",...overrides});

test("Careers public updates and alerts are registered as central public routes",()=>{
 const ids=careersGatewayRoutes.map(route=>route.id);
 assert.ok(ids.includes("careers-public-updates"));
 assert.ok(ids.includes("careers-public-alerts"));
 const updates=careersGatewayRoutes.find(route=>route.id==="careers-public-updates");
 const alerts=careersGatewayRoutes.find(route=>route.id==="careers-public-alerts");
 assert.equal(updates.authenticationRequired,false);
 assert.equal(alerts.authenticationRequired,false);
 assert.ok(careersGatewayRoutes.find(route=>route.id==="careers-admin-api").methods.includes("DELETE"));
});

test("Careers public updates and job alert endpoints bypass the legacy module proxy",()=>{
 const apiRoute={kind:"api",targetPath:"/api/public/careers/updates"};
 assert.equal(isCentralModuleApiRoute(apiRoute,"GET"),true);
 assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/public/careers/alerts"},"POST"),true);
 assert.equal(isCentralModuleApiRoute({kind:"api",targetPath:"/api/public/careers/alerts/unsubscribe"},"GET"),true);
});

test("public recruitment updates are served from the central Careers schema",async()=>{
 let sql="";
 const pool={query:async(value)=>{sql=value;return {rows:[{id,title:"Recruitment notice",body:"Applications are open."}]};},connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-public-updates"},request({pathname:"/api/public/careers/updates"}));
 assert.equal(response.status,200);
 assert.match(sql,/careers_private\.public_updates/);
 assert.equal((await response.json()).data.length,1);
});

test("job alert signup validates and normalizes email before storing an opt-in",async()=>{
 let values;
 const pool={query:async(sql,args)=>{values=args;assert.match(sql,/careers_private\.job_alert_subscriptions/);return {rows:[{id:"subscription"}]};},connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-public-alerts"},request({method:"POST",pathname:"/api/public/careers/alerts",identity:null,body:new TextEncoder().encode(JSON.stringify({email:"  Candidate@Example.com ",department:" Data "}))}));
 assert.equal(response.status,201);
 assert.deepEqual(values,["candidate@example.com","Data"]);
});

test("job alert signup rejects invalid email without database access",async()=>{
 let queried=false;
 const pool={query:async()=>{queried=true;return {rows:[]};},connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-public-alerts"},request({method:"POST",pathname:"/api/public/careers/alerts",identity:null,body:new TextEncoder().encode(JSON.stringify({email:"not-an-email"}))}));
 assert.equal(response.status,400);
 assert.equal(queried,false);
});

test("job alert unsubscribe deactivates only the matching unguessable token",async()=>{
 let values;
 const pool={query:async(sql,args)=>{values=args;assert.match(sql,/unsubscribe_token/);return {rows:[],rowCount:1};},connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-public-alerts"},request({method:"GET",pathname:"/api/public/careers/alerts/unsubscribe",identity:null,search:"?token="+id}));
 assert.equal(response.status,200);
 assert.deepEqual(values,[id]);
});

test("recruiter can publish a public recruitment update through the central adapter",async()=>{
 let values,sql="";
 const pool={query:async(query,args)=>{sql=query;values=args;return {rows:[{id,title:"Update",body:"New intake",published:true}]};},connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-admin-api"},request({method:"POST",pathname:"/api/admin/careers/updates",body:new TextEncoder().encode(JSON.stringify({title:"Update",body:"New intake",published:true}))}));
 assert.equal(response.status,201);
 assert.match(sql,/insert into careers_private\.public_updates/);
 assert.equal(values[3],id);
});

test("candidate notifications are scoped to the signed-in central account email",async()=>{
 let values,sql="";
 const pool={query:async(query,args)=>{sql=query;values=args;return {rows:[]};},connect:async()=>({})};
 const dispatch=createCentralCareersDispatcher({pool});
 const response=await dispatch({id:"careers-candidate-api"},request({pathname:"/api/careers/me/notifications"}));
 assert.equal(response.status,200);
 assert.match(sql,/identity_private\.accounts/);
 assert.deepEqual(values,[id]);
});
