import test from "node:test";
import assert from "node:assert/strict";
import { getDashboardSnapshot, getRoleNavigation, filterSurfaces } from "../src/admin/dashboard-model.js";

test("dashboard snapshot counts every mapped ecosystem domain",()=>{const s=getDashboardSnapshot();assert.equal(s.total,s.surfaces.length);assert.equal(Object.values(s.counts).reduce((a,b)=>a+b,0),s.total);});
test("department manager navigation is permission-filtered",()=>{const groups=getRoleNavigation("Department manager");const items=groups.flatMap(g=>g.items);assert.ok(items.some(x=>x.id==="employees"));assert.ok(!items.some(x=>x.id==="payroll"));});
test("finance manager receives finance navigation without HR compensation access",()=>{const items=getRoleNavigation("Finance manager").flatMap(g=>g.items);assert.ok(items.some(x=>x.id==="company-finance"));assert.ok(items.some(x=>x.id==="accounting"));assert.ok(!items.some(x=>x.id==="payroll"));});
test("surface filtering supports domain, status and search",()=>{assert.ok(filterSurfaces({domain:"Finance"}).some(x=>x.id==="finance"));assert.ok(filterSurfaces({status:"planned"}).every(x=>x.status==="planned"));assert.ok(filterSurfaces({query:"merchant"}).some(x=>x.id==="eshops"));});
