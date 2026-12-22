import { matchGatewayRoute } from "./route-policy.js";

const REQUEST_ID_PATTERN = /^[a-zA-Z0-9._:-]{8,128}$/;
const DEFAULT_MAX_BODY_BYTES = 1024 * 1024;

function json(status, code, message, requestId, extraHeaders = {}) {
  return new Response(JSON.stringify({ error: { code, message, requestId } }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extraHeaders }
  });
}
function safeRequestId(value, factory) {
  return typeof value === "string" && REQUEST_ID_PATTERN.test(value) ? value : factory();
}
async function readBoundedBody(request, maxBytes) {
  if (!request.body) return null;
  const reader = request.body.getReader(), chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel("Request body limit exceeded.");
        return undefined;
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  return body;
}

/**
 * Fetch-standard gateway handler. Trust and infrastructure are injected.
 * authenticate() must verify credentials with the approved identity provider.
 * dispatch() must use only fixed, server-configured upstreams.
 */
export function createGatewayHandler({
  routes, authenticate, authorize, rateLimit, dispatch,
  audit = () => {},
  requestIdFactory = () => globalThis.crypto.randomUUID(),
  maxBodyBytes = DEFAULT_MAX_BODY_BYTES,
  moduleAvailability = null
}) {
  if (!Array.isArray(routes)) throw new TypeError("Gateway routes must be an array.");
  if (typeof authenticate !== "function" || typeof authorize !== "function" ||
      typeof rateLimit !== "function" || typeof dispatch !== "function") {
    throw new TypeError("authenticate, authorize, rateLimit and dispatch adapters are required.");
  }
  if (!Number.isSafeInteger(maxBodyBytes) || maxBodyBytes < 0) throw new TypeError("maxBodyBytes must be a non-negative safe integer.");

  return async function handle(request) {
    const requestId = safeRequestId(request.headers.get("x-request-id"), requestIdFactory);
    const url = new URL(request.url);
    const route = matchGatewayRoute(routes, url.pathname, request.method);
    const record = event => { try { audit(Object.freeze({ requestId, ...event })); } catch { /* monitored outside the request path */ } };

    if (!route) {
      record({ outcome: "denied", reason: "route_not_found", method: request.method });
      return json(404, "ROUTE_NOT_FOUND", "No approved API route matches this request.", requestId);
    }

    let identity = null;
    if (route.authenticationRequired || route.optionalAuthentication === true) {
      const match = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "");
      if (!match && route.authenticationRequired) {
        record({ outcome: "denied", routeId: route.id, reason: "authentication_required" });
        return json(401, "AUTHENTICATION_REQUIRED", "A valid access token is required.", requestId, { "www-authenticate": "Bearer" });
      }
      if (match) {
        try { identity = await authenticate(match[1], { audience: "barkalmo-api", requestId }); } catch { identity = null; }
        if (!identity || typeof identity.subject !== "string" || !identity.subject) {
          record({ outcome: "denied", routeId: route.id, reason: "invalid_identity" });
          return json(401, "INVALID_TOKEN", "The access token is invalid or expired.", requestId, { "www-authenticate": "Bearer" });
        }
      }
    }

    if (typeof moduleAvailability === "function") {
      let availability;
      try { availability = await moduleAvailability({ route, identity, method: request.method }); }
      catch (error) {
        record({ outcome: "error", routeId: route.id, reason: "module_availability_unavailable", code: error?.code || "UNKNOWN" });
        return json(503, "MODULE_AVAILABILITY_UNAVAILABLE", "Module availability could not be verified. Please try again shortly.", requestId);
      }
      if (availability && !availability.allowed) {
        record({ outcome: "denied", routeId: route.id, moduleId: availability.moduleId, reason: availability.reason || "module_unavailable" });
        const originalUrl = new URL(request.url);
        const maintenanceQuery = new URLSearchParams({ module: availability.moduleId, returnTo: originalUrl.pathname + originalUrl.search });
        if (availability.returnAt) maintenanceQuery.set("returnAt", availability.returnAt);
        const maintenanceUrl = "/digital/module-maintenance.html?" + maintenanceQuery.toString();
        return json(503, "MODULE_UNAVAILABLE", availability.message || "This module is temporarily unavailable.", requestId, {
          "x-barkalmo-module-mode": availability.mode || "off",
          "x-barkalmo-return-at": availability.returnAt || "",
          "x-barkalmo-countdown-ms": availability.countdownMs === null ? "" : String(availability.countdownMs),
          "x-barkalmo-maintenance-url": maintenanceUrl
        });
      }
    }

    let decision;
    try { decision = await authorize(route, identity); if (typeof decision === "boolean") decision = { allowed: decision }; } catch { decision = { allowed: false }; }
    if (!decision?.allowed) {
      record({ outcome: "denied", routeId: route.id, reason: "insufficient_permission" });
      return json(identity ? 403 : 401, identity ? "FORBIDDEN" : "AUTHENTICATION_REQUIRED",
        identity ? "You do not have permission to perform this action." : "Authentication is required.", requestId);
    }

    let limit;
    try { limit = await rateLimit({ route, identity, requestId, producerId: route.id === "audit-event-ingest" ? request.headers.get("x-barkalmo-producer") : null }); }
    catch {
      record({ outcome: "error", routeId: route.id, reason: "rate_limit_unavailable" });
      return json(503, "RATE_LIMIT_UNAVAILABLE", "The API is temporarily unavailable.", requestId);
    }
    if (!limit || limit.allowed !== true) {
      const seconds = Number.isSafeInteger(limit?.retryAfterSeconds) && limit.retryAfterSeconds > 0 ? limit.retryAfterSeconds : 60;
      record({ outcome: "limited", routeId: route.id });
      return json(429, "RATE_LIMITED", "Too many requests. Please try again later.", requestId, { "retry-after": String(seconds) });
    }

    const bodyLimit = route.maxBodyBytes ?? maxBodyBytes;
    if (!Number.isSafeInteger(bodyLimit) || bodyLimit < 0) {
      record({ outcome: "error", routeId: route.id, reason: "invalid_body_limit" });
      return json(500, "INVALID_ROUTE_BODY_LIMIT", "The API route is not configured correctly.", requestId);
    }
    const body = await readBoundedBody(request, bodyLimit);
    if (body === undefined) {
      record({ outcome: "denied", routeId: route.id, reason: "body_too_large" });
      return json(413, "PAYLOAD_TOO_LARGE", "The request body exceeds the allowed size.", requestId);
    }

    const headers = new Headers(request.headers);
    if (["connect-creator-checkout","connect-creator-subscription-cancel","connect-creator-payout-request","connect-account-email-resolve"].includes(route.id)) { const serviceAuthorization = request.headers.get("authorization"); if (serviceAuthorization) headers.set("x-barkalmo-service-authorization", serviceAuthorization); }
    headers.delete("authorization");
    headers.delete("cookie");
    headers.set("x-request-id", requestId);
    headers.set("x-barkalmo-route-id", route.id);
    headers.set("x-barkalmo-product-id", route.productId);

    try {
      const result = await dispatch(route, {
        method: request.method, pathname: url.pathname, search: url.search,
        headers, body, identity, authenticationContext: identity?.authenticationContext ?? null,
        verifiedIdentity: identity?.verifiedIdentity ?? null, requestId
      });
      if (!(result instanceof Response)) throw new TypeError("Dispatch adapter must return a Response.");
      const responseHeaders = new Headers(result.headers);
      responseHeaders.set("x-request-id", requestId);
      responseHeaders.set("cache-control", "no-store");
      record({ outcome: "dispatched", routeId: route.id, status: result.status });
      return new Response(result.body, { status: result.status, statusText: result.statusText, headers: responseHeaders });
    } catch {
      record({ outcome: "error", routeId: route.id, reason: "upstream_failure" });
      return json(502, "UPSTREAM_UNAVAILABLE", "The requested service is temporarily unavailable.", requestId);
    }
  };
}
