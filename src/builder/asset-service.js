const MIME_LIMITS = Object.freeze({
  "image/jpeg": 8 * 1024 * 1024,
  "image/png": 8 * 1024 * 1024,
  "image/webp": 8 * 1024 * 1024,
  "image/gif": 8 * 1024 * 1024,
  "image/avif": 8 * 1024 * 1024,
  "font/woff": 2 * 1024 * 1024,
  "font/woff2": 2 * 1024 * 1024,
  "application/pdf": 10 * 1024 * 1024
});
const DEFAULT_QUOTA_BYTES = 100 * 1024 * 1024;
const MAX_FILENAME_LENGTH = 160;

function identityOwner(identity) {
  if (!identity || identity.authenticated !== true ||
      typeof identity.subject !== "string" || !identity.subject.trim()) {
    const error = new Error("A verified signed-in identity is required.");
    error.status = 401;
    throw error;
  }
  return identity.subject.trim();
}

function cleanFilename(value) {
  if (typeof value !== "string" || !value.trim() || value.length > MAX_FILENAME_LENGTH) {
    throw new TypeError("File name must contain 1 to 160 characters.");
  }
  const cleaned = value.normalize("NFKC").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!cleaned || cleaned === "." || cleaned === "..") throw new TypeError("File name is invalid.");
  return cleaned;
}

function requireDependencies({ repository, objectStorage, scanner }) {
  const repositoryMethods = ["reserveUploadAndCreatePendingAsset", "getAssetById", "markAssetScanResult", "listAssetsByOwner", "deleteAssetById"];
  if (!repository || repositoryMethods.some(name => typeof repository[name] !== "function")) {
    throw new TypeError("Asset repository is incomplete.");
  }
  if (!objectStorage || !["createUploadUrl", "createReadUrl", "headObject", "deleteObject"].every(name => typeof objectStorage[name] === "function")) {
    throw new TypeError("Private object storage adapter is incomplete.");
  }
  if (!scanner || typeof scanner.scan !== "function") throw new TypeError("An asset malware/content scanner is required.");
}

