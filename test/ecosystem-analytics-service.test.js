import test from "node:test";
import assert from "node:assert/strict";
import {createEcosystemAnalyticsService} from "../src/analytics/analytics-service.js";
const facts=[
 {moduleId:"business-commerce",sourceId:"commerce-api",metricKey:"sales.orders",value:4,observedAt:"2026-12-21T10:00:00Z",quality:"verified",aggregation:"sum",dimensions:{department_id:"analytics"}},
 {moduleId:"business-commerce",sourceId:"commerce-api",metricKey:"sales.orders",value:99,observedAt:"2026-12-21T10:00:00Z",quality:"verified",aggregation:"sum",dimensions:{department_id:"finance"}},
 {moduleId:"academy",sourceId:"academy-api",metricKey:"learning.enrollments",value:8,observedAt:"2026-12-21T10:00:00Z",quality:"verified",aggregation:"sum",dimensions:{department_id:"analytics"}}
];
const analyst={accountId:"staff-001",isSuperAdmin:false,capabilities:["analytics:ecosystem:read","analytics:reports:export"],scope:{moduleIds:["business-commerce"],departmentIds:["analytics"]}};
const admin={accountId:"admin-001",isSuperAdmin:true,capabilities:[],scope:{moduleIds:[],departmentIds:[]}};
const setup=(actor,loadFacts=async()=>facts)=>createEcosystemAnalyticsService({resolveActor:async()=>actor,loadFacts,clock:()=>"2026-12-22T09:00:00.000Z"});
test("report is restricted to explicitly assigned module and department scopes",async()=>{const report=await setup(analyst).getReport({accountId:analyst.accountId});assert.equal(report.summary.factCount,1);assert.equal(report.series[0].value,4);assert.deepEqual(report.series.map(x=>x.moduleId),["business-commerce"]);});
test("requested module outside assigned scope is rejected",async()=>{await assert.rejects(()=>setup(analyst).getReport({accountId:analyst.accountId,filters:{moduleIds:["academy"]}}),{code:"MODULE_SCOPE_DENIED"});});
test("read permission does not imply export permission",async()=>{const reader={...analyst,capabilities:["analytics:ecosystem:read"]};await assert.rejects(()=>setup(reader).exportReport({accountId:reader.accountId}),{code:"FORBIDDEN"});});
test("Superadmin receives full ecosystem facts without module scope",async()=>{const report=await setup(admin).getReport({accountId:admin.accountId});assert.equal(report.summary.factCount,3);assert.equal(report.accessScope.moduleCount,null);});
test("invalid source response fails closed",async()=>{await assert.rejects(()=>setup(analyst,async()=>"not facts").getReport({accountId:analyst.accountId}),{code:"SOURCE_UNAVAILABLE"});});

test("analytics access requires an explicit department assignment as well as module scope",async()=>{const unassigned={...analyst,scope:{moduleIds:["business-commerce"],departmentIds:[]}};await assert.rejects(()=>setup(unassigned).getReport({accountId:unassigned.accountId}),{code:"DEPARTMENT_SCOPE_DENIED"});});
test("report returns source coverage metadata without treating missing sources as zero",async()=>{const load=async()=>{const result=[facts[0]];Object.defineProperty(result,"coverage",{value:[{moduleId:"business-commerce",status:"available",observationCount:1},{moduleId:"academy",status:"unavailable",reason:"SOURCE_ADAPTER_NOT_CONFIGURED",observationCount:0}]});return result;};const report=await setup(analyst,load).getReport({accountId:analyst.accountId});assert.equal(report.coverage[1].status,"unavailable");assert.equal(report.summary.factCount,1);});

test("source coverage survives department and module scope filtering and appears in exports",async()=>{const coverage=[{moduleId:"business-commerce",status:"available",sourceCount:2,observationCount:1},{moduleId:"community",status:"unavailable",reason:"SOURCE_ADAPTER_NOT_CONFIGURED",sourceCount:0,observationCount:0}];const loader=async()=>{const rows=[facts[0]];Object.defineProperty(rows,"coverage",{value:coverage,enumerable:false});return rows;};const service=setup(analyst,loader);const report=await service.getReport({accountId:analyst.accountId});assert.deepEqual(report.coverage,coverage);const exported=await service.exportReport({accountId:analyst.accountId,format:"json"});assert.ok(exported.content.includes("SOURCE_ADAPTER_NOT_CONFIGURED"));});

test("a read capability without explicit module or department scope cannot read reports",async()=>{const noModules={...analyst,scope:{moduleIds:[],departmentIds:["analytics"]}};await assert.rejects(()=>setup(noModules).getReport({accountId:analyst.accountId}),{code:"MODULE_SCOPE_DENIED"});const noDepartments={...analyst,scope:{moduleIds:["business-commerce"],departmentIds:[]}};await assert.rejects(()=>setup(noDepartments).getReport({accountId:analyst.accountId}),{code:"DEPARTMENT_SCOPE_DENIED"});});

test("global department assignment still remains restricted to explicitly assigned modules",async()=>{const globalActor={...analyst,scope:{moduleIds:["business-commerce"],departmentIds:["*"]}};const report=await setup(globalActor).getReport({accountId:analyst.accountId});assert.equal(report.summary.factCount,2);assert.deepEqual(report.series.map(x=>x.moduleId),["business-commerce"]);});
