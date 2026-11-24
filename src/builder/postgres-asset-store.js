function toIso(value) {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value) return new Date(value).toISOString();
  throw new TypeError("Database timestamp is invalid.");
}
function mapAsset(row) {
  if (!row) return null;
  return { assetId: row.asset_id, projectId: row.project_id, ownerAccountId: row.owner_account_id, objectKey: row.object_key, fileName: row.file_name, contentType: row.content_type, sizeBytes: Number(row.size_bytes), status: row.status, checksum: row.checksum ?? null, rejectionReason: row.rejection_reason ?? null, createdAt: toIso(row.created_at), scannedAt: row.scanned_at ? toIso(row.scanned_at) : null };
}
function requireText(value, name) {
  if (typeof value !== "string" || !value.trim()) throw new TypeError(name + " is required.");
}
export function createPostgresWebsiteAssetStore({ pool } = {}) {
  if (!pool || typeof pool.query !== "function" || typeof pool.connect !== "function") throw new TypeError("A PostgreSQL pool with query() and connect() is required.");
  async function transaction(operation) {
    const client = await pool.connect();
    try { await client.query("BEGIN"); const result = await operation(client); await client.query("COMMIT"); return result; }
    catch (error) { try { await client.query("ROLLBACK"); } catch {} throw error; }
    finally { client.release(); }
  }
  async function reserveUploadAndCreatePendingAsset({ asset, quotaBytes }) {
    if (!asset || typeof asset !== "object") throw new TypeError("asset is required.");
    for (const key of ["assetId", "projectId", "ownerAccountId", "objectKey"]) requireText(asset[key], key);
    if (!Number.isSafeInteger(asset.sizeBytes) || asset.sizeBytes < 1) throw new TypeError("sizeBytes must be a positive safe integer.");
    if (!Number.isSafeInteger(quotaBytes) || quotaBytes < 1) throw new TypeError("quotaBytes must be a positive safe integer.");
    return transaction(async client => {
      await client.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [asset.ownerAccountId]);
      const project = await client.query("select 1 from builder.website_projects where project_id = $1 and owner_account_id = $2 limit 1", [asset.projectId, asset.ownerAccountId]);
      if (!project.rows[0]) { const error = new Error("Website project was not found for this account."); error.status = 404; throw error; }
      const usage = await client.query("select coalesce(sum(size_bytes), 0)::bigint as used_bytes from builder.website_assets where owner_account_id = $1 and status in ('pending_scan', 'ready')", [asset.ownerAccountId]);
      const usedBytes = Number(usage.rows[0].used_bytes);
      if (!Number.isSafeInteger(usedBytes) || usedBytes + asset.sizeBytes > quotaBytes) return { accepted: false, usedBytes };
      await client.query("insert into builder.website_assets (asset_id, project_id, owner_account_id, object_key, file_name, content_type, size_bytes, status, created_at) values ($1,$2,$3,$4,$5,$6,$7,'pending_scan',$8)", [asset.assetId, asset.projectId, asset.ownerAccountId, asset.objectKey, asset.fileName, asset.contentType, asset.sizeBytes, asset.createdAt]);
      return { accepted: true, usedBytes: usedBytes + asset.sizeBytes };
    });
  }
  async function getAssetById({ assetId, ownerAccountId }) {
    requireText(assetId, "assetId"); requireText(ownerAccountId, "ownerAccountId");
    const result = await pool.query("select * from builder.website_assets where asset_id = $1 and owner_account_id = $2 limit 1", [assetId, ownerAccountId]);
    return mapAsset(result.rows[0]);
  }
  async function markAssetScanResult({ assetId, ownerAccountId, status, reason = null, checksum = null, scannedAt = null }) {
    requireText(assetId, "assetId"); requireText(ownerAccountId, "ownerAccountId");
    if (!["ready", "rejected"].includes(status)) throw new TypeError("Invalid asset scan status.");
    const result = await pool.query("update builder.website_assets set status = $3, rejection_reason = $4, checksum = $5, scanned_at = $6 where asset_id = $1 and owner_account_id = $2 and status = 'pending_scan' returning *", [assetId, ownerAccountId, status, reason, checksum, scannedAt]);
    return mapAsset(result.rows[0]);
  }
  async function listAssetsByOwner({ ownerAccountId, projectId, limit = 50 }) {
    requireText(ownerAccountId, "ownerAccountId");
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new TypeError("limit must be between 1 and 100.");
    const result = await pool.query("select * from builder.website_assets where owner_account_id = $1 and ($2::text is null or project_id = $2) order by created_at desc, asset_id desc limit $3", [ownerAccountId, projectId ?? null, limit]);
    return result.rows.map(mapAsset);
  }
  async function deleteAssetById({ assetId, ownerAccountId }) {
    requireText(assetId, "assetId"); requireText(ownerAccountId, "ownerAccountId");
    const result = await pool.query("delete from builder.website_assets where asset_id = $1 and owner_account_id = $2 returning asset_id", [assetId, ownerAccountId]);
    return result.rowCount === 1;
  }
  return Object.freeze({ reserveUploadAndCreatePendingAsset, getAssetById, markAssetScanResult, listAssetsByOwner, deleteAssetById });
}
