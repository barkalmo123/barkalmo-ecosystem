const METHODS = "GET, POST, PATCH, DELETE, OPTIONS";
const HEADERS = "Authorization, Content-Type, X-Request-Id, Idempotency-Key, Cache-Control";
const PLATFORM_ORIGINS = ["https://barkalmo.co.ke", "https://ecosystem.barkalmo.co.ke", "https://barkalmo-ecosystem-preview.onrender.com", "https://barkalmo-ecosystem-preview-edge.onrender.com", "https://barkalmo-ecosystem-api.onrender.com"];
const RESERVED_BARKALMO_HOSTS = new Set(["www","api","ecosystem","code","admin","mail","cdn","assets","static","docs","support"]);
function normalizeOrigin(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== "https:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") return null;
    return parsed.origin.toLowerCase() === value.trim().replace(/\/$/, "").toLowerCase() ? parsed.origin : null;
  } catch { return null; }
}
export function createCorsPolicy({ publicAppUrl, allowedOrigins = "" } = {}) {
  const approved = new Set([...PLATFORM_ORIGINS.map(normalizeOrigin), normalizeOrigin(publicAppUrl), ...String(allowedOrigins).split(",").map(normalizeOrigin)].filter(Boolean));
  const isAllowed = value => { const candidate = normalizeOrigin(value); if (!candidate) return false; if (approved.has(candidate)) return true; const host = new URL(candidate).hostname.toLowerCase(); const match = /^([a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?)\.barkalmo\.co\.ke$/.exec(host); return !!match && !RESERVED_BARKALMO_HOSTS.has(match[1]); };
  return Object.freeze({
    isAllowed,
    preflight(value) {
      if (!isAllowed(value)) return null;
      return new Response(null, { status: 204, headers: {
        "access-control-allow-origin": value, "access-control-allow-methods": METHODS,
        "access-control-allow-headers": HEADERS, "access-control-max-age": "600",
        "access-control-expose-headers": "X-Request-Id", "vary": "Origin"
      }});
    },
    apply(response, value) {
      if (!isAllowed(value)) return response;
      const headers = new Headers(response.headers);
      headers.set("access-control-allow-origin", value);
      headers.set("access-control-expose-headers", "X-Request-Id");
      headers.append("vary", "Origin");
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }
  });
}
