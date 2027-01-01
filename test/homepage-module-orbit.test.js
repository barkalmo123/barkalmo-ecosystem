import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const modules = JSON.parse(readFileSync(new URL("../config/ecosystem-modules.json", import.meta.url), "utf8")).modules;
const publicModules = modules.filter(module => !module.private && module.publicPath);
const homepage = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");

test("homepage orbit uses the unified customer-facing commerce module", () => {
  const ids = publicModules.map(module => module.id);
  assert.ok(ids.includes("business-commerce"));
  assert.ok(!ids.includes("ordering"), "legacy Ordering must not appear as a separate orbit card");
  assert.match(homepage, /"ordering":"business-commerce"/);
  assert.match(homepage, /"business-eshops":"business-commerce"/);
  assert.match(homepage, /"merchant-portal":"business-commerce"/);
});

test("orbit directory reports paused Investor Platform and accurate workspace readiness", () => {
  const investor = modules.find(module => module.id === "investor-platform");
  const builder = modules.find(module => module.id === "website-builder");
  const careers = modules.find(module => module.id === "careers");
  assert.equal(investor.status, "maintenance");
  assert.match(investor.description, /paused/i);
  assert.equal(builder.status, "connected");
  assert.equal(careers.status, "connected");
  assert.match(homepage, /data-status="\$\{safe\(m\.status\)\}"/);
});
