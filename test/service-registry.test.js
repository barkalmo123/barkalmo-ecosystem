import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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

test("accepts native platform services", () => {
  const nativeRegistry = {
    schemaVersion: "1.0.0",
    services: [{ id: "main-platform", name: "Barkalmo Platform", status: "available", integrationMode: "native" }]
  };
  assert.deepEqual(validateRegistry(nativeRegistry), []);
  assert.deepEqual(getVisibleServices(nativeRegistry).map(service => service.id), ["main-platform"]);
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

test("completed cyber, website and commerce modules are enabled while future creative tools remain opt-in", async () => {
  const { DEFAULT_FLAGS } = await import("../src/config/feature-flags.js");
  assert.equal(DEFAULT_FLAGS.SERVICE_HYBRID_CYBER, true);
  assert.equal(DEFAULT_FLAGS.SERVICE_ACADEMY, true);
  assert.equal(DEFAULT_FLAGS.SERVICE_WEBSITE_BUILDER, true);
  assert.equal(DEFAULT_FLAGS.SERVICE_ECOMMERCE_BUILDER, true);
  assert.equal(DEFAULT_FLAGS.SERVICE_BUSINESS_ESHOPS, true);
  assert.equal(DEFAULT_FLAGS.SERVICE_MERCHANT_PORTAL, true);
  assert.equal(DEFAULT_FLAGS.SERVICE_CREATIVE_STUDIO, false);
});

test("ecosystem registry covers the main platform and every declared product area", async () => {
  const catalogue = JSON.parse(await readFile(new URL("../config/services.example.json", import.meta.url), "utf8"));
  const ids = new Set(catalogue.services.map(service => service.id));
  for (const id of [
    "main-platform", "hybrid-cyber", "academy", "lms-school", "code-studio",
    "barkalmo-ai", "community-hub", "building-with-barkalmo",
    "barkalmo-creative-studio", "careers", "ordering", "investor-platform",
    "cybersecurity", "data-analytics"
  ]) assert.ok(ids.has(id), `Missing service catalogue entry: ${id}`);
  const main = catalogue.services.find(service => service.id === "main-platform");
  assert.equal(main.publicUrl, "https://barkalmo.co.ke/");
  assert.equal(main.status, "available");
  assert.deepEqual(validateRegistry(catalogue), [], "the production homepage registry must validate before render");
});
