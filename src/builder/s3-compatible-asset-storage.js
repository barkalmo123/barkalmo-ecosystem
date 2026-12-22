function isPrivateObjectKey(value) { return typeof value === "string" && (value.startsWith("community-files/") || value.startsWith("analytics-submissions/")) && !value.includes(".."); }
function isSignedObjectKey(value) { return typeof value === "string" && (value.startsWith("website-assets/") || value.startsWith("analytics-submissions/")) && !value.includes(".."); }

function requireFunction(value, name) {
  if (typeof value !== "function") throw new TypeError(name + " must be a function.");
}

export function createS3CompatibleWebsiteAssetStorage({
  client,
  bucket,
  commands,
  getSignedUrl,
  expiresInSeconds = 300
} = {}) {
  if (!client || typeof client.send !== "function") throw new TypeError("An S3-compatible client with send() is required.");
  if (typeof bucket !== "string" || !bucket.trim()) throw new TypeError("A private bucket name is required.");
  if (!commands || typeof commands !== "object") throw new TypeError("S3 command constructors are required.");
  requireFunction(commands.PutObjectCommand, "PutObjectCommand");
  requireFunction(commands.HeadObjectCommand, "HeadObjectCommand");
  requireFunction(commands.DeleteObjectCommand, "DeleteObjectCommand");
  requireFunction(commands.GetObjectCommand, "GetObjectCommand");
  requireFunction(getSignedUrl, "getSignedUrl");
  if (!Number.isInteger(expiresInSeconds) || expiresInSeconds < 60 || expiresInSeconds > 600) {
    throw new TypeError("Upload URL expiry must be between 60 and 600 seconds.");
  }

  async function createUploadUrl({ objectKey, contentType, maxBytes, expiresInSeconds: requestedExpiry }) {
    if (!isSignedObjectKey(objectKey)) throw new TypeError("A server-generated website or analytics asset key is required.");
    if (typeof contentType !== "string" || !contentType.trim()) throw new TypeError("contentType is required.");
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new TypeError("maxBytes must be a positive safe integer.");
    const expiry = requestedExpiry ?? expiresInSeconds;
    if (!Number.isInteger(expiry) || expiry < 60 || expiry > expiresInSeconds) throw new TypeError("Requested upload URL expiry is outside the configured limit.");
    const command = new commands.PutObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      ContentType: contentType,
      ContentLength: maxBytes,
      Metadata: { "barkalmo-upload-policy": objectKey.startsWith("analytics-submissions/") ? "analytics-submission-v1" : "website-asset-v1" }
    });
    const url = await getSignedUrl(client, command, { expiresIn: expiry });
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") throw new Error("Storage signer must return an HTTPS URL.");
    return { url, expiresAt: Math.floor(Date.now() / 1000) + expiry };
  }

  async function createReadUrl({ objectKey, fileName, contentType, expiresInSeconds: requestedExpiry = 120 }) {
    if (!isSignedObjectKey(objectKey)) throw new TypeError("A server-generated website or analytics asset key is required.");
    if (typeof fileName !== "string" || !/^[A-Za-z0-9._-]{1,160}$/.test(fileName)) throw new TypeError("A safe asset file name is required.");
    if (typeof contentType !== "string" || !contentType.trim()) throw new TypeError("contentType is required.");
    if (!Number.isInteger(requestedExpiry) || requestedExpiry < 30 || requestedExpiry > 300) throw new TypeError("Preview URL expiry must be between 30 and 300 seconds.");
    const command = new commands.GetObjectCommand({
      Bucket: bucket,
      Key: objectKey,
      ResponseContentType: contentType,
      ResponseContentDisposition: `inline; filename="${fileName}"`,
      ResponseCacheControl: "private, no-store"
    });
    const url = await getSignedUrl(client, command, { expiresIn: requestedExpiry });
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") throw new Error("Storage signer must return an HTTPS URL.");
    return { url, expiresAt: Math.floor(Date.now() / 1000) + requestedExpiry };
  }

  async function putPrivateObject({ objectKey, bytes, contentType }) {
    if (!isPrivateObjectKey(objectKey)) throw new TypeError("A server-generated private file key is required.");
    if (!(bytes instanceof Uint8Array) || bytes.byteLength < 1) throw new TypeError("Community file bytes are required.");
    if (typeof contentType !== "string" || !contentType.trim()) throw new TypeError("contentType is required.");
    await client.send(new commands.PutObjectCommand({
      Bucket: bucket, Key: objectKey, Body: bytes, ContentType: contentType,
      ContentLength: bytes.byteLength, Metadata: { "barkalmo-file-policy": objectKey.startsWith("analytics-submissions/") ? "analytics-submission-v1" : "community-private-v1" }
    }));
    return { objectKey, sizeBytes: bytes.byteLength };
  }

  async function createDownloadUrl({ objectKey, fileName, contentType, inline = false, expiresInSeconds: requestedExpiry = 120 }) {
    if (!isPrivateObjectKey(objectKey)) throw new TypeError("A server-generated private file key is required.");
    if (typeof fileName !== "string" || !/^[A-Za-z0-9._ -]{1,120}$/.test(fileName)) throw new TypeError("A safe Community file name is required.");
    if (typeof contentType !== "string" || !contentType.trim()) throw new TypeError("contentType is required.");
    if (typeof inline !== "boolean" || (inline && !/^(image|video|audio)\//.test(contentType))) throw new TypeError("Only safe media may be previewed inline.");
    if (!Number.isInteger(requestedExpiry) || requestedExpiry < 30 || requestedExpiry > 300) throw new TypeError("Download URL expiry must be between 30 and 300 seconds.");
    const disposition = (inline ? "inline" : "attachment") + `; filename="${fileName.replace(/[\r\n"]/g, "_")}"`;
    const command = new commands.GetObjectCommand({
      Bucket: bucket, Key: objectKey, ResponseContentType: contentType,
      ResponseContentDisposition: disposition, ResponseCacheControl: "private, no-store"
    });
    const url = await getSignedUrl(client, command, { expiresIn: requestedExpiry });
    if (new URL(url).protocol !== "https:") throw new Error("Storage signer must return an HTTPS URL.");
    return { url, expiresAt: Math.floor(Date.now() / 1000) + requestedExpiry };
  }

  async function deletePrivateObject({ objectKey }) {
    if (typeof objectKey !== "string" || !objectKey.startsWith("community-files/") || objectKey.includes("..")) throw new TypeError("A server-generated Community file key is required.");
    await client.send(new commands.DeleteObjectCommand({ Bucket: bucket, Key: objectKey }));
    return true;
  }

  async function headObject({ objectKey }) {
    const result = await client.send(new commands.HeadObjectCommand({ Bucket: bucket, Key: objectKey }));
    return {
      contentLength: Number(result.ContentLength),
      contentType: result.ContentType,
      checksum: result.ChecksumSHA256 ?? result.ETag ?? null
    };
  }

  async function deleteObject({ objectKey }) {
    await client.send(new commands.DeleteObjectCommand({ Bucket: bucket, Key: objectKey }));
    return true;
  }

  return Object.freeze({ createUploadUrl, createReadUrl, headObject, deleteObject, putPrivateObject, createDownloadUrl, deletePrivateObject });
}
