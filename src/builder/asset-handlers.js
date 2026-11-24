const BASE_PATH = "/api/v1/builder";
const MAX_REQUEST_BYTES = 32_000;

function jsonResponse(body, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

function bearerToken(request) {
  const value = request.headers.get("authorization") ?? "";
  const match = /^Bearer ([^\s]+)$/.exec(value);
  return match?.[1] ?? null;
}

async function readJson(request) {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(length) && length > MAX_REQUEST_BYTES) {
    const error = new Error("Request body is too large.");
    error.status = 413;
    throw error;
  }
  let raw;
  try {
    raw = await request.text();
  } catch {
    const error = new Error("Request body could not be read.");
    error.status = 400;
    throw error;
  }
  if (new TextEncoder().encode(raw).byteLength > MAX_REQUEST_BYTES) {
    const error = new Error("Request body is too large.");
    error.status = 413;
    throw error;
  }
  try {
    return JSON.parse(raw);
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.status = 400;
    throw error;
  }
}

function publicAsset(asset) {
  if (!asset || typeof asset !== "object") return asset;
  const {
    assetId, projectId, fileName, contentType, sizeBytes,
    status, createdAt, checksum, scannedAt
  } = asset;
  return { assetId, projectId, fileName, contentType, sizeBytes, status, createdAt,
    ...(checksum ? { checksum } : {}),
    ...(scannedAt ? { scannedAt } : {})
  };
}

function routeSegments(path) {
  if (path !== BASE_PATH && !path.startsWith(`${BASE_PATH}/`)) return null;
  const suffix = path.slice(BASE_PATH.length);
  return suffix ? suffix.split("/").filter(Boolean).map(segment => decodeURIComponent(segment)) : [];
}

export function createWebsiteAssetHandlers({ service, verifyAccessToken } = {}) {
  if (!service || !["requestUpload", "completeUpload", "getPreviewUrl", "list", "remove"].every(name => typeof service[name] === "function")) {
    throw new TypeError("A complete website asset service is required.");
  }
  if (typeof verifyAccessToken !== "function") {
    throw new TypeError("A server-side access-token verifier is required.");
  }

  return Object.freeze({
    async handle(request) {
      const url = new URL(request.url);
      let segments;
      try {
        segments = routeSegments(url.pathname.replace(/\/$/, ""));
      } catch {
        return jsonResponse({ error: "Invalid route." }, 400);
      }
      if (!segments) return jsonResponse({ error: "Not found." }, 404);

      const token = bearerToken(request);
      if (!token) return jsonResponse({ error: "Authentication required." }, 401);

      let identity;
      try {
        identity = await verifyAccessToken(token, request);
      } catch {
        return jsonResponse({ error: "Authentication failed." }, 401);
      }
      if (!identity || identity.authenticated !== true ||
          typeof identity.subject !== "string" || !identity.subject.trim()) {
        return jsonResponse({ error: "Authentication required." }, 401);
      }

      try {
        if (segments.length === 3 && segments[0] === "projects" &&
            segments[2] === "assets" && request.method === "POST") {
          const body = await readJson(request);
          const result = await service.requestUpload(identity, {
            projectId: segments[1],
            fileName: body.fileName,
            contentType: body.contentType,
            sizeBytes: body.sizeBytes
          });
          return jsonResponse({
            data: {
              asset: publicAsset(result.asset),
              uploadUrl: result.uploadUrl,
              expiresAt: result.expiresAt
            }
          }, 201);
        }

        if (segments.length === 3 && segments[0] === "projects" &&
            segments[2] === "assets" && request.method === "GET") {
          const rawLimit = url.searchParams.get("limit");
          const limit = rawLimit === null ? 50 : Number(rawLimit);
          const assets = await service.list(identity, { projectId: segments[1], limit });
          return jsonResponse({ data: assets.map(publicAsset) });
        }

        if (segments.length === 3 && segments[0] === "assets" &&
            segments[2] === "preview" && request.method === "GET") {
          const preview = await service.getPreviewUrl(identity, segments[1]);
          return preview
            ? jsonResponse({ data: preview })
            : jsonResponse({ error: "Asset not found." }, 404);
        }

        if (segments.length === 3 && segments[0] === "assets" &&
            segments[2] === "complete" && request.method === "POST") {
          const asset = await service.completeUpload(identity, segments[1]);
          return asset
            ? jsonResponse({ data: publicAsset(asset) })
            : jsonResponse({ error: "Asset not found." }, 404);
        }

        if (segments.length === 2 && segments[0] === "assets" &&
            request.method === "DELETE") {
          const removed = await service.remove(identity, segments[1]);
          return removed
            ? jsonResponse({ data: { assetId: segments[1], deleted: true } })
            : jsonResponse({ error: "Asset not found." }, 404);
        }

        return jsonResponse({ error: "Method or route not allowed." }, 405);
      } catch (error) {
        const status = Number.isInteger(error?.status) ? error.status : error instanceof TypeError ? 400 : 500;
        const message = status >= 500 ? "The asset operation could not be completed." : error.message;
        return jsonResponse({
          error: message,
          ...(error?.code ? { code: error.code } : {})
        }, status);
      }
    }
  });
}
