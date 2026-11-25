/**
 * Provider-neutral shared-account trust adapter.
 *
 * Cryptographic OIDC/JWT verification is delegated to a vetted provider SDK
 * supplied as verifyAccessToken. Account status and product capabilities are
 * loaded from trusted server-side repositories; token roles/email are ignored.
 */
const text = value => typeof value === "string" && value.trim().length > 0;
const audienceMatches = (audience, expected) =>
  audience === expected || (Array.isArray(audience) && audience.includes(expected));

export function createSharedIdentityGatewayAdapters({
  verifyAccessToken,
  accountRepository,
  authorizationRepository,
  allowedIssuers,
  clock = () => Math.floor(Date.now() / 1000)
}) {
  if (typeof verifyAccessToken !== "function") throw new TypeError("A vetted access-token verifier is required.");
  if (!accountRepository || typeof accountRepository.resolveExternalIdentity !== "function" ||
      typeof accountRepository.getAccountStatus !== "function") {
    throw new TypeError("An account identity repository is required.");
  }
  if (!authorizationRepository || typeof authorizationRepository.hasCapability !== "function") {
    throw new TypeError("A server-side product authorization repository is required.");
  }
  if (!Array.isArray(allowedIssuers) || allowedIssuers.length === 0 || allowedIssuers.some(x => !text(x))) {
    throw new TypeError("Configure an explicit allowlist of trusted identity issuers.");
  }
  const issuers = new Set(allowedIssuers);

  async function authenticate(accessToken, { audience = "barkalmo-api" } = {}) {
    if (!text(accessToken) || !text(audience)) return null;
    let claims;
    try { claims = await verifyAccessToken(accessToken, { audience }); }
    catch { return null; }
    if (!claims || !text(claims.iss) || !issuers.has(claims.iss) ||
        !text(claims.sub) || !audienceMatches(claims.aud, audience) ||
        !Number.isInteger(claims.exp) || claims.exp <= clock() ||
        (claims.nbf !== undefined && (!Number.isInteger(claims.nbf) || claims.nbf > clock()))) {
      return null;
    }

    const linked = await accountRepository.resolveExternalIdentity({
      issuer: claims.iss,
      providerSubject: claims.sub
    });
    if (!linked || !text(linked.accountId)) return null;
    const status = await accountRepository.getAccountStatus(linked.accountId);
    if (status !== "active") return null;

    // Stable ecosystem account ID becomes the gateway subject. No roles,
    // email address or capabilities from the token are elevated to authority.
    return Object.freeze({
      subject: linked.accountId,
      issuer: claims.iss,
      audience,
      tokenExpiresAt: claims.exp,
      ...(text(claims.jti) ? { tokenId: claims.jti } : {})
    });
  }

  async function authorize(route, identity) {
    if (!route || !text(route.productId) || !identity || !text(identity.subject)) {
      return Object.freeze({ allowed: false });
    }
    const required = Array.isArray(route.requiredCapabilities)
      ? route.requiredCapabilities
      : [];
    if (required.length === 0 || required.some(capability => !text(capability))) {
      return Object.freeze({ allowed: false });
    }
    const status = await accountRepository.getAccountStatus(identity.subject);
    if (status !== "active") return Object.freeze({ allowed: false });
    for (const capability of required) {
      const granted = await authorizationRepository.hasCapability({
        accountId: identity.subject,
        productId: route.productId,
        capability
      });
      if (granted !== true) return Object.freeze({ allowed: false });
    }
    return Object.freeze({ allowed: true });
  }

  return Object.freeze({ authenticate, authorize });
}
