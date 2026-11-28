import { createGatewayHandler } from "./handler.js";
import { ecosystemRoutes, validateEcosystemRoutes, createEcosystemDispatch } from "./ecosystem-routes.js";

/** Composition factory, not a server listener. Mount the returned Fetch handler in the host server. */
export function createEcosystemGateway({ authenticate, authorize, rateLimit, dispatchers, audit, requestIdFactory, maxBodyBytes } = {}) {
  const errors = validateEcosystemRoutes();
  if (errors.length) throw new Error("Invalid ecosystem gateway registry: " + errors.join(" "));
  return createGatewayHandler({
    routes:ecosystemRoutes, authenticate, authorize, rateLimit,
    dispatch:createEcosystemDispatch({ dispatchers }), audit, requestIdFactory, maxBodyBytes: maxBodyBytes ?? 3 * 1024 * 1024
  });
}
