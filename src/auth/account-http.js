const JSON_HEADERS = Object.freeze({
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff"
});
const SESSION_ID = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{2,127}$/;

function json(status, payload) {
  return new Response(JSON.stringify(payload), { status, headers: JSON_HEADERS });
}
function bodyObject(bytes) {
  if (!(bytes instanceof Uint8Array)) return null;
  try {
    const value = JSON.parse(new TextDecoder().decode(bytes));
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch { return null; }
}
function failure(error, requestId) {
  const known = {
    INVALID_PROFILE: [400, "The profile details are invalid."],
    RECENT_AUTHENTICATION_REQUIRED: [403, "Re-authenticate before performing this security action."],
    IDENTITY_ALREADY_LINKED: [409, "This sign-in identity cannot be linked to this account."],
    SESSION_NOT_FOUND: [404, "The session was not found for this account."],
    ACCOUNT_UNAVAILABLE: [404, "The account is unavailable."]
  };
  const [status, message] = known[error?.code] || [500, "The account request could not be completed."];
  return json(status, { error: { code: known[error?.code] ? error.code : "ACCOUNT_REQUEST_FAILED", message, requestId } });
}

/**
 * Dispatch adapter for the shared account API.
 * identity.subject and authenticationContext must be supplied by trusted gateway
 * middleware. verifiedIdentity must come from a server-side provider callback,
 * never from request JSON.
 */
export function createAccountDispatch({ accountLifecycleService }) {
  if (!accountLifecycleService) throw new TypeError("The account lifecycle service is required.");
  return async function dispatch(route, request) {
    const accountId = request.identity?.subject;
    if (typeof accountId !== "string" || !accountId) {
      return json(401, { error: { code: "AUTHENTICATION_REQUIRED", requestId: request.requestId } });
    }

    try {
      if (route.id === "account-profile-read" && request.method === "GET" && request.pathname === "/v1/account") {
        return json(200, { data: { profile: await accountLifecycleService.getProfile({ accountId }) } });
      }

      if (route.id === "account-profile-update" && request.method === "PATCH" && request.pathname === "/v1/account") {
        const input = bodyObject(request.body);
        if (!input || Object.keys(input).some(key => key !== "displayName")) {
          return json(400, { error: { code: "INVALID_REQUEST", message: "Only displayName can be updated.", requestId: request.requestId } });
        }
        const profile = await accountLifecycleService.updateProfile({ accountId, displayName: input.displayName });
        return json(200, { data: { profile } });
      }

      if (route.id === "account-identity-link" && request.method === "POST" && request.pathname === "/v1/account/identities/link") {
        const input = bodyObject(request.body);
        if (!input || Object.keys(input).length !== 0) {
          return json(400, { error: { code: "INVALID_REQUEST", message: "Identity assertions must not be sent in the request body.", requestId: request.requestId } });
        }
        const linked = await accountLifecycleService.linkIdentity({
          accountId,
          recentAuthentication: request.authenticationContext?.recentlyAuthenticated === true,
          verifiedIdentity: request.verifiedIdentity
        });
        return json(200, { data: linked });
      }

      if (route.id === "account-session-revoke" && request.method === "DELETE") {
        const match = /^\/v1\/account\/sessions\/([^/]+)$/.exec(request.pathname);
        if (!match || !SESSION_ID.test(match[1])) {
          return json(404, { error: { code: "SESSION_NOT_FOUND", requestId: request.requestId } });
        }
        const result = await accountLifecycleService.revokeSession({ accountId, sessionId: match[1] });
        return json(200, { data: result });
      }

      if (route.id === "account-sessions-revoke-all" && request.method === "POST" && request.pathname === "/v1/account/sessions/revoke-all") {
        if (request.authenticationContext?.recentlyAuthenticated !== true) return json(403, { error: { code: "RECENT_AUTHENTICATION_REQUIRED", message: "Re-authenticate before revoking all sessions.", requestId: request.requestId } });
        const result = await accountLifecycleService.revokeAllSessions({
          accountId,
          recentAuthentication: request.authenticationContext?.recentlyAuthenticated === true
        });
        return json(200, { data: result });
      }

      return json(404, { error: { code: "ROUTE_NOT_FOUND", requestId: request.requestId } });
    } catch (error) {
      return failure(error, request.requestId);
    }
  };
}

/**
 * Provider callback boundary for registration. Call only after the provider's
 * authorization-code/token exchange and signature/issuer/audience/nonce checks.
 * This is deliberately not exposed as a browser-facing route.
 */
export async function completeVerifiedAccountRegistration({ accountLifecycleService, verifiedIdentity, profile }) {
  if (!accountLifecycleService || typeof accountLifecycleService.register !== "function") {
    throw new TypeError("The account lifecycle service is required.");
  }
  if (!verifiedIdentity || verifiedIdentity.verified !== true) {
    const error = new Error("A provider-verified identity is required.");
    error.code = "VERIFIED_IDENTITY_REQUIRED";
    throw error;
  }
  return accountLifecycleService.register({ verifiedIdentity, profile });
}
