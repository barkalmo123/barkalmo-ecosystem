import test from "node:test";
import assert from "node:assert/strict";
import {ecosystemRoutes,ecosystemDispatcherMap,validateEcosystemRoutes} from "../src/gateway/ecosystem-routes.js";
import {ADMIN_MODULES,buildAdminNavigation} from "../src/admin/navigation.js";
import {adminPageCapabilities} from "../src/admin/admin-page-access.js";
test("analytics report route is authenticated and registered in the central gateway",()=>{const route=ecosystemRoutes.find(x=>x.id==="ecosystem-analytics-report");assert.ok(route);assert.equal(route.authenticationRequired,true);assert.deepEqual(route.requiredCapabilities,["analytics:ecosystem:read"]);assert.equal(ecosystemDispatcherMap["ecosystem-analytics-report"],"ecosystemAnalytics");assert.deepEqual(validateEcosystemRoutes(),[]);});
test("analytics workspace is exposed only through the central Control Centre permission catalogue",()=>{const module=ADMIN_MODULES.find(x=>x.id==="ecosystem-intelligence");assert.ok(module);assert.deepEqual(module.routeIds,["ecosystem-analytics-report"]);const navigation=buildAdminNavigation(["analytics:ecosystem:read"]);assert.ok(navigation.some(group=>group.items.some(item=>item.id==="ecosystem-intelligence")));assert.deepEqual(adminPageCapabilities("/admin-ecosystem-intelligence.html"),["analytics:ecosystem:read"]);});
