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
    buildAdminNavigation(["admin:academy:courses:manage", "admin:reports:read"]),
    []
  );
});

test("no permissions produces no privileged navigation", () => {
  assert.deepEqual(buildAdminNavigation([]), []);
});

test("a super-admin view is driven by explicit granted rights, not a magic browser role", () => {
  const rights = ADMIN_MODULES.map(module => module.permission);
  const nav = buildAdminNavigation(rights);
  assert.equal(nav.flatMap(group => group.items).length, ADMIN_MODULES.length);
});

test("malformed permission input fails closed", () => {
  assert.deepEqual(buildAdminNavigation(null), []);
});
