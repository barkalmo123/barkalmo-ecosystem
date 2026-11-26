import test from "node:test";
import assert from "node:assert/strict";
import { ecosystemRoutes, validateEcosystemRoutes, createEcosystemDispatch, ecosystemDispatcherMap, getEcosystemDispatcherCoverage } from "../src/gateway/ecosystem-routes.js";
import { createEcosystemGateway } from "../src/gateway/ecosystem-gateway.js";
import { createCorsPolicy } from "../src/platform/cors.js";

test("central registry has unique IDs and no method collisions", () => {
  assert.deepEqual(validateEcosystemRoutes(), []);
  assert.equal(new Set(ecosystemRoutes.map(r => r.id)).size, ecosystemRoutes.length);
});
test("finance, workforce and payroll retain distinct capabilities", () => {
  const byId = Object.fromEntries(ecosystemRoutes.map(r => [r.id,r]));
  assert.deepEqual(byId["finance-dashboard"].requiredCapabilities, ["finance:company:read"]);
  assert.deepEqual(byId["hr-workforce-positions"].requiredCapabilities, ["hr:workforce:read"]);
  assert.deepEqual(byId["payroll-compensation-amounts"].requiredCapabilities, ["hr:payroll:amounts:read"]);
  assert.equal(byId["finance-dashboard"].productId,"finance");
});
test("dispatch uses a fixed route ID map and propagates verified identity", async () => {
  let received;
  const dispatch=createEcosystemDispatch({dispatchers:{companyFinance:async(route,req)=>{received={id:route.id,subject:req.identity.subject};return new Response("ok");}}});
  const response=await dispatch({id:"finance-dashboard"},{identity:{subject:"trusted-account"}});
  assert.equal(response.status,200);
  assert.deepEqual(received,{id:"finance-dashboard",subject:"trusted-account"});
});
test("missing adapter and unknown route fail closed", async () => {
  const dispatch=createEcosystemDispatch();
  const a=await dispatch({id:"finance-dashboard"},{requestId:"req-12345678"});
  const b=await dispatch({id:"caller-controlled-route",productId:"finance"},{});
  assert.equal(a.status,503); assert.equal(b.status,503);
  assert.equal((await a.json()).error.code,"PRODUCT_ADAPTER_UNAVAILABLE");
});
test("gateway factory requires trusted infrastructure adapters", () => {
  assert.throws(()=>createEcosystemGateway({}),/authenticate, authorize, rateLimit and dispatch adapters are required/);
});
test("every route has exactly one dispatcher mapping", () => {
  assert.deepEqual(Object.keys(ecosystemDispatcherMap).sort(),ecosystemRoutes.map(r=>r.id).sort());
});

test("account routes separate read access from account mutation access",()=>{const byId=Object.fromEntries(ecosystemRoutes.map(r=>[r.id,r]));assert.deepEqual(byId["admin-account-directory"].methods,["GET"]);assert.deepEqual(byId["admin-account-directory"].requiredCapabilities,["admin:accounts:read"]);assert.deepEqual(byId["admin-account-administration"].methods,["POST","PATCH","DELETE"]);assert.deepEqual(byId["admin-account-administration"].requiredCapabilities,["admin:accounts:manage"]);assert.equal(ecosystemDispatcherMap["admin-account-directory"],"adminAccountAdministration");});
test("dispatcher coverage reports every missing product adapter for readiness",()=>{const partial=getEcosystemDispatcherCoverage({adminDashboard:async()=>new Response("ok")});assert.equal(partial.complete,false);assert.equal(partial.totalRoutes,ecosystemRoutes.length);assert.equal(partial.configuredRoutes,1);assert.ok(partial.missingRouteIds.includes("careers-candidate-api"));assert.deepEqual(partial.staleMappingIds,[]);});
test("dispatcher coverage becomes complete only when all mapped adapters exist",()=>{const keys=[...new Set(Object.values(ecosystemDispatcherMap))];const dispatchers=Object.fromEntries(keys.map(key=>[key,async()=>new Response("ok")]));const coverage=getEcosystemDispatcherCoverage(dispatchers);assert.equal(coverage.complete,true);assert.equal(coverage.configuredRoutes,ecosystemRoutes.length);assert.deepEqual(coverage.missingRouteIds,[]);});
test("audit producer intake is machine authenticated and has no browser-user capability",()=>{const route=ecosystemRoutes.find(r=>r.id==="audit-event-ingest");assert.equal(route.authenticationRequired,false);assert.deepEqual(route.requiredCapabilities,[]);});

test("CORS permits the checkout idempotency header for the approved app origin",()=>{
 const cors=createCorsPolicy({publicAppUrl:"https://ecosystem.barkalmo.co.ke"});
 const response=cors.preflight("https://ecosystem.barkalmo.co.ke");
 assert.equal(response.status,204);
 assert.match(response.headers.get("access-control-allow-headers"),/Idempotency-Key/i);
});

test("CORS permits only the registered Barkalmo ecosystem frontends by default",()=>{
 const cors=createCorsPolicy();
 assert.equal(cors.preflight("https://ecosystem.barkalmo.co.ke")?.status,204);
 assert.equal(cors.preflight("https://barkalmo-ecosystem-preview.onrender.com")?.status,204);
 assert.equal(cors.preflight("https://ktiXz.barkalmo.co.ke")?.status,204);
 assert.equal(cors.preflight("https://api.barkalmo.co.ke"),null);
 assert.equal(cors.preflight("https://untrusted.example") ,null);
});
