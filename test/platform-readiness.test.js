import test from "node:test";
import assert from "node:assert/strict";
import { buildPlatformReadiness } from "../src/platform/readiness.js";

test("readiness requires both a healthy database and complete route adapters",()=>{
 const report=buildPlatformReadiness({databaseReady:true,dispatcherCoverage:{complete:false,totalRoutes:34,configuredRoutes:9}});
 assert.equal(report.ready,false);
 assert.equal(report.status,"not_ready");
 assert.deepEqual(report.checks,{database:"ready",gateway:"incomplete"});
 assert.deepEqual(report.routes,{total:34,configured:9,missing:25});
});
test("readiness succeeds only when database and gateway are ready",()=>{
 const report=buildPlatformReadiness({databaseReady:true,dispatcherCoverage:{complete:true,totalRoutes:34,configuredRoutes:34}});
 assert.equal(report.ready,true);
 assert.equal(report.status,"ready");
 assert.deepEqual(report.checks,{database:"ready",gateway:"complete"});
 assert.deepEqual(report.routes,{total:34,configured:34,missing:0});
});
test("missing readiness inputs fail closed without leaking route names",()=>{
 const report=buildPlatformReadiness({});
 assert.equal(report.ready,false);
 assert.deepEqual(report.routes,{total:0,configured:0,missing:0});
 assert.equal("missingRouteIds" in report,false);
});
