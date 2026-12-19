import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ADMIN_MODULES } from "../src/admin/navigation.js";
import { ecosystemRoutes } from "../src/gateway/ecosystem-routes.js";

test("Offline Company Superadmin entry exposes every device and installer governance operation", () => {
  const entry = ADMIN_MODULES.find(item => item.id === "offline-company-devices");
  assert.ok(entry);
  assert.equal(entry.permission, "offline-company:devices:manage");
  assert.equal(entry.href, "/offline-company-admin.html");
  for (const routeId of [
    "offline-company-lease-policy",
    "offline-company-activation-key-issue",
    "offline-company-device-pending",
    "offline-company-device-decision",
    "offline-company-device-credential-rotate",
    "offline-company-release-upload",
    "offline-company-release-finalize",
    "offline-company-release-publish",
    "offline-company-release-withdraw",
    "offline-company-release-list",
    "offline-company-release-download",
    "offline-company-reference-admin-list",
    "offline-company-reference-create",
    "offline-company-reference-update",
    "offline-company-reference-publish",
    "offline-company-reference-withdraw"
  ]) {
    assert.ok(entry.routeIds.includes(routeId), "missing Superadmin navigation route " + routeId);
    assert.ok(ecosystemRoutes.some(route => route.id === routeId), "missing gateway route " + routeId);
  }
});

test("device credential rotation remains a protected POST route", () => {
  const route = ecosystemRoutes.find(item => item.id === "offline-company-device-credential-rotate");
  assert.ok(route);
  assert.deepEqual(route.methods, ["POST"]);
  assert.equal(route.authenticationRequired, true);
  assert.deepEqual(route.requiredCapabilities, ["offline-company:devices:manage"]);
});

test("Superadmin page contains no direct role assignment or permission escalation controls", async () => {
  const page = await readFile(new URL("../offline-company-admin.html", import.meta.url), "utf8");
  const script = await readFile(new URL("../public/digital/offline-company/admin.js", import.meta.url), "utf8");
  assert.match(page, /SUPERADMIN CONTROL CENTRE/);
  assert.match(script, /offline-company\/devices\/credential-rotate/);
  assert.doesNotMatch(script, /admin:permissions:manage|hr:payroll:amounts:read|finance:company:manage/);
});
