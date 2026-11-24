import test from "node:test";
import assert from "node:assert/strict";
import {
  validateGatewayRoutes,
  matchGatewayRoute,
  authorizeGatewayRequest
} from "../src/gateway/route-policy.js";

const routes = [
  {
    id: "academy-api",
    productId: "academy",
    pathPrefix: "/v1/academy",
    methods: ["GET", "POST"],
    authenticationRequired: true,
    requiredCapabilities: ["learning:access"]
  },
  {
    id: "public-careers",
    productId: "careers",
    pathPrefix: "/v1/careers",
    methods: ["GET"],
    authenticationRequired: false,
    requiredCapabilities: []
  }
];

test("valid gateway routes pass policy validation", () => {
  assert.deepEqual(validateGatewayRoutes(routes), []);
});

test("gateway rejects duplicate route ids and unsafe path prefixes", () => {
  assert.ok(validateGatewayRoutes([
    ...routes,
    { ...routes[0], pathPrefix: "//evil.example", id: "academy-copy" }
  ]).some(error => error.includes("pathPrefix")));
  assert.ok(validateGatewayRoutes([routes[0], routes[0]]).some(error => error.includes("duplicated")));
});

test("route matching uses path boundary and allowed method", () => {
  assert.equal(matchGatewayRoute(routes, "/v1/academy/courses", "GET")?.id, "academy-api");
  assert.equal(matchGatewayRoute(routes, "/v1/academy-evil", "GET"), null);
  assert.equal(matchGatewayRoute(routes, "/v1/academy/courses", "TRACE"), null);
  assert.equal(matchGatewayRoute(routes, "//outside.example/path", "GET"), null);
});

test("protected route fails closed without verified identity or capability", () => {
  const route = routes[0];
  assert.equal(authorizeGatewayRequest(route, null).reason, "authentication_required");
  assert.equal(authorizeGatewayRequest(route, { subject: "u" }, () => false).reason, "insufficient_capability");
  assert.equal(authorizeGatewayRequest(route, { subject: "u" }, () => true).allowed, true);
});

test("public route does not require identity", () => {
  assert.deepEqual(authorizeGatewayRequest(routes[1], null), { allowed: true, reason: "allowed" });
});
