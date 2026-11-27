import { randomUUID } from "node:crypto";
import { createPostgresWebsiteAssetStore } from "./postgres-asset-store.js";
import { createWebsiteAssetService } from "./asset-service.js";
import { createS3CompatibleWebsiteAssetStorage } from "./s3-compatible-asset-storage.js";

const required = [
  "BARKALMO_WEBSITE_ASSET_S3_ENDPOINT",
  "BARKALMO_WEBSITE_ASSET_S3_REGION",
  "BARKALMO_WEBSITE_ASSET_S3_BUCKET",
  "BARKALMO_WEBSITE_ASSET_S3_ACCESS_KEY_ID",
  "BARKALMO_WEBSITE_ASSET_S3_SECRET_ACCESS_KEY",
  "BARKALMO_WEBSITE_ASSET_SCANNER_URL",
  "BARKALMO_WEBSITE_ASSET_SCANNER_TOKEN"
];

function httpsUrl(value, label) {
  let parsed;
  try { parsed = new URL(value); } catch { throw new Error(label + " must be a valid HTTPS URL."); }
  if (parsed.protocol !== "https:") throw new Error(label + " must use HTTPS.");
  return parsed;
}

function createScanner({ endpoint, token, objectStorage, fetchImpl }) {
  return Object.freeze({
    async scan({ objectKey, contentType, sizeBytes }) {
      const signed = await objectStorage.createReadUrl({
        objectKey,
        fileName: "asset-to-scan",
        contentType,
        expiresInSeconds: 300
      });
      const response = await fetchImpl(endpoint, {
        method: "POST",
        headers: {
          "authorization": "Bearer " + token,
          "content-type": "application/json",
          "accept": "application/json"
        },
        body: JSON.stringify({
          downloadUrl: signed.url,
          objectKey,
          contentType,
          sizeBytes
        }),
        signal: AbortSignal.timeout(30_000)
      });
      if (!response.ok) throw new Error("Website asset scanner returned HTTP " + response.status + ".");
      const result = await response.json();
      if (!result || typeof result.clean !== "boolean") {
        throw new Error("Website asset scanner returned an invalid result.");
      }
      return {
        clean: result.clean,
        ...(typeof result.reason === "string" ? { reason: result.reason.slice(0, 120) } : {})
      };
    }
  });
}

export async function createWebsiteAssetRuntime({ pool, env = process.env, fetchImpl = fetch } = {}) {
  const configuredCount = required.filter(key => typeof env[key] === "string" && env[key].trim()).length;
  if (configuredCount === 0) return null;
  if (configuredCount !== required.length || env.BARKALMO_WEBSITE_ASSET_BUCKET_PRIVATE !== "true") {
    console.warn("Website Builder cloud media remains disabled: storage, scanner and explicit private-bucket confirmation are all required.");
    return null;
  }

  const endpoint = httpsUrl(env.BARKALMO_WEBSITE_ASSET_S3_ENDPOINT, "Website asset S3 endpoint");
  const scannerUrl = httpsUrl(env.BARKALMO_WEBSITE_ASSET_SCANNER_URL, "Website asset scanner URL");
  const { S3Client, PutObjectCommand, HeadObjectCommand, DeleteObjectCommand, GetObjectCommand } =
    await import("@aws-sdk/client-s3");
  const { getSignedUrl } = await import("@aws-sdk/s3-request-presigner");

  const client = new S3Client({
    endpoint: endpoint.origin,
    region: env.BARKALMO_WEBSITE_ASSET_S3_REGION,
    forcePathStyle: env.BARKALMO_WEBSITE_ASSET_S3_FORCE_PATH_STYLE !== "false",
    credentials: {
      accessKeyId: env.BARKALMO_WEBSITE_ASSET_S3_ACCESS_KEY_ID,
      secretAccessKey: env.BARKALMO_WEBSITE_ASSET_S3_SECRET_ACCESS_KEY
    }
  });
  const storage = createS3CompatibleWebsiteAssetStorage({
    client,
    bucket: env.BARKALMO_WEBSITE_ASSET_S3_BUCKET,
    commands: { PutObjectCommand, HeadObjectCommand, DeleteObjectCommand, GetObjectCommand },
    getSignedUrl
  });
  const scanner = createScanner({
    endpoint: scannerUrl.href,
    token: env.BARKALMO_WEBSITE_ASSET_SCANNER_TOKEN,
    objectStorage: storage,
    fetchImpl
  });
  const repository = createPostgresWebsiteAssetStore({ pool });
  const service = createWebsiteAssetService({
    repository,
    objectStorage: storage,
    scanner,
    idFactory: randomUUID
  });
  return Object.freeze({ service, storage, scanner, close: () => client.destroy() });
}
