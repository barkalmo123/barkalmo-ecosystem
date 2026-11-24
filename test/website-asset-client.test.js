import test from "node:test";
import assert from "node:assert/strict";
import { createWebsiteAssetClient } from "../src/builder/asset-client.js";

function setup({ uploadStatus = 200, previewUrl = "https://storage.example.test/preview" } = {}) {
  const calls = [];
  const api = {
    async request(path, options = {}) {
      calls.push({ path, options });
      if (path.endsWith("/assets") && options.method === "POST") {
        return { data: { asset: { assetId: "asset-123" }, uploadUrl: "https://storage.example.test/upload" } };
      }
      if (path.endsWith("/complete")) return { data: { assetId: "asset-123", status: "ready" } };
      if (path.endsWith("/preview")) return { data: { url: previewUrl, expiresAt: 1795565100 } };
      if (options.method === "DELETE") return { data: { deleted: true } };
      return { data: [{ assetId: "asset-123" }] };
    }
  };
  const uploads = [];
  const uploadImpl = async (url, file, onProgress) => {
    uploads.push({ url, file });
    onProgress?.({ loaded: file.size / 2, total: file.size, percent: 50 });
    onProgress?.({ loaded: file.size, total: file.size, percent: 100 });
    if (uploadStatus < 200 || uploadStatus >= 300) {
      const error = new Error(`File upload failed with status ${uploadStatus}.`);
      error.status = uploadStatus;
      throw error;
    }
    return { ok: true, status: uploadStatus };
  };
  return { client: createWebsiteAssetClient({ api, uploadImpl }), calls, uploads };
}

test("cloud asset client requests intent, uploads privately and completes scan workflow", async () => {
  const { client, calls, uploads } = setup();
  const progress = [];
  const file = { name: "hero.png", type: "image/png", size: 2048 };
  const result = await client.upload("project-1", file, { onProgress: value => progress.push(value) });
  assert.equal(result.status, "ready");
  assert.equal(calls.length, 2);
  assert.equal(uploads[0].file.type, "image/png");
  assert.deepEqual(progress.map(item => item.percent), [50, 100]);
});

test("cloud asset client lists, previews and deletes assets", async () => {
  const { client } = setup();
  assert.equal((await client.list("project-1")).length, 1);
  assert.match((await client.preview("asset-123")).url, /^https:/);
  assert.equal(await client.remove("asset-123"), true);
});

test("cloud asset client rejects failed upload and unsafe preview URLs", async () => {
  const failed = setup({ uploadStatus: 403 });
  await assert.rejects(failed.client.upload("project-1", {
    name: "hero.png", type: "image/png", size: 20
  }), error => error.status === 403);
  const unsafe = setup({ previewUrl: "javascript:alert(1)" });
  await assert.rejects(unsafe.client.preview("asset-123"), /HTTPS/);
});

test("cloud asset client requires an authenticated API adapter", () => {
  assert.throws(() => createWebsiteAssetClient({}), /API client/);
});
