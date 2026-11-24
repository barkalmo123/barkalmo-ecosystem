import test from "node:test";
import assert from "node:assert/strict";
import { validateRegistry, getVisibleServices, isServiceEnabled } from "../src/config/service-registry.js";

const registry = {
  schemaVersion: "1.0.0",
  services: [
    { id: "academy", name: "Barkalmo Academy", status: "planned", integrationMode: "link", featureFlag: "SERVICE_ACADEMY" },
    { id: "retired-tool", name: "Retired Tool", status: "retired", integrationMode: "manual" }
  ]
};

test("accepts the supported registry shape", () => {
  assert.deepEqual(validateRegistry(registry), []);
});

test("rejects duplicate IDs and non-HTTPS public URLs", () => {
  const invalid = {
    schemaVersion: "1.0.0",
    services: [
      { id: "academy", name: "Academy", status: "planned", integrationMode: "link", publicUrl: "http://example.com" },
      { id: "academy", name: "Another Academy", status: "planned", integrationMode: "link" }
    ]
  };
  const errors = validateRegistry(invalid);
  assert.ok(errors.some((error) => error.includes("duplicated")));
  assert.ok(errors.some((error) => error.includes("HTTPS")));
});

test("catalogue remains visible while feature activation stays opt-in", () => {
  assert.deepEqual(getVisibleServices(registry).map((service) => service.id), ["academy"]);
  assert.equal(isServiceEnabled(registry.services[0], {}), false);
  assert.equal(isServiceEnabled(registry.services[0], { SERVICE_ACADEMY: true }), true);
});
