import test from "node:test";
import assert from "node:assert/strict";
import { isCentralModuleApiRoute } from "../src/platform/central-module-api-paths.js";

const api = targetPath => ({ kind: "api", targetPath });

test("Careers public vacancy endpoints use the central gateway", () => {
  assert.equal(isCentralModuleApiRoute(api("/api/public/careers/vacancies"), "GET"), true);
  assert.equal(isCentralModuleApiRoute(api("/api/jobs"), "GET"), true);
  assert.equal(isCentralModuleApiRoute(api("/api/jobs/123e4567-e89b-12d3-a456-426614174000"), "GET"), true);
});

test("Careers candidate operations use the central gateway only for registered methods", () => {
  assert.equal(isCentralModuleApiRoute(api("/api/careers/me/profile"), "GET"), true);
  assert.equal(isCentralModuleApiRoute(api("/api/careers/applications"), "POST"), true);
  assert.equal(isCentralModuleApiRoute(api("/api/careers/me/profile"), "DELETE"), false);
});

test("Careers recruiter operations use the central gateway only for registered methods", () => {
  assert.equal(isCentralModuleApiRoute(api("/api/admin/careers/applications"), "GET"), true);
  assert.equal(isCentralModuleApiRoute(api("/api/admin/careers/vacancies"), "POST"), true);
  assert.equal(isCentralModuleApiRoute(api("/api/admin/careers/vacancies"), "DELETE"), false);
  assert.equal(isCentralModuleApiRoute(api("/api/admin/careers/updates/123e4567-e89b-42d3-a456-426614174000"), "DELETE"), true);
});

test("unmigrated module APIs remain on their configured bridge", () => {
  assert.equal(isCentralModuleApiRoute(api("/api/me"), "GET"), false);
  assert.equal(isCentralModuleApiRoute(api("/api/applications"), "POST"), false);
  assert.equal(isCentralModuleApiRoute(api("/api/lms/users"), "GET"), false);
  assert.equal(isCentralModuleApiRoute({ kind: "file", targetPath: "/api/careers/me/profile" }, "GET"), false);
});

test("LMS central routes accept only exact tenant payment and activation paths",()=>{
 assert.equal(isCentralModuleApiRoute(api("/api/lms/schools"),"GET"),true);
 assert.equal(isCentralModuleApiRoute(api("/api/lms/schools/22222222-2222-4222-8222-222222222222"),"POST"),true);
 assert.equal(isCentralModuleApiRoute(api("/api/lms/schools/22222222-2222-4222-8222-222222222222/payment-methods"),"GET"),true);
 assert.equal(isCentralModuleApiRoute(api("/api/lms/schools/22222222-2222-4222-8222-222222222222/payment-methods/44444444-4444-4444-8444-444444444444"),"PATCH"),true);
 assert.equal(isCentralModuleApiRoute(api("/api/lms/schools/22222222-2222-4222-8222-222222222222/activation"),"PATCH"),true);
 assert.equal(isCentralModuleApiRoute(api("/api/lms/schools/22222222-2222-4222-8222-222222222222/payment-methods/extra"),"GET"),false);
 assert.equal(isCentralModuleApiRoute(api("/api/lms/schools/22222222-2222-4222-8222-222222222222/activation"),"GET"),false);
});
