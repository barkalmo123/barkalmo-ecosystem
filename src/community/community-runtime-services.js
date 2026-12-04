import { createCommunityCentralSessionResolver } from "./central-session-resolver.js";
import { createCommunityIdentityAdapter } from "./community-identity-adapter.js";
import { createCommunityAuthorizationService } from "./community-authorization-service.js";
import { createCommunityAuthorizationRepository } from "./postgres-community-authorization-repository.js";
import { createCommunityIdentityMappingRepository } from "./postgres-community-identity-mapping-repository.js";

/**
 * Build Community's read-only authorization boundary on top of the existing
 * Ecosystem pool and Supabase verifier. This does not mount routes, start a
 * listener, create a pool, link profiles, or change the Community schema.
 *
 * Account linking deliberately remains disabled until a separately reviewed
 * proof-of-control workflow is supplied.
 */
export function createCommunityRuntimeServices({ pool, authenticate } = {}) {
  if (!pool || typeof pool.query !== "function") {
    throw new TypeError("The existing Ecosystem PostgreSQL pool is required.");
  }
  if (typeof authenticate !== "function") {
    throw new TypeError("The trusted Ecosystem Supabase Auth verifier is required.");
  }

  const resolveCentralSession = createCommunityCentralSessionResolver({ authenticate, pool });
  const mappings = createCommunityIdentityMappingRepository({ pool, schema: "community" });
  const identity = createCommunityIdentityAdapter({
    resolveCentralSession,
    verifyCommunityProof: async () => false,
    mappings
  });
  const repository = createCommunityAuthorizationRepository({ pool, schema: "community" });
  const authorization = createCommunityAuthorizationService({ identity, repository });

  return Object.freeze({
    resolvePrincipal: authorization.resolvePrincipal,
    can: authorization.can,
    requireGroupAccess: authorization.requireGroupAccess,
    requirePermission: authorization.requirePermission
  });
}
