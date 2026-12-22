import test from "node:test";
import assert from "node:assert/strict";
import { getDashboardSnapshot, getRoleNavigation, filterSurfaces } from "../src/admin/dashboard-model.js";
import { ADMIN_MODULES } from "../src/admin/navigation.js";
import { ecosystemRoutes } from "../src/gateway/ecosystem-routes.js";
import { buildAdminNavigation } from "../src/admin/navigation.js";

test("dashboard snapshot counts every mapped ecosystem domain",()=>{const s=getDashboardSnapshot();assert.equal(s.total,s.surfaces.length);assert.equal(Object.values(s.counts).reduce((a,b)=>a+b,0),s.total);});
test("department manager navigation exposes only granted HR read scopes",()=>{const items=getRoleNavigation("Department manager").flatMap(g=>g.items);assert.ok(items.some(x=>x.id==="employees"));assert.ok(items.some(x=>x.id==="workforce"));assert.ok(!items.some(x=>x.id==="compensation"));assert.ok(!items.some(x=>x.id==="company-finance"));});
test("finance manager receives company finance but not HR compensation",()=>{const items=getRoleNavigation("Finance manager").flatMap(g=>g.items);assert.ok(items.some(x=>x.id==="company-finance"));assert.ok(!items.some(x=>x.id==="compensation"));assert.ok(!items.some(x=>x.id==="employees"));});
test("navigation entries resolve to real authenticated gateway route declarations",()=>{const ids=new Set(ecosystemRoutes.map(r=>r.id));assert.ok(ADMIN_MODULES.length>0);for(const module of ADMIN_MODULES){assert.ok(module.href.endsWith(".html")||module.href.startsWith("https://barkalmo-connect.onrender.com/"),module.id+" must use a local HTML page or the verified Connect workspace origin");assert.ok(module.routeIds.length>0);for(const id of module.routeIds)assert.ok(ids.has(id),id);}});
test("account navigation is visible to readers and declares a separate mutation capability",()=>{const item=buildAdminNavigation(["admin:accounts:read"]).flatMap(g=>g.items).find(x=>x.id==="accounts");assert.ok(item);assert.deepEqual(item.requiredCapabilities,["admin:accounts:read","admin:accounts:manage"]);assert.ok(!buildAdminNavigation([]).flatMap(g=>g.items).some(x=>x.id==="accounts"));});
test("compensation navigation is restricted to its explicit amount-read capability",()=>{const finance=getRoleNavigation("Finance manager").flatMap(g=>g.items);assert.ok(!finance.some(x=>x.sensitive));const ceo=getRoleNavigation("CEO / Director").flatMap(g=>g.items);assert.ok(ceo.some(x=>x.id==="compensation"&&x.sensitive));});
test("surface filtering supports domain, status and search",()=>{assert.ok(filterSurfaces({domain:"Finance"}).some(x=>x.id==="finance"));assert.ok(filterSurfaces({status:"planned"}).every(x=>x.status==="planned"));assert.ok(filterSurfaces({query:"merchant"}).some(x=>x.id==="eshops"));});

test("HR managers receive the employee lifecycle workspace through authenticated onboarding and exit routes",()=>{const items=getRoleNavigation("HR manager").flatMap(g=>g.items);const lifecycle=items.find(x=>x.id==="employee-lifecycle");assert.ok(lifecycle);assert.ok(lifecycle.routeIds.includes("hr-exit-process"));assert.ok(lifecycle.routeIds.includes("hr-onboarding-directory"));});
test("administrators receive connector readiness in the central Control Centre",()=>{const items=buildAdminNavigation(["admin:integrations:manage"]).flatMap(g=>g.items);assert.ok(items.some(x=>x.id==="integrations"&&x.href==="/admin-integrations.html"));});
