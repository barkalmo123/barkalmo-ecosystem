import test from "node:test";
import assert from "node:assert/strict";
import {createWebsiteBuilderDispatch} from "../src/builder/website-builder-dispatch.js";
import {validateEcosystemRoutes,ecosystemRoutes,createEcosystemDispatch} from "../src/gateway/ecosystem-routes.js";
function fixture(pricingMode="free"){
 const projects=new Map(),versions=[];
 const toRow=p=>({project_id:p.projectId,owner_account_id:p.ownerAccountId,name:p.name,template_id:p.templateId,editor_mode:p.mode,html_source:p.html,css_source:p.css,js_source:p.js,content_fields:p.contentFields,custom_code_enabled:p.customCodeEnabled,status:p.status,current_version:p.currentVersion,created_at:new Date(p.createdAt),updated_at:new Date(p.updatedAt)});
 const pool={
  projects,versions,
  async query(sql,params=[]){
   if(sql.includes("billing_private.service_pricing"))return {rows:[{pricing_mode:pricingMode,amount:pricingMode==="fixed"?100:null,active:true,currency:"KES"}]};
   if(sql.includes("from builder.website_projects")&&sql.includes("owner_account_id = $1")&&sql.includes("order by"))return {rows:[...projects.values()].filter(p=>p.ownerAccountId===params[0]).map(toRow).slice(0,params[3])};
   if(sql.includes("from builder.website_projects")&&sql.includes("project_id = $1")){const p=projects.get(params[0]);return {rows:p&&p.ownerAccountId===params[1]?[toRow(p)]:[]};}
   if(sql.includes("from builder.website_project_versions"))return {rows:versions.filter(v=>v.projectId===params[0]&&v.ownerAccountId===params[1]).map(v=>({project_id:v.projectId,owner_account_id:v.ownerAccountId,version_number:v.versionNumber,snapshot:v.snapshot,created_at:new Date(v.createdAt)}))};
   return {rows:[]};
  },
  async connect(){return {async query(sql,p=[]){
   if(sql.startsWith("insert into builder.website_projects")){const project={projectId:p[0],ownerAccountId:p[1],name:p[2],templateId:p[3],mode:p[4],html:p[5],css:p[6],js:p[7],contentFields:JSON.parse(p[8]),customCodeEnabled:p[9],status:p[10],currentVersion:p[11],createdAt:p[12],updatedAt:p[13]};projects.set(project.projectId,project);return {rows:[toRow(project)]};}
   if(sql.startsWith("insert into builder.website_project_versions")){versions.push({projectId:p[0],ownerAccountId:p[1],versionNumber:p[2],snapshot:JSON.parse(p[3]),createdAt:p[4]});return {rows:[]};}
   if(sql.startsWith("update builder.website_projects")){const project=projects.get(p[0]);if(!project||project.ownerAccountId!==p[1]||project.currentVersion!==p[2])return {rows:[]};Object.assign(project,{name:p[3],templateId:p[4],mode:p[5],html:p[6],css:p[7],js:p[8],contentFields:JSON.parse(p[9]),customCodeEnabled:p[10],currentVersion:p[11],updatedAt:p[12]});return {rows:[toRow(project)]};}
   return {rows:[]};
  },release(){}};}
 };
 return pool;
}
const req=(subject,method,pathname,body,search="")=>({identity:subject?{subject}:null,method,pathname,body:body===undefined?null:new TextEncoder().encode(JSON.stringify(body)),search});
const snapshot={templateId:"studio-business",mode:"visual",html:"<main>Hello</main>",css:"main{color:#222}",js:"",contentFields:{headline:"Hello"},customCodeEnabled:true};
test("website builder project and asset routes are registered without ambiguous gateway routes",()=>{assert.deepEqual(validateEcosystemRoutes(),[]);assert.ok(ecosystemRoutes.some(r=>r.id==="website-builder-projects"));assert.ok(ecosystemRoutes.some(r=>r.id==="website-builder-assets"));});
test("cloud project API requires a verified gateway identity",async()=>{const dispatch=createWebsiteBuilderDispatch({pool:fixture()});const r=await dispatch({},req(null,"GET","/api/v1/builder/projects"));assert.equal(r.status,401);});
test("cloud project API rejects malformed project input",async()=>{const dispatch=createWebsiteBuilderDispatch({pool:fixture()});const r=await dispatch({},req("account-1","POST","/api/v1/builder/projects",{name:"Website",snapshot:{templateId:"bad",mode:"invalid"}}));assert.equal(r.status,400);});
test("creates account-owned project and immutable first version",async()=>{const pool=fixture(),dispatch=createWebsiteBuilderDispatch({pool,idFactory:()=>"project_identifier_001",now:()=>new Date("2026-11-27T10:00:00Z")});const r=await dispatch({},req("account-1","POST","/api/v1/builder/projects",{name:"My Website",snapshot}));const body=await r.json();assert.equal(r.status,201);assert.equal(body.data.ownerAccountId,"account-1");assert.equal(body.data.currentVersion,1);assert.equal(pool.versions.length,1);});
test("project list and reads are scoped to the signed-in account",async()=>{const pool=fixture(),dispatch=createWebsiteBuilderDispatch({pool,idFactory:()=>"project_identifier_002"});await dispatch({},req("owner-a","POST","/api/v1/builder/projects",{name:"A",snapshot}));let r=await dispatch({},req("owner-b","GET","/api/v1/builder/projects"));assert.equal((await r.json()).data.items.length,0);r=await dispatch({},req("owner-a","GET","/api/v1/builder/projects"));assert.equal((await r.json()).data.items.length,1);r=await dispatch({},req("owner-b","GET","/api/v1/builder/projects/project_identifier_002"));assert.equal(r.status,404);});
test("version history endpoint returns only owner project history",async()=>{const pool=fixture(),dispatch=createWebsiteBuilderDispatch({pool,idFactory:()=>"project_identifier_003"});await dispatch({},req("owner-a","POST","/api/v1/builder/projects",{name:"A",snapshot}));const r=await dispatch({},req("owner-a","GET","/api/v1/builder/projects/project_identifier_003/versions"));assert.equal(r.status,200);assert.equal((await r.json()).data.length,1);});
test("gateway dispatcher maps builder API to its dedicated adapter",async()=>{let called=0;const dispatch=createEcosystemDispatch({dispatchers:{websiteBuilder:async()=>{called++;return new Response("ok");}}});await dispatch({id:"website-builder-projects"},{});assert.equal(called,1);});

