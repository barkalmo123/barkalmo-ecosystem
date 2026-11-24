const BASE_PATH = "/api/v1/builder/projects";
const MAX_REQUEST_BYTES = 600_000;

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

export function createWebsiteProjectHandlers({ service, verifyAccessToken } = {}) {
  if (!service || typeof service.create !== "function" ||
      typeof service.get !== "function" || typeof service.list !== "function" ||
      typeof service.save !== "function" || typeof service.getVersion !== "function" ||
      typeof service.versions !== "function") {
    throw new TypeError("A complete website project service is required.");
  }
  if (typeof verifyAccessToken !== "function") {
    throw new TypeError("A server-side access-token verifier is required.");
  }

  return Object.freeze({
    async handle(request) {
      const url = new URL(request.url);
      const path = url.pathname.replace(/\/$/, "");
      if (!path.startsWith(BASE_PATH)) return jsonResponse({ error: "Not found." }, 404);

      const suffix = path.slice(BASE_PATH.length);
      const segments = suffix ? suffix.split("/").filter(Boolean) : [];
      if (segments.length > 3) return jsonResponse({ error: "Not found." }, 404);

      let token = bearerToken(request);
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
        if (segments.length === 0 && request.method === "POST") {
          const body = await readJson(request);
          const project = await service.create(identity, body);
          return jsonResponse({ data: project }, 201);
        }
        if (segments.length === 0 && request.method === "GET") {
          const rawLimit = url.searchParams.get("limit");
          const limit = rawLimit === null ? 20 : Number(rawLimit);
          const projects = await service.list(identity, { limit });
          return jsonResponse({ data: projects });
        }

        const projectId = decodeURIComponent(segments[0]);
        if (segments.length === 1 && request.method === "GET") {
          const project = await service.get(identity, projectId);
          return project ? jsonResponse({ data: project }) : jsonResponse({ error: "Project not found." }, 404);
        }
        if (segments.length === 1 && request.method === "PUT") {
          const body = await readJson(request);
          const project = await service.save(identity, { ...body, projectId });
          return jsonResponse({ data: project });
        }
        if (segments.length === 2 && segments[1] === "versions" && request.method === "GET") {
          const rawLimit = url.searchParams.get("limit");
          const limit = rawLimit === null ? 20 : Number(rawLimit);
          const history = await service.versions(identity, projectId, { limit });
          return history ? jsonResponse({ data: history }) : jsonResponse({ error: "Project not found." }, 404);
        }
        if (segments.length === 3 && segments[1] === "versions" && request.method === "GET") {
          const versionNumber = Number(segments[2]);
          const version = await service.getVersion(identity, projectId, versionNumber);
          return version ? jsonResponse({ data: version }) : jsonResponse({ error: "Version not found." }, 404);
        }
        return jsonResponse({ error: "Method or route not allowed." }, 405);
      } catch (error) {
        const status = Number.isInteger(error?.status) ? error.status : error instanceof TypeError ? 400 : 500;
        const message = status >= 500 ? "The project operation could not be completed." : error.message;
        return jsonResponse({
          error: message,
          ...(error?.code ? { code: error.code } : {})
        }, status);
      }
    }
  });
}
