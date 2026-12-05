/**
 * Declarative gateway policy primitives.
 * This is framework-neutral policy logic, not an HTTP server or proxy.
 * Call only after authenticating the caller; enforce again in product services.
 */
const METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);
const PATH_PATTERN = /^\/[a-z0-9][a-z0-9/_-]*$/;

export function validateGatewayRoutes(routes) {
  const errors = [];
  if (!Array.isArray(routes)) return ["Gateway routes must be an array."];
  const seen = new Set();

  for (const [index, route] of routes.entries()) {
    const prefix = `routes[${index}]`;
    if (!route || typeof route !== "object" || Array.isArray(route)) {
      errors.push(`${prefix} must be an object.`);
      continue;
    }
    if (typeof route.id !== "string" || !/^[a-z0-9][a-z0-9-]{1,62}$/.test(route.id)) {
      errors.push(`${prefix}.id is invalid.`);
    } else if (seen.has(route.id)) {
      errors.push(`${prefix}.id is duplicated.`);
    } else seen.add(route.id);

    if (typeof route.productId !== "string" || !/^[a-z0-9][a-z0-9-]{1,62}$/.test(route.productId)) {
      errors.push(`${prefix}.productId is invalid.`);
    }
    if (typeof route.pathPrefix !== "string" || !PATH_PATTERN.test(route.pathPrefix) || route.pathPrefix.includes("//")) {
      errors.push(`${prefix}.pathPrefix is invalid.`);
    }
    if (route.pathPattern !== undefined) {
      if (typeof route.pathPattern !== "string" || !route.pathPattern.startsWith("^") || !route.pathPattern.endsWith("$")) errors.push(`${prefix}.pathPattern must be an anchored regular expression string.`);
      else { try { new RegExp(route.pathPattern); } catch { errors.push(`${prefix}.pathPattern is invalid.`); } }
    }
    if (!Array.isArray(route.methods) || route.methods.length === 0 ||
        route.methods.some(method => !METHODS.has(method))) {
      errors.push(`${prefix}.methods must contain allowed HTTP methods.`);
    }
    if (typeof route.authenticationRequired !== "boolean") {
      errors.push(`${prefix}.authenticationRequired must be boolean.`);
    }
    if (!Array.isArray(route.requiredCapabilities) ||
        route.requiredCapabilities.some(value => typeof value !== "string" || !value.trim())) {
      errors.push(`${prefix}.requiredCapabilities must be an array of non-empty strings.`);
    }
  }
  return errors;
}

export function matchGatewayRoute(routes, pathname, method) {
  const errors = validateGatewayRoutes(routes);
  if (errors.length) throw new Error(`Invalid gateway routes: ${errors.join(" ")}`);
  if (typeof pathname !== "string" || !pathname.startsWith("/") || pathname.startsWith("//")) return null;
  const normalizedMethod = String(method ?? "").toUpperCase();
  return routes.find(route =>
    (route.pathPattern ? new RegExp(route.pathPattern).test(pathname) : (pathname === route.pathPrefix || pathname.startsWith(`${route.pathPrefix}/`))) &&
    route.methods.includes(normalizedMethod)
  ) ?? null;
}

/**
 * Identity must already be verified by a trusted authentication layer.
 * Missing/invalid identity never gains access to protected routes.
 */
export function authorizeGatewayRequest(route, identity, hasCapability) {
  if (!route) return Object.freeze({ allowed: false, reason: "route_not_found" });
  if (route.authenticationRequired && (!identity || typeof identity.subject !== "string")) {
    return Object.freeze({ allowed: false, reason: "authentication_required" });
  }
  const checker = typeof hasCapability === "function" ? hasCapability : () => false;
  const missing = route.requiredCapabilities.filter(capability => !checker(identity, capability));
  if (missing.length) {
    return Object.freeze({ allowed: false, reason: "insufficient_capability", missing });
  }
  return Object.freeze({ allowed: true, reason: "allowed" });
}
