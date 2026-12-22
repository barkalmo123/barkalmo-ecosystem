import test from "node:test";
import assert from "node:assert/strict";
import {createPostgresAnalyticsFactLoader,POSTGRES_ANALYTICS_SOURCE_MODULES} from "../src/analytics/postgres-analytics-fact-loader.js";

const row=(overrides={})=>({module_id:"business-commerce",source_id:"commerce-orders",metric_key:"orders.count",observed_at:"2026-12-21T00:00:00.000Z",value:"7",currency:null,department_id:null,...overrides});

test("loads privacy-minimized aggregates through the fixed database function",async()=>{
 const calls=[];
 const load=createPostgresAnalyticsFactLoader({pool:{query:async(sql,values)=>{calls.push({sql,values});return {rows:[row()]};}}});
 const facts=await load({moduleIds:["business-commerce"]});
 assert.equal(calls.length,1);assert.match(calls[0].sql,/analytics_private\.read_module_analytics/);
 assert.deepEqual(calls[0].values,[["business-commerce"],null,null,null]);
 assert.equal(facts.length,1);assert.equal(facts[0].moduleId,"business-commerce");
 assert.equal(facts[0].metricKey,"orders.count");assert.equal(facts[0].value,7);
 assert.equal(facts.coverage[0].status,"available");
});

test("requires an explicit non-empty module scope",async()=>{
 const load=createPostgresAnalyticsFactLoader({pool:{query:async()=>({rows:[]})}});
 await assert.rejects(()=>load({moduleIds:[]}),{code:"INVALID_MODULE_SCOPE"});
});

test("reports modules without configured external source as unavailable",async()=>{
 const load=createPostgresAnalyticsFactLoader({pool:{query:async()=>({rows:[]})}});
 const facts=await load({moduleIds:["barkalmo-connect"]});
 assert.equal(facts.length,0);assert.equal(facts.coverage[0].status,"unavailable");
 assert.equal(facts.coverage[0].reason,"SOURCE_ADAPTER_NOT_CONFIGURED");
});

test("isolates source query failures to the affected module",async()=>{
 const load=createPostgresAnalyticsFactLoader({pool:{query:async(_sql,values)=>{if(values[0][0]==="academy")throw new Error("denied");return {rows:[row()]};}}});
 const facts=await load({moduleIds:["academy","business-commerce"]});
 assert.equal(facts.coverage.find(x=>x.moduleId==="academy").status,"unavailable");
 assert.equal(facts.coverage.find(x=>x.moduleId==="business-commerce").status,"available");
});

test("pushes date bounds and inclusive date-only end into the aggregate function",async()=>{
 let captured;
 const load=createPostgresAnalyticsFactLoader({pool:{query:async(sql,values)=>{captured={sql,values};return {rows:[]};}}});
 await load({moduleIds:["business-commerce"],from:"2026-12-01T00:00:00.000Z",to:"2026-12-31"});
 assert.equal(captured.values[1],"2026-12-01T00:00:00.000Z");
 assert.equal(captured.values[2],"2026-12-31T23:59:59.999Z");
});

test("passes department scope to the aggregate boundary and preserves attribution",async()=>{
 const load=createPostgresAnalyticsFactLoader({pool:{query:async(_sql,values)=>({rows:[row({module_id:"finance",source_id:"company-ledger",metric_key:"finance.income_minor",department_id:"dept-001"})]})}});
 const facts=await load({moduleIds:["finance"],departmentIds:["dept-001"]});
 assert.equal(facts[0].dimensions.department_id,"dept-001");
});

test("uses only the fixed source registry and excludes Connect from PostgreSQL sources",()=>{
 assert.ok(POSTGRES_ANALYTICS_SOURCE_MODULES.includes("investor-platform"));
 assert.ok(POSTGRES_ANALYTICS_SOURCE_MODULES.includes("business-commerce"));
 assert.equal(POSTGRES_ANALYTICS_SOURCE_MODULES.length,14);
 assert.ok(!POSTGRES_ANALYTICS_SOURCE_MODULES.includes("hr"));
 assert.ok(!POSTGRES_ANALYTICS_SOURCE_MODULES.includes("barkalmo-connect"));
});

test("loads validated external Connect aggregates with fixed attribution",async()=>{
 const load=createPostgresAnalyticsFactLoader({pool:{query:async()=>({rows:[]})},externalLoaders:{"barkalmo-connect":async()=>({facts:[{moduleId:"barkalmo-connect",metricKey:"posts.approved",value:8,observedAt:"2026-12-21T00:00:00.000Z"}],coverage:{moduleId:"barkalmo-connect",status:"available",sourceCount:1,observationCount:1}})}});
 const facts=await load({moduleIds:["barkalmo-connect"]});
 assert.equal(facts.length,1);assert.equal(facts[0].moduleId,"barkalmo-connect");
 assert.equal(facts[0].sourceId,"connect-operational");assert.equal(facts[0].aggregation,"sum");
});

test("invalid external Connect facts fail closed",async()=>{
 const load=createPostgresAnalyticsFactLoader({pool:{query:async()=>({rows:[]})},externalLoaders:{"barkalmo-connect":async()=>({facts:[{moduleId:"barkalmo-connect",metricKey:"posts.approved",value:Infinity,observedAt:"2026-12-21T00:00:00.000Z"}]})}});
 const facts=await load({moduleIds:["barkalmo-connect"]});
 assert.equal(facts.length,0);assert.equal(facts.coverage[0].status,"unavailable");
});

test("keeps the isolated HR database outside ecosystem analytics",async()=>{
 let calls=0;
 const load=createPostgresAnalyticsFactLoader({pool:{query:async()=>{calls++;return {rows:[]};}}});
 const facts=await load({moduleIds:["hr"]});
 assert.equal(calls,0);
 assert.equal(facts.coverage[0].status,"unavailable");
 assert.equal(facts.coverage[0].reason,"SOURCE_ISOLATED_HR_DATABASE");
});
