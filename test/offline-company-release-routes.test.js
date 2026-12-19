import test from "node:test";
import assert from "node:assert/strict";
import { offlineCompanyDeviceRoutes } from "../src/gateway/offline-company-device-routes.js";
import { createOfflineCompanyDeviceDispatch } from "../src/offline-company/device-registry-http.js";

const releaseRoutes = offlineCompanyDeviceRoutes.filter(route => route.id.startsWith("offline-company-release-"));

test("installer release management routes are Superadmin-only and use the existing device-management capability", () => {
  assert.deepEqual(
    releaseRoutes.filter(route => route.id !== "offline-company-release-keys").map(route => route.requiredCapabilities),
    Array.from({ length: 6 }, () => ["offline-company:devices:manage"])
  );
  assert.ok(releaseRoutes.filter(route => route.id !== "offline-company-release-keys").every(route => route.authenticationRequired === true));
  const publicKeys = releaseRoutes.find(route => route.id === "offline-company-release-keys");
  assert.equal(publicKeys.authenticationRequired, false);
  assert.deepEqual(publicKeys.requiredCapabilities, []);
  assert.equal(releaseRoutes.find(route => route.id === "offline-company-release-upload").methods.includes("POST"), true);
  assert.equal(releaseRoutes.find(route => route.id === "offline-company-release-list").methods.includes("GET"), true);
});

test("installer release dispatcher fails closed when private storage or signing is not configured", async () => {
  const dispatch = createOfflineCompanyDeviceDispatch({
    service: {},
    policyService: {},
    releaseService: null
  });
  for (const id of [
    "offline-company-release-upload",
    "offline-company-release-finalize",
    "offline-company-release-publish",
    "offline-company-release-list",
    "offline-company-release-withdraw",
    "offline-company-release-download"
  ]) {
    const response = await dispatch({ id }, { identity: { subject: "admin-account" }, requestId: "test" });
    assert.equal(response.status, 503, id);
    const body = await response.json();
    assert.equal(body.error.code, "RELEASE_SERVICE_UNAVAILABLE", id);
  }
});

test("installer release endpoints pass the authenticated central account as the actor", async () => {
  const calls = [];
  const releaseService = {
    async list(input) { calls.push(["list", input]); return []; },
    async publish(input) { calls.push(["publish", input]); return { state: "published" }; }
  };
  const dispatch = createOfflineCompanyDeviceDispatch({
    service: {},
    policyService: {},
    releaseService
  });
  const identity = { subject: "central-account-123" };
  const listResponse = await dispatch({ id: "offline-company-release-list" }, { identity, requestId: "list" });
  assert.equal(listResponse.status, 200);
  const publishResponse = await dispatch(
    { id: "offline-company-release-publish" },
    { identity, body: new TextEncoder().encode(JSON.stringify({ releaseId: "release-123" })), requestId: "publish" }
  );
  assert.equal(publishResponse.status, 200);
  assert.deepEqual(calls, [
    ["list", { actor: { accountId: "central-account-123" } }],
    ["publish", { actor: { accountId: "central-account-123" }, releaseId: "release-123" }]
  ]);
});
