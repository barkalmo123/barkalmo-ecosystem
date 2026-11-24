const DEFAULT_TIMEOUT_MS = 10000;

function resolveBaseUrl(value) {
  if (!value) throw new Error("API base URL is not configured.");
  const url = new URL(value);
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new Error("API base URL must use HTTPS outside local development.");
  }
  return url;
}

function createRequestId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export class ApiError extends Error {
  constructor(message, { status = 0, code = "API_ERROR", payload = null, requestId = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.payload = payload;
    this.requestId = requestId;
  }
}

export function createApiClient({
  baseUrl,
  getAccessToken,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = fetch,
  requestIdFactory = createRequestId
}) {
  const base = resolveBaseUrl(baseUrl);
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error("API timeout must be a positive number of milliseconds.");
  }

  return Object.freeze({
    async request(path, options = {}) {
      if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) {
        throw new Error("API path must be an absolute path on the configured API host.");
      }
      const url = new URL(path, base);
      if (url.origin !== base.origin) throw new Error("Cross-origin API paths are not allowed.");

      const controller = new AbortController();
      const requestId = requestIdFactory();
      const timeout = setTimeout(() => controller.abort(new DOMException("Request timed out.", "TimeoutError")), timeoutMs);
      const abortFromCaller = () => controller.abort(options.signal?.reason);
      if (options.signal?.aborted) abortFromCaller();
      else options.signal?.addEventListener("abort", abortFromCaller, { once: true });

      try {
        const headers = new Headers(options.headers ?? {});
        headers.set("Accept", "application/json");
        headers.set("X-Request-Id", requestId);

        const token = typeof getAccessToken === "function" ? await getAccessToken() : null;
        if (token) headers.set("Authorization", `Bearer ${token}`);

        let body = options.body;
        if (body !== undefined && !(typeof FormData !== "undefined" && body instanceof FormData) && typeof body !== "string") {
          headers.set("Content-Type", "application/json");
          body = JSON.stringify(body);
        }

        let response;
        try {
          response = await fetchImpl(url, {
            method: options.method ?? "GET",
            headers,
            body,
            signal: controller.signal,
            credentials: "omit",
            redirect: "error"
          });
        } catch (cause) {
          if (controller.signal.aborted) {
            const timedOut = controller.signal.reason?.name === "TimeoutError";
            throw new ApiError(
              timedOut ? "API request timed out." : "API request was cancelled.",
              { code: timedOut ? "REQUEST_TIMEOUT" : "REQUEST_ABORTED", requestId }
            );
          }
          throw new ApiError("Unable to reach the API service.", { code: "NETWORK_ERROR", requestId, payload: { cause: String(cause) } });
        }

        const contentType = response.headers.get("content-type") ?? "";
        const payload = response.status === 204
          ? null
          : contentType.includes("application/json")
            ? await response.json()
            : await response.text();

        if (!response.ok) {
          const envelope = payload && typeof payload === "object" && payload.error && typeof payload.error === "object"
            ? payload.error
            : payload;
          const message = envelope && typeof envelope.message === "string"
            ? envelope.message
            : `API request failed with status ${response.status}.`;
          const code = envelope && typeof envelope.code === "string" ? envelope.code : "HTTP_ERROR";
          const responseRequestId = envelope && typeof envelope.requestId === "string" ? envelope.requestId : requestId;
          throw new ApiError(message, { status: response.status, code, payload, requestId: responseRequestId });
        }
        return payload;
      } finally {
        clearTimeout(timeout);
        options.signal?.removeEventListener("abort", abortFromCaller);
      }
    }
  });
}
