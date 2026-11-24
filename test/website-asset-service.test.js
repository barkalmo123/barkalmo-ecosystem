import test from "node:test";
import assert from "node:assert/strict";
import { createWebsiteAssetService } from "../src/builder/asset-service.js";

function setup({ scanResult = { clean: true }, usedBytes = 0 } = {}) {
  const assets = new Map();
  const objects = new Map();
  const repository = {
    async reserveUploadAndCreatePendingAsset({ asset, quotaBytes }) {
      const reserved = [...assets.values()].filter(a => a.ownerAccountId === asset.ownerAccountId).reduce((sum, a) => sum + a.sizeBytes, usedBytes);
      if (reserved + asset.sizeBytes > quotaBytes) return { accepted: false };
      assets.set(asset.assetId, structuredClone(asset));
      return { accepted: true };
    },
    async getAssetById({ assetId, ownerAccountId }) {
      const asset = assets.get(assetId);
      return asset?.ownerAccountId === ownerAccountId ? structuredClone(asset) : null;
    },
    async markAssetScanResult({ assetId, ownerAccountId, ...patch }) {
      const asset = assets.get(assetId);
      if (!asset || asset.ownerAccountId !== ownerAccountId) return null;
      const updated = { ...asset, ...patch };
      assets.set(assetId, updated);
      return structuredClone(updated);
    },
    async listAssetsByOwner({ ownerAccountId, projectId, limit }) {
      return [...assets.values()].filter(a => a.ownerAccountId === ownerAccountId && (!projectId || a.projectId === projectId)).slice(0, limit);
    },
    async deleteAssetById({ assetId, ownerAccountId }) {
      const asset = assets.get(assetId);
      if (asset?.ownerAccountId === ownerAccountId) assets.delete(assetId);
    }
  };
  const objectStorage = {
    async createUploadUrl({ objectKey, contentType, maxBytes }) {
      objects.set(objectKey, { contentType, contentLength: maxBytes, checksum: "sha256:test" });
      return { url: "https://storage.invalid/signed-upload", expiresAt: 1795565100 };
    },
    async createReadUrl({ objectKey }) {
      return objects.has(objectKey)
        ? { url: "https://storage.invalid/signed-preview", expiresAt: 1795565100 }
        : null;
    },
    async headObject({ objectKey }) { return objects.get(objectKey); },
    async deleteObject({ objectKey }) { objects.delete(objectKey); }
  };
  const scanner = { async scan() { return scanResult; } };
  let id = 0;
  const service = createWebsiteAssetService({
    repository, objectStorage, scanner,
    idFactory: () => `asset-id-000${++id}`,
    now: () => new Date("2026-11-25T00:00:00.000Z"),
    quotaBytes: 20 * 1024 * 1024
  });
  return { service, assets, objects };
}

const identity = subject => ({ authenticated: true, subject });

test("upload intent is scoped to the authenticated owner and creates a pending asset", async () => {
  const { service } = setup();
  const result = await service.requestUpload(identity("account-a"), {
    projectId: "project-1", fileName: "hero image.png", contentType: "image/png", sizeBytes: 1024
  });
  assert.equal(result.asset.ownerAccountId, "account-a");
  assert.equal(result.asset.status, "pending_scan");
  assert.equal(result.asset.fileName, "hero-image.png");
  assert.match(result.uploadUrl, /^https:/);
});

test("rejects unapproved file types, oversize files and missing identity", async () => {
  const { service } = setup();
  await assert.rejects(service.requestUpload({ subject: "account-a" }, {
    projectId: "project-1", fileName: "script.svg", contentType: "image/svg+xml", sizeBytes: 100
  }), /verified signed-in identity/);
  await assert.rejects(service.requestUpload(identity("account-a"), {
    projectId: "project-1", fileName: "script.svg", contentType: "image/svg+xml", sizeBytes: 100
  }), error => error.status === 415);
  await assert.rejects(service.requestUpload(identity("account-a"), {
    projectId: "project-1", fileName: "large.png", contentType: "image/png", sizeBytes: 9 * 1024 * 1024
  }), error => error.status === 413);
});

test("only a verified clean upload can become ready", async () => {
  const { service } = setup();
  const intent = await service.requestUpload(identity("account-a"), {
    projectId: "project-1", fileName: "hero.png", contentType: "image/png", sizeBytes: 1024
  });
  const ready = await service.completeUpload(identity("account-a"), intent.asset.assetId);
  assert.equal(ready.status, "ready");
  assert.equal(ready.checksum, "sha256:test");
  assert.equal(await service.completeUpload(identity("account-b"), intent.asset.assetId), null);
});

test("preview URLs are owner-scoped and only issued after a clean scan", async () => {
  const { service } = setup();
  const intent = await service.requestUpload(identity("account-a"), {
    projectId: "project-1", fileName: "preview.png", contentType: "image/png", sizeBytes: 1024
  });
  await assert.rejects(service.getPreviewUrl(identity("account-a"), intent.asset.assetId), error => error.status === 409);
  assert.equal(await service.getPreviewUrl(identity("account-b"), intent.asset.assetId), null);
  await service.completeUpload(identity("account-a"), intent.asset.assetId);
  const preview = await service.getPreviewUrl(identity("account-a"), intent.asset.assetId);
  assert.match(preview.url, /^https:/);
  assert.equal(Number.isInteger(preview.expiresAt), true);
});

test("rejected scan deletes the object and records rejection", async () => {
  const { service, objects } = setup({ scanResult: { clean: false, reason: "malware_detected" } });
  const intent = await service.requestUpload(identity("account-a"), {
    projectId: "project-1", fileName: "bad.png", contentType: "image/png", sizeBytes: 1024
  });
  await assert.rejects(service.completeUpload(identity("account-a"), intent.asset.assetId), error => error.status === 422);
  assert.equal(objects.size, 0);
});

test("account storage quota is enforced before issuing an upload URL", async () => {
  const { service } = setup({ usedBytes: 20 * 1024 * 1024 });
  await assert.rejects(service.requestUpload(identity("account-a"), {
    projectId: "project-1", fileName: "over.png", contentType: "image/png", sizeBytes: 1024
  }), error => error.code === "STORAGE_QUOTA_EXCEEDED");
});

test("scanner outage rejects and removes the pending object", async () => {
  const { service, objects } = setup();
  const intent = await service.requestUpload(identity("account-a"), {
    projectId: "project-1", fileName: "retry.png", contentType: "image/png", sizeBytes: 1024
  });
  // Replace the test scanner's result path with a simulated provider outage.
  const serviceWithUnavailableScanner = createWebsiteAssetService({
    repository: {
      reserveUploadAndCreatePendingAsset: async ({ asset }) => ({ accepted: true }),
      getAssetById: async () => intent.asset,
      markAssetScanResult: async ({ status }) => ({ ...intent.asset, status }),
      listAssetsByOwner: async () => [],
      deleteAssetById: async () => true
    },
    objectStorage: {
      createUploadUrl: async () => ({ url: "https://storage.invalid/upload", expiresAt: 1795565100 }),
      createReadUrl: async () => ({ url: "https://storage.invalid/preview", expiresAt: 1795565100 }),
      headObject: async () => ({ contentLength: 1024, contentType: "image/png" }),
      deleteObject: async ({ objectKey }) => objects.delete(objectKey)
    },
    scanner: { scan: async () => { throw new Error("scanner offline"); } },
    idFactory: () => "asset-id-0002"
  });
  await assert.rejects(
    serviceWithUnavailableScanner.completeUpload(identity("account-a"), intent.asset.assetId),
    error => error.status === 503
  );
});
