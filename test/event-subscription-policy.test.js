import test from "node:test";
import assert from "node:assert/strict";
import { validateSubscriptionRegistry, authorizeEventDelivery } from "../src/events/subscription-policy.js";

const registry = {
  subscriptions: [{
    id: "academy-to-lms",
    consumerService: "lms-school",
    eventTypes: ["academy.enrolment.created"],
    requiredScopes: ["events:academy:enrolments:read"]
  }]
};

test("validates unique event subscription entries", () => {
  assert.equal(validateSubscriptionRegistry(registry).valid, true);
  const invalid = { subscriptions: [...registry.subscriptions, registry.subscriptions[0]] };
  assert.equal(validateSubscriptionRegistry(invalid).valid, false);
});

test("allows only subscribed consumers with required scopes", () => {
  const result = authorizeEventDelivery({
    registry,
    event: { eventType: "academy.enrolment.created" },
    consumerService: "lms-school",
    scopes: ["events:academy:enrolments:read"]
  });
  assert.deepEqual(result, { allowed: true, subscriptionId: "academy-to-lms" });
});

test("denies missing scopes and unsubscribed consumers", () => {
  const base = { registry, event: { eventType: "academy.enrolment.created" } };
  assert.equal(authorizeEventDelivery({ ...base, consumerService: "lms-school" }).reason, "missing_scopes");
  assert.equal(authorizeEventDelivery({ ...base, consumerService: "community-hub", scopes: [] }).reason, "no_subscription");
});

test("fails closed for an invalid registry", () => {
  const result = authorizeEventDelivery({
    registry: { subscriptions: "all" },
    event: { eventType: "academy.enrolment.created" },
    consumerService: "lms-school",
    scopes: ["*"]
  });
  assert.equal(result.allowed, false);
  assert.equal(result.reason, "invalid_registry");
});
