import test from "node:test";
import assert from "node:assert/strict";
import { createPostgresWebsiteAssetStore } from "../src/builder/postgres-asset-store.js";

function fakePool({ usedBytes = "0", hasProject = true } = {}) {
  const calls = [];
  const client = {
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("select 1 from builder.website_projects")) return { rows: hasProject ? [{ "?column?": 1 }] : [] };
      if (sql.includes("select coalesce(sum(size_bytes)")) return { rows: [{ used_bytes: usedBytes }] };
      return { rows: [], rowCount: 1 };
    },
    release() { calls.push({ sql: "RELEASE" }); }
  };
  return {
    calls,
    async query(sql, params = []) {
      calls.push({ sql, params });
      if (sql.includes("select * from builder.website_assets")) return { rows: [] };
      return { rows: [], rowCount: 1 };
    },
    async connect() { return client; }
  };
}

const asset = {
  assetId: "asset-id-0001",
  projectId: "project-1",
  ownerAccountId: "account-1",
  objectKey: "website-assets/account-1/project-1/asset-id-0001",
  fileName: "hero.png",
  contentType: "image/png",
  sizeBytes: 1024,
  createdAt: "2026-11-25T00:00:00.000Z"
};

test("quota reservation locks account, verifies project ownership and inserts pending asset", async () => {
  const pool = fakePool();
  const store = createPostgresWebsiteAssetStore({ pool });
  const result = await store.reserveUploadAndCreatePendingAsset({ asset, quotaBytes: 10_000 });
  assert.equal(result.accepted, true);
  assert.ok(pool.calls.some(call => call.sql.includes("pg_advisory_xact_lock")));
  assert.ok(pool.calls.some(call => call.sql.includes("insert into builder.website_assets")));
  assert.ok(pool.calls.some(call => call.sql === "COMMIT"));
});

test("quota reservation rejects an upload that would exceed the allowance", async () => {
  const pool = fakePool({ usedBytes: "9500" });
  const store = createPostgresWebsiteAssetStore({ pool });
  const result = await store.reserveUploadAndCreatePendingAsset({ asset, quotaBytes: 10_000 });
  assert.equal(result.accepted, false);
  assert.ok(!pool.calls.some(call => call.sql.includes("insert into builder.website_assets")));
});

test("quota reservation refuses a project owned by another account", async () => {
  const pool = fakePool({ hasProject: false });
  const store = createPostgresWebsiteAssetStore({ pool });
  await assert.rejects(store.reserveUploadAndCreatePendingAsset({ asset, quotaBytes: 10_000 }), error => error.status === 404);
  assert.ok(pool.calls.some(call => call.sql === "ROLLBACK"));
});

test("asset lookups and deletes always include the owner account", async () => {
  const pool = fakePool();
  const store = createPostgresWebsiteAssetStore({ pool });
  await store.getAssetById({ assetId: asset.assetId, ownerAccountId: asset.ownerAccountId });
  await store.deleteAssetById({ assetId: asset.assetId, ownerAccountId: asset.ownerAccountId });
  const scoped = pool.calls.filter(call => call.sql.includes("where asset_id = $1 and owner_account_id = $2"));
  assert.equal(scoped.length, 2);
});
