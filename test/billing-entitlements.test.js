import test from "node:test";
import assert from "node:assert/strict";
import { evaluateEntitlement, summarizeEntitlements } from "../src/billing/entitlements.js";

const plan = {
  id: "sample",
  products: {
    builder: { features: ["site.publish", "domain.subdomain"], quotas: { "site.publish": 3, "domain.subdomain": 1 } },
    studio: { features: ["cv.export"], quotas: { "cv.export": null } }
  }
};

test("allows a feature within its configured quota", () => {
  assert.deepEqual(evaluateEntitlement({
    plan, productId: "builder", feature: "site.publish",
    usage: { builder: { "site.publish": 1 } }, requestedUnits: 2
  }), { allowed: true, reason: "WITHIN_QUOTA", limit: 3, used: 1, remaining: 2 });
});
test("denies a feature not included in the plan", () => {
  assert.equal(evaluateEntitlement({ plan, productId: "builder", feature: "custom.domain.purchase" }).reason, "FEATURE_NOT_INCLUDED");
});
test("denies usage beyond the remaining quota", () => {
  const result = evaluateEntitlement({ plan, productId: "builder", feature: "site.publish", usage: { builder: { "site.publish": 3 } } });
  assert.equal(result.allowed, false);
  assert.equal(result.reason, "QUOTA_EXCEEDED");
});
test("supports explicitly unlimited quotas", () => {
  const result = evaluateEntitlement({ plan, productId: "studio", feature: "cv.export", requestedUnits: 500 });
  assert.equal(result.allowed, true);
  assert.equal(result.remaining, null);
});
test("rejects invalid requested units and untrusted usage shapes", () => {
  assert.throws(() => evaluateEntitlement({ plan, productId: "builder", feature: "site.publish", requestedUnits: 0 }), TypeError);
  assert.throws(() => evaluateEntitlement({ plan, productId: "builder", feature: "site.publish", usage: { builder: { "site.publish": -1 } } }), TypeError);
});
test("summarizes enabled plan features without inventing commercial prices", () => {
  const result = summarizeEntitlements({ plan, usage: { builder: { "site.publish": 2 } } });
  assert.equal(result.find(x => x.feature === "site.publish").remaining, 1);
  assert.equal(result.find(x => x.feature === "cv.export").remaining, null);
});
