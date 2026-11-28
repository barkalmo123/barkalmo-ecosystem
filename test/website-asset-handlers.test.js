import test from "node:test";
import assert from "node:assert/strict";
import { createWebsiteAssetHandlers } from "../src/builder/asset-handlers.js";

function setup() {
  const calls = [];
  const asset = {
    assetId: "asset-identifier-0001",
    projectId: "project-1",
    ownerAccountId: "account-A",
    objectKey: "website-assets/private/key",
    fileName: "logo.png",
    contentType: "image/png",
    sizeBytes: 1024,
    status: "pending_scan",
    createdAt: "2026-11-25T00:00:00.000Z"
  };
  const service = {
    async requestUpload(identity, input) {
      calls.push(["requestUpload", identity.subject, input]);
      return { asset, uploadUrl: "https://storage.example.test/signed-put", expiresAt: 1795565100 };
    },
    async getPreviewUrl(identity, assetId) {
      calls.push(["getPreviewUrl", identity.subject, assetId]);
      return assetId === asset.assetId ? { url: "https://storage.example.test/preview", expiresAt: 1795565100 } : null;
    },
    async completeUpload(identity, assetId) {
      calls.push(["completeUpload", identity.subject, assetId]);
      return assetId === asset.assetId ? { ...asset, status: "ready", checksum: "sha256:abc" } : null;
    },
    async list(identity, input) {
      calls.push(["list", identity.subject, input]);
      return [asset];
    },
    async remove(identity, assetId) {
      calls.push(["remove", identity.subject, assetId]);
      return identity.subject === "account-A" && assetId === asset.assetId;
    }
  };
  const handlers = createWebsiteAssetHandlers({
    service,
    verifyAccessToken: async token => token === "account-a"
      ? { authenticated: true, subject: "account-A" }
      : token === "account-b"
        ? { authenticated: true, subject: "account-B" }
        : null
  });
  return { handlers, calls, asset };
}

function request(path, { method = "GET", token = "account-a", body } = {}) {
  return new Request(`https://api.example.test/api/v1/builder${path}`, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { "content-type": "application/json" } : {})
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
}

test("asset routes require a verified bearer identity", async () => {
  const { handlers } = setup();
  assert.equal((await handlers.handle(request("/projects/project-1/assets", { token: null }))).status, 401);
  assert.equal((await handlers.handle(request("/projects/project-1/assets", { token: "invalid" }))).status, 401);
});

test("upload intent uses route project ID and does not expose storage internals", async () => {
  const { handlers, calls } = setup();
  const response = await handlers.handle(request("/projects/project-1/assets", {
    method: "POST",
    body: { fileName: "logo.png", contentType: "image/png", sizeBytes: 1024, ownerAccountId: "attacker", projectId: "attacker-project" }
  }));
  assert.equal(response.status, 201);
  const payload = await response.json();
  assert.equal(calls[0][1], "account-A");
  assert.equal(calls[0][2].projectId, "project-1");
  assert.equal("objectKey" in payload.data.asset, false);
  assert.equal("ownerAccountId" in payload.data.asset, false);
  assert.match(payload.data.uploadUrl, /^https:/);
});

test("asset list is scoped by verified identity and project route", async () => {
  const { handlers, calls } = setup();
  const response = await handlers.handle(request("/projects/project-1/assets?limit=10"));
  assert.equal(response.status, 200);
  assert.deepEqual(calls[0], ["list", "account-A", { projectId: "project-1", limit: 10 }]);
});

test("preview route delegates to the scan-gated service", async () => {
  const { handlers, calls } = setup();
  const response = await handlers.handle(request("/assets/asset-identifier-0001/preview"));
  assert.equal(response.status, 200);
  assert.match((await response.json()).data.url, /^https:/);
  assert.deepEqual(calls[0], ["getPreviewUrl", "account-A", "asset-identifier-0001"]);
});

test("complete route verifies uploaded asset and returns its scan state", async () => {
  const { handlers } = setup();
  const response = await handlers.handle(request("/assets/asset-identifier-0001/complete", { method: "POST" }));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).data.status, "ready");
});

test("delete is owner-scoped and returns not found for another account's asset", async () => {
  const { handlers, calls } = setup();
  const denied = await handlers.handle(request("/assets/asset-identifier-0001", { method: "DELETE", token: "account-b" }));
  assert.equal(denied.status, 404);
  assert.equal(calls[0][1], "account-B");
  const removed = await handlers.handle(request("/assets/asset-identifier-0001", { method: "DELETE" }));
  assert.equal(removed.status, 200);
  assert.equal((await removed.json()).data.deleted, true);
});

test("asset API rejects malformed bodies, oversized bodies and unknown routes", async () => {
  const { handlers } = setup();
  const malformed = new Request("https://api.example.test/api/v1/builder/projects/project-1/assets", {
    method: "POST",
    headers: { authorization: "Bearer account-a", "content-type": "application/json" },
    body: "{"
  });
  assert.equal((await handlers.handle(malformed)).status, 400);
  const oversized = new Request("https://api.example.test/api/v1/builder/projects/project-1/assets", {
    method: "POST",
    headers: { authorization: "Bearer account-a", "content-length": "40000" },
    body: "{}"
  });
  assert.equal((await handlers.handle(oversized)).status, 413);
  assert.equal((await handlers.handle(request("/unknown"))).status, 405);
});
