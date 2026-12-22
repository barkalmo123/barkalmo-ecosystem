import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {ecosystemRoutes,ecosystemDispatcherMap,validateEcosystemRoutes} from "../src/gateway/ecosystem-routes.js";
import {ADMIN_MODULES,buildAdminNavigation} from "../src/admin/navigation.js";
import {adminPageCapabilities} from "../src/admin/admin-page-access.js";
test("analytics report route is authenticated and registered in the central gateway",()=>{const route=ecosystemRoutes.find(x=>x.id==="ecosystem-analytics-report");assert.ok(route);assert.equal(route.authenticationRequired,true);assert.deepEqual(route.requiredCapabilities,["analytics:ecosystem:read"]);assert.equal(ecosystemDispatcherMap["ecosystem-analytics-report"],"ecosystemAnalytics");assert.deepEqual(validateEcosystemRoutes(),[]);});
test("analytics workspace is exposed only through the central Control Centre permission catalogue",()=>{const module=ADMIN_MODULES.find(x=>x.id==="ecosystem-intelligence");assert.ok(module);assert.deepEqual(module.routeIds,["ecosystem-analytics-report"]);const navigation=buildAdminNavigation(["analytics:ecosystem:read"]);assert.ok(navigation.some(group=>group.items.some(item=>item.id==="ecosystem-intelligence")));assert.deepEqual(adminPageCapabilities("/admin-ecosystem-intelligence.html"),["analytics:ecosystem:read"]);});

test("module availability controls are registered only in the Superadmin Control Centre",()=>{assert.ok(ecosystemRoutes.some(x=>x.id==="public-module-availability"&&!x.authenticationRequired));assert.ok(ecosystemRoutes.some(x=>x.id==="admin-module-availability"&&x.authenticationRequired));assert.equal(ecosystemDispatcherMap["admin-module-availability"],"moduleAvailability");const module=ADMIN_MODULES.find(x=>x.id==="module-availability-control");assert.ok(module);assert.deepEqual(adminPageCapabilities("/admin-module-availability.html"),["admin:module-availability:manage"]);});

const adapterSource=readFileSync(new URL("../src/platform/adapters.js",import.meta.url),"utf8");
test("platform adapter imports and exposes every analytics runtime component",()=>{
 for(const name of ["createTrustedAnalyticsActorResolver","createEcosystemAnalyticsService","createAnalyticsSubmissionService","createModuleAvailabilityService","createEcosystemAnalyticsDispatch","createModuleAvailabilityDispatch"]){
  assert.match(adapterSource,new RegExp("import\\s+\\{\\s*"+name+"\\s*\\}\\s+from"));
 }
 assert.match(adapterSource,/const ecosystemAnalytics=createEcosystemAnalyticsDispatch\(/);
 assert.match(adapterSource,/moduleAvailability:createModuleAvailabilityDispatch\(/);
});