test("website builder blocks project creation when administrator pricing is unset",async()=>{const dispatch=createWebsiteBuilderDispatch({pool:fixture("unset")});const r=await dispatch({},req("account-1","POST","/api/v1/builder/projects",{name:"Website",snapshot}));assert.equal(r.status,409);assert.equal((await r.json()).error.code,"WEBSITE_PLAN_NOT_CONFIGURED");});
test("website builder blocks paid plan until checkout is connected",async()=>{const dispatch=createWebsiteBuilderDispatch({pool:fixture("fixed")});const r=await dispatch({},req("account-1","POST","/api/v1/builder/projects",{name:"Website",snapshot}));assert.equal(r.status,402);assert.equal((await r.json()).error.code,"WEBSITE_PLAN_NOT_AVAILABLE");});
test("publishing rechecks the active plan instead of relying on the plan at project creation",async()=>{const pool=fixture("free"),dispatch=createWebsiteBuilderDispatch({pool,idFactory:()=>"project_publish_gate_001"});await dispatch({},req("owner-a","POST","/api/v1/builder/projects",{name:"A",snapshot}));pool.query=async(sql,params=[])=>{if(sql.includes("billing_private.service_pricing"))return {rows:[{pricing_mode:"fixed",active:true}]};if(sql.includes("from builder.website_projects")&&sql.includes("project_id = $1")){const p=pool.projects.get(params[0]);return {rows:p&&p.ownerAccountId===params[1]?[{project_id:p.projectId,owner_account_id:p.ownerAccountId,name:p.name,template_id:p.templateId,editor_mode:p.mode,html_source:p.html,css_source:p.css,js_source:p.js,content_fields:p.contentFields,custom_code_enabled:p.customCodeEnabled,status:p.status,current_version:p.currentVersion,created_at:new Date(p.createdAt),updated_at:new Date(p.updatedAt)}]:[]};}return {rows:[]};};const r=await dispatch({},req("owner-a","POST","/api/v1/builder/projects/project_publish_gate_001/publish",{slug:"portfolio-test"}));assert.equal(r.status,402);assert.equal((await r.json()).error.code,"WEBSITE_PLAN_NOT_AVAILABLE");});

test("cloud media routes fail closed until private storage and scanning are configured",async()=>{
 const dispatch=createWebsiteBuilderDispatch({pool:fixture()});
 const r=await dispatch({},req("account-1","GET","/api/v1/builder/projects/project_identifier_010/assets"));
 assert.equal(r.status,503);
 assert.equal((await r.json()).error.code,"WEBSITE_MEDIA_STORAGE_NOT_CONFIGURED");
});
test("cloud media API uses the gateway-verified owner identity",async()=>{
 const calls=[];
 const assetService={
  requestUpload:async(identity,input)=>{calls.push({identity,input});return {asset:{assetId:"asset-identifier-0001",projectId:input.projectId,ownerAccountId:identity.subject,fileName:input.fileName,contentType:input.contentType,sizeBytes:input.sizeBytes,status:"pending_scan",createdAt:"2026-11-27T00:00:00.000Z"},uploadUrl:"https://private.example/upload",expiresAt:1795565100};},
  completeUpload:async()=>null,getPreviewUrl:async()=>null,list:async()=>[],remove:async()=>false
 };
 const dispatch=createWebsiteBuilderDispatch({pool:fixture(),assetService});
 const r=await dispatch({},req("trusted-owner","POST","/api/v1/builder/projects/project_identifier_011/assets",{fileName:"logo.png",contentType:"image/png",sizeBytes:1024,ownerAccountId:"attacker"}));
 const body=await r.json();
 assert.equal(r.status,201);
 assert.equal(calls[0].identity.subject,"trusted-owner");
 assert.equal(calls[0].input.projectId,"project_identifier_011");
 assert.equal(body.data.asset.ownerAccountId,undefined);
 assert.equal(body.data.asset.objectKey,undefined);
});