export function createWebsiteAssetService({
  repository,
  objectStorage,
  scanner,
  idFactory,
  now = () => new Date(),
  quotaBytes = DEFAULT_QUOTA_BYTES,
  mimeLimits = MIME_LIMITS
} = {}) {
  requireDependencies({ repository, objectStorage, scanner });
  if (typeof idFactory !== "function") throw new TypeError("A secure idFactory is required.");
  if (!Number.isSafeInteger(quotaBytes) || quotaBytes < 1) throw new TypeError("quotaBytes must be a positive safe integer.");

  async function requestUpload(identity, { projectId, fileName, contentType, sizeBytes }) {
    const ownerAccountId = identityOwner(identity);
    if (typeof projectId !== "string" || !/^[A-Za-z0-9_-]{1,160}$/.test(projectId)) throw new TypeError("projectId must be a safe project identifier.");
    const safeName = cleanFilename(fileName);
    const maxBytes = mimeLimits[contentType];
    if (!maxBytes) {
      const error = new Error("This file type is not allowed.");
      error.status = 415;
      throw error;
    }
    if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > maxBytes) {
      const error = new Error("File size is invalid or exceeds the limit for this file type.");
      error.status = 413;
      throw error;
    }
    const assetId = idFactory();
    if (typeof assetId !== "string" || !/^[A-Za-z0-9_-]{12,160}$/.test(assetId)) {
      throw new TypeError("idFactory must return a safe asset identifier.");
    }
    const objectKey = `website-assets/${encodeURIComponent(ownerAccountId)}/${projectId}/${assetId}`;
    const asset = {
      assetId,
      projectId,
      ownerAccountId,
      objectKey,
      fileName: safeName,
      contentType,
      sizeBytes,
      status: "pending_scan",
      createdAt: now().toISOString()
    };
    const reservation = await repository.reserveUploadAndCreatePendingAsset({ asset, quotaBytes });
    if (!reservation || reservation.accepted !== true) {
      const error = new Error("Storage quota reached. Upgrade your plan or remove unused assets.");
      error.status = 413;
      error.code = "STORAGE_QUOTA_EXCEEDED";
      throw error;
    }

    let upload;
    let uploadUrl;
    try {
      upload = await objectStorage.createUploadUrl({
        objectKey,
        contentType,
        maxBytes: sizeBytes,
        expiresInSeconds: 300
      });
      uploadUrl = new URL(upload?.url);
      if (uploadUrl.protocol !== "https:" || !Number.isInteger(upload.expiresAt)) {
        throw new Error("Storage provider returned an invalid upload URL.");
      }
    } catch (error) {
      await objectStorage.deleteObject({ objectKey }).catch(() => {});
      await repository.deleteAssetById({ assetId, ownerAccountId });
      throw error;
    }
    return { asset, uploadUrl: upload.url, expiresAt: upload.expiresAt };
  }

  async function completeUpload(identity, assetId) {
    const ownerAccountId = identityOwner(identity);
    const asset = await repository.getAssetById({ assetId, ownerAccountId });
    if (!asset || asset.ownerAccountId !== ownerAccountId) return null;
    if (asset.status !== "pending_scan") {
      const error = new Error("Asset is not awaiting upload verification.");
      error.status = 409;
      throw error;
    }
    const metadata = await objectStorage.headObject({ objectKey: asset.objectKey });
    if (!metadata || metadata.contentLength !== asset.sizeBytes || metadata.contentType !== asset.contentType) {
      await repository.markAssetScanResult({ assetId, ownerAccountId, status: "rejected", reason: "metadata_mismatch" });
      await objectStorage.deleteObject({ objectKey: asset.objectKey });
      const error = new Error("Uploaded file metadata does not match the approved upload.");
      error.status = 422;
      throw error;
    }
    let scan;
    try {
      scan = await scanner.scan({ objectKey: asset.objectKey, contentType: asset.contentType, sizeBytes: asset.sizeBytes });
    } catch (scanError) {
      await repository.markAssetScanResult({ assetId, ownerAccountId, status: "rejected", reason: "scanner_unavailable" });
      await objectStorage.deleteObject({ objectKey: asset.objectKey });
      const error = new Error("The uploaded file could not be security-scanned.");
      error.status = 503;
      error.cause = scanError;
      throw error;
    }
    if (!scan || scan.clean !== true) {
      await repository.markAssetScanResult({ assetId, ownerAccountId, status: "rejected", reason: scan?.reason ?? "scan_failed" });
      await objectStorage.deleteObject({ objectKey: asset.objectKey });
      const error = new Error("The uploaded file did not pass security scanning.");
      error.status = 422;
      throw error;
    }
    return repository.markAssetScanResult({
      assetId,
      ownerAccountId,
      status: "ready",
      checksum: typeof metadata.checksum === "string" ? metadata.checksum : null,
      scannedAt: now().toISOString()
    });
  }

  async function getPreviewUrl(identity, assetId) {
    const ownerAccountId = identityOwner(identity);
    const asset = await repository.getAssetById({ assetId, ownerAccountId });
    if (!asset || asset.ownerAccountId !== ownerAccountId) return null;
    if (asset.status !== "ready") {
      const error = new Error("Only security-approved assets can be previewed.");
      error.status = 409;
      throw error;
    }
    const preview = await objectStorage.createReadUrl({
      objectKey: asset.objectKey,
      fileName: asset.fileName,
      contentType: asset.contentType,
      expiresInSeconds: 120
    });
    const parsed = new URL(preview?.url);
    if (parsed.protocol !== "https:" || !Number.isInteger(preview.expiresAt)) {
      throw new Error("Storage provider returned an invalid preview URL.");
    }
    return { url: preview.url, expiresAt: preview.expiresAt };
  }

  async function list(identity, { projectId, limit = 50 } = {}) {
    const ownerAccountId = identityOwner(identity);
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new TypeError("limit must be between 1 and 100.");
    return repository.listAssetsByOwner({ ownerAccountId, projectId, limit });
  }

  async function remove(identity, assetId) {
    const ownerAccountId = identityOwner(identity);
    const asset = await repository.getAssetById({ assetId, ownerAccountId });
    if (!asset || asset.ownerAccountId !== ownerAccountId) return false;
    await objectStorage.deleteObject({ objectKey: asset.objectKey });
    await repository.deleteAssetById({ assetId, ownerAccountId });
    return true;
  }

  return Object.freeze({ requestUpload, completeUpload, getPreviewUrl, list, remove });
}

export const WEBSITE_ASSET_MIME_LIMITS = MIME_LIMITS;
