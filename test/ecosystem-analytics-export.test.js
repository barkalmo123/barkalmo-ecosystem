import test from "node:test";
import assert from "node:assert/strict";
import {buildAnalyticsReport} from "../src/analytics/analytics-contract.js";
import {buildAnalyticsExport} from "../src/analytics/analytics-export.js";
const report=()=>buildAnalyticsReport({facts:[{moduleId:"business-commerce",sourceId:"commerce-api",metricKey:"sales.revenue_minor",value:1200,currency:"KES",observedAt:"2026-12-22T10:00:00Z",quality:"verified",aggregation:"sum",dimensions:{channel:"web"}}]});
test("exports a versioned JSON report with provenance and filters",()=>{const out=buildAnalyticsExport(report());const parsed=JSON.parse(out.content);assert.equal(out.fileExtension,"json");assert.equal(parsed.schemaVersion,1);assert.equal(parsed.series[0].value,1200);assert.equal(parsed.integrity.sourceAttributionRequired,true);});
test("exports tabular CSV with stable headers and escaped cells",()=>{const out=buildAnalyticsExport(report(),{format:"csv"});assert.match(out.content,/"moduleId","metricKey","currency"/);assert.match(out.content,/"business-commerce"/);assert.match(out.content,/\r\n$/);});
test("neutralizes spreadsheet formula injection",()=>{const r=report();r.series[0].metricKey="=HYPERLINK(\"https://bad.example\")";const out=buildAnalyticsExport(r,{format:"csv"});assert.match(out.content,/'=HYPERLINK/);});
test("rejects unsupported formats and malformed reports",()=>{assert.throws(()=>buildAnalyticsExport(report(),{format:"xlsx"}),e=>e.code==="UNSUPPORTED_FORMAT");assert.throws(()=>buildAnalyticsExport({series:[]}),e=>e.code==="INVALID_REPORT");});
