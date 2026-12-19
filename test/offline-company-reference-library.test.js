import test from "node:test";
import assert from "node:assert/strict";
import {createOfflineCompanyReferenceService} from "../src/offline-company/reference-service.js";
import {createOfflineCompanyDeviceDispatch} from "../src/offline-company/device-registry-http.js";
import {offlineCompanyDeviceRoutes} from "../src/gateway/offline-company-device-routes.js";
import {validateEcosystemRoutes} from "../src/gateway/ecosystem-routes.js";

function fixture(){
 const rows=new Map(),events=[];
 const repository={
  async createDraft(v){const row={referenceId:v.referenceId,...v,sourceVersion:1,publicationState:"draft",offlinePolicy:"private"};rows.set(v.referenceId,row);events.push("created");return row;},
  async updateDraft(v){const row=rows.get(v.referenceId);if(!row||row.publicationState!=="draft")throw Object.assign(new Error("not editable"),{code:"REFERENCE_NOT_EDITABLE"});Object.assign(row,v,{sourceVersion:row.sourceVersion+1});events.push("updated");return row;},
  async publish(v){const row=rows.get(v.referenceId);if(!row||row.publicationState!=="draft")throw Object.assign(new Error("not publishable"),{code:"REFERENCE_NOT_PUBLISHABLE"});Object.assign(row,{publicationState:"published",offlinePolicy:"public-reference",publishedBy:v.actorAccountId});events.push("published");return row;},
  async withdraw(v){const row=rows.get(v.referenceId);if(!row||row.publicationState!=="published")throw Object.assign(new Error("not withdrawable"),{code:"REFERENCE_NOT_WITHDRAWABLE"});Object.assign(row,{publicationState:"withdrawn",offlinePolicy:"private"});events.push("withdrawn");return row;},
  async listAdmin(){return [...rows.values()];},
  async listPublished(){return [...rows.values()].filter(row=>row.publicationState==="published"&&row.offlinePolicy==="public-reference").map(row=>({id:row.referenceId,category:row.category,title:row.title,summary:row.summary,content:row.content,sourceVersion:String(row.sourceVersion),publishedAt:"2026-12-20T00:00:00.000Z",published:true,offlinePolicy:"public-reference"}));}
 };
 const service=createOfflineCompanyReferenceService({repository,authorize:async({actor,permission})=>actor.accountId==="admin-1"?["offline-company:references:manage","offline-company:access"].includes(permission):actor.accountId==="employee-1"&&permission==="offline-company:access",idFactory:()=>"ref-1",clock:()=>new Date("2026-12-20T00:00:00.000Z")});
 return {service,repository,rows,events};
}
const admin={accountId:"admin-1",permissions:["offline-company:references:manage","offline-company:access"]};
const employee={accountId:"employee-1",permissions:["offline-company:access"]};
const input={category:"policy-summary",title:"Approved leave overview",summary:"A short approved overview.",content:"Refer to the current HR policy for authoritative details."};

test("reference publishing is explicit and only published public references enter employee feed",async()=>{
 const {service,rows,events}=fixture();
 const draft=await service.createDraft({actor:admin,input});
 assert.equal(draft.publicationState,"draft");
 assert.equal(draft.offlinePolicy,"private");
 assert.deepEqual(await service.listPublished({actor:employee}),[]);
 await service.publish({actor:admin,referenceId:"ref-1"});
 const feed=await service.listPublished({actor:employee});
 assert.equal(feed.length,1);
 assert.equal(feed[0].offlinePolicy,"public-reference");
 assert.equal(feed[0].published,true);
 assert.deepEqual(events,["created","published"]);
 assert.equal(rows.get("ref-1").publicationState,"published");
});

test("reference content validation rejects unsupported categories and missing fields",async()=>{
 const {service}=fixture();
 await assert.rejects(service.createDraft({actor:admin,input:{...input,category:"payroll"}}),{code:"INVALID_REFERENCE"});
 await assert.rejects(service.createDraft({actor:admin,input:{...input,title:" "}}),{code:"INVALID_REFERENCE"});
});

test("reference management requires its dedicated Superadmin capability",async()=>{
 const {service}=fixture();
 await assert.rejects(service.createDraft({actor:employee,input}),{code:"FORBIDDEN"});
 await assert.rejects(service.listAdmin({actor:employee}),{code:"FORBIDDEN"});
});

test("withdrawing a reference removes it from the next approved feed",async()=>{
 const {service}=fixture();
 await service.createDraft({actor:admin,input});
 await service.publish({actor:admin,referenceId:"ref-1"});
 assert.equal((await service.listPublished({actor:employee})).length,1);
 await service.withdraw({actor:admin,referenceId:"ref-1"});
 assert.deepEqual(await service.listPublished({actor:employee}),[]);
});

test("reference gateway routes require central authentication and the correct capability",()=>{
 const published=offlineCompanyDeviceRoutes.find(route=>route.id==="offline-company-reference-published");
 const adminList=offlineCompanyDeviceRoutes.find(route=>route.id==="offline-company-reference-admin-list");
 assert.equal(published.authenticationRequired,true);
 assert.deepEqual(published.requiredCapabilities,["offline-company:access"]);
 assert.equal(adminList.authenticationRequired,true);
 assert.deepEqual(adminList.requiredCapabilities,["offline-company:references:manage"]);
});

test("reference dispatcher returns published feed and fails closed when service is absent",async()=>{
 const {service}=fixture();
 await service.createDraft({actor:admin,input});
 await service.publish({actor:admin,referenceId:"ref-1"});
 const dispatch=createOfflineCompanyDeviceDispatch({service:{},policyService:{},referenceService:service});
 const response=await dispatch({id:"offline-company-reference-published"},{identity:{subject:"admin-1"},requestId:"r1"});
 assert.equal(response.status,200);
 assert.equal((await response.json()).data.references.length,1);
 const unavailable=createOfflineCompanyDeviceDispatch({service:{},policyService:{}});
 const denied=await unavailable({id:"offline-company-reference-published"},{identity:{subject:"employee-1"},requestId:"r2"});
 assert.equal(denied.status,503);
});
test("complete ecosystem gateway route set remains unambiguous after adding reference endpoints",()=>{assert.deepEqual(validateEcosystemRoutes(),[]);});

test("reference library migration keeps content in central identity schema and grants the new capability",async()=>{
 const migration=await (await import("node:fs/promises")).readFile(new URL("../supabase/migrations/20261220170000_offline_company_public_reference_library.sql",import.meta.url),"utf8");
 assert.match(migration,/identity_private\.offline_company_public_references/);
 assert.match(migration,/offline-company:references:manage/);
 assert.match(migration,/enable row level security/i);
 assert.match(migration,/revoke all on identity_private\.offline_company_public_references from public,anon,authenticated/i);
 assert.match(migration,/publication_state='published'/);
 assert.match(migration,/offline_policy='public-reference'/);
 assert.doesNotMatch(migration,/hr_private|payroll|salary|payment_destination/i);
});
