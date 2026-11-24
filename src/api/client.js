const DEFAULT_TIMEOUT_MS = 10000;

function resolveBaseUrl(value) {
  if (!value) throw new Error("API base URL is not configured.");
  const url = new URL(value);
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new Error("API base URL must use HTTPS outside local development.");
  }
  return url;
}

export function createApiClient({ baseUrl, getAccessToken, timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = fetch }) {
  const base = resolveBaseUrl(baseUrl);

  return Object.freeze({
    async request(path, options = {}) {
      if (typeof path !== "string" || !path.startsWith("/") || path.startsWith("//")) {
        throw new Error("API path must be an absolute path on the configured API host.");
      }
      const url = new URL(path, base);
      if (url.origin !== base.origin) throw new Error("Cross-origin API paths are not allowed.");

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      const headers = new Headers(options.headers ?? {});
      headers.set("Accept", "application/json");

      const token = typeof getAccessToken === "function" ? await getAccessToken() : null;
      if (token) headers.set("Authorization", `Bearer ${token}`);

      let body = options.body;
      if (body !== undefined && !(typeof FormData !== "undefined" && body instanceof FormData) && typeof body !== "string") {
        headers.set("Content-Type", "application/json");
        body = JSON.stringify(body);
      }

      try {
        const response = await fetchImpl(url, {
          method: options.method ?? "GET",
          headers,
          body,
          signal: controller.signal,
          credentials: "omit",
          redirect: "error"
        });
        const contentType = response.headers.get("content-type") ?? "";
        const payload = contentType.includes("application/json")
          ? await response.json()
          : await response.text();
        if (!response.ok) {
          const error = new Error(`API request failed with status ${response.status}.`);
          error.status = response.status;
          error.payload = payload;
          throw error;
        }
        return payload;
      } finally {
        clearTimeout(timeout);
      }
    }
  });
}
