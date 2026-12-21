import test from "node:test";
import assert from "node:assert/strict";
import { ADMIN_MODULES, buildAdminNavigation } from "../src/admin/navigation.js";

test("only registered modules matching assigned permissions appear", () => {
  const nav = buildAdminNavigation(["admin:ai:manage"]);
  const items = nav.flatMap(group => group.items);
  assert.deepEqual(items.map(item => item.id), ["ai-engine"]);
  assert.equal(items[0].href, "/admin-ai.html");
  assert.deepEqual(items[0].requiredCapabilities, ["admin:ai:manage"]);
});

test("legacy or unregistered module permissions fail closed", () => {
  assert.deepEqual(
    buildAdminNavigation(["admin:reports:read", "admin:legacy:manage"]),
    []
  );
});

test("no permissions produces no privileged navigation", () => {
  assert.deepEqual(buildAdminNavigation([]), []);
});

test("a super-admin view is driven by explicit granted rights, not a magic browser role", () => {
  const rights = ADMIN_MODULES.map(module => module.permission);
  const nav = buildAdminNavigation(rights, ADMIN_MODULES, { includeControlCentre: true });
  assert.equal(nav.flatMap(group => group.items).length, ADMIN_MODULES.length);
});

test("Control Centre overview is excluded unless trusted caller explicitly enables it", () => {
  const nav = buildAdminNavigation(ADMIN_MODULES.map(module => module.permission));
  assert.equal(nav.flatMap(group => group.items).some(item => item.id === "overview"), false);
});

test("malformed permission input fails closed", () => {
  assert.deepEqual(buildAdminNavigation(null), []);
});

test("Connect workspace is visible only with its dedicated central capability", () => {
  const nav = buildAdminNavigation(["connect:workspace:read"]);
  const item = nav.flatMap(group => group.items).find(entry => entry.id === "connect-workspace");
  assert.ok(item);
  assert.equal(item.href, "https://barkalmo-connect.onrender.com/superadmin/control-center");
  assert.ok(item.requiredCapabilities.includes("connect:authorities:manage"));
});
