import test from "node:test";
import assert from "node:assert/strict";
import { resolveStaticModulePath } from "../src/platform/static-module-paths.js";

test("digital directory root resolves to its own landing page", () => {
  assert.deepEqual(resolveStaticModulePath("/digital"), {
    prefix: "/digital", kind: "entry", targetPath: "/digital/index.html", entryPath: "/digital/index.html", suffix: "", moduleId: null
  });
});

test("native module entry resolves to its existing page", () => {
  const route = resolveStaticModulePath("/digital/academy/");
  assert.equal(route.prefix, "/digital/academy");
  assert.equal(route.kind, "entry");
  assert.equal(route.targetPath, "/digital/academy/index.html");
  assert.equal(route.moduleId,"academy");
});

test("native module assets map back to the built static asset directory", () => {
  const route = resolveStaticModulePath("/digital/academy/assets/app.js");
  assert.equal(route.kind, "file");
  assert.equal(route.targetPath, "/digital/academy/assets/app.js");
  assert.equal(route.moduleId,"academy");
});

test("native module API requests are mapped to the central platform API", () => {
  const route = resolveStaticModulePath("/digital/hr-workspace/api/hr/departments");
  assert.equal(route.kind, "api");
  assert.equal(route.targetPath, "/api/hr/departments");
  assert.equal(route.moduleId,"hr");
});

test("native module nested page requests retain the module prefix for fallback handling", () => {
  const route = resolveStaticModulePath("/digital/website-builder/projects");
  assert.equal(route.kind, "file");
  assert.equal(route.prefix, "/digital/website-builder");
  assert.equal(route.targetPath, "/digital/website-builder/projects");
  assert.equal(route.moduleId,"website-builder");
});

test("LMS School and Community portals resolve to isolated packaged directories", () => {
  const lms = resolveStaticModulePath("/digital/lms-school/");
  assert.equal(lms.kind, "entry");
  assert.equal(lms.targetPath, "/digital/lms-school/index.html");
  const lmsAsset = resolveStaticModulePath("/digital/lms-school/barkalmo-ecosystem-theme.css");
  assert.equal(lmsAsset.kind, "file");
  assert.equal(lmsAsset.targetPath, "/digital/lms-school/barkalmo-ecosystem-theme.css");
  const community = resolveStaticModulePath("/digital/community/");
  assert.equal(community.kind, "entry");
  assert.equal(community.targetPath, "/digital/community/index.html");
  const communityAsset = resolveStaticModulePath("/digital/community/manifest.webmanifest");
  assert.equal(communityAsset.kind, "file");
  assert.equal(communityAsset.targetPath, "/digital/community/manifest.webmanifest");
});

test("LMS and Community API requests remain assigned to the migration proxy", () => {
  assert.equal(resolveStaticModulePath("/digital/lms-school/api/users").kind, "api");
  assert.equal(resolveStaticModulePath("/digital/community/api/groups").kind, "api");
});

test("Cinema Studio resolves as a first-party ecosystem module", () => {
  const route = resolveStaticModulePath("/digital/cinema-studio/");
  assert.equal(route.kind, "entry");
  assert.equal(route.targetPath, "/digital/cinema-studio/index.html");
  const api = resolveStaticModulePath("/digital/cinema-studio/api/v1/cinema/projects");
  assert.equal(api.kind, "api");
  assert.equal(api.targetPath, "/api/v1/cinema/projects");
});

test("direct legacy module entry paths also carry their central module identity",()=>{assert.equal(resolveStaticModulePath("/academy.html").moduleId,"academy");assert.equal(resolveStaticModulePath("/merchant-workspace.html").moduleId,"business-commerce");assert.equal(resolveStaticModulePath("/finance-dashboard.html").moduleId,"finance");assert.equal(resolveStaticModulePath("/admin-dashboard.html"),null);});


test("all foundation workforce routes retain their central module identities",()=>{
 const expected={
  "/digital/admin-control-centre/":"admin-control-centre",
  "/digital/team-operations/":"team-operations",
  "/digital/admin-accounts/":"admin-accounts",
  "/digital/admin-permissions/":"admin-permissions",
  "/digital/admin-audit/":"admin-audit",
  "/digital/admin-organization/":"admin-organization",
  "/digital/admin-employees/":"admin-employees",
  "/digital/admin-departments/":"admin-departments",
  "/digital/admin-employee-lifecycle/":"admin-employee-lifecycle",
  "/digital/admin-workforce/":"admin-workforce",
  "/digital/payroll/":"hr",
  "/digital/company-finance/":"finance",
  "/digital/employee-self-service/":"hr"
 };
 for(const [path,moduleId] of Object.entries(expected)){
  assert.equal(resolveStaticModulePath(path)?.moduleId,moduleId,path);
 }
});


test("public account and authenticated candidate workspace have canonical digital aliases", () => {
  const account = resolveStaticModulePath("/digital/account.html");
  assert.equal(account.kind, "entry");
  assert.equal(account.targetPath, "/account.html");
  const candidate = resolveStaticModulePath("/digital/candidate-workspace.html");
  assert.equal(candidate.kind, "entry");
  assert.equal(candidate.targetPath, "/candidate-workspace.html");
  assert.equal(candidate.moduleId, "careers");
});
