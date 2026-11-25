/** Protected account routes. Provider login/registration callbacks are mounted
 * separately by the approved identity-provider integration, not browser JSON. */
export const accountRoutes = Object.freeze([
  Object.freeze({
    id: "account-profile-read", productId: "shared-account",
    pathPrefix: "/v1/account", methods: ["GET"],
    authenticationRequired: true, requiredCapabilities: ["account:profile:read"]
  }),
  Object.freeze({
    id: "account-profile-update", productId: "shared-account",
    pathPrefix: "/v1/account", methods: ["PATCH"],
    authenticationRequired: true, requiredCapabilities: ["account:profile:update"]
  }),
  Object.freeze({
    id: "account-identity-link", productId: "shared-account",
    pathPrefix: "/v1/account/identities/link", methods: ["POST"],
    authenticationRequired: true, requiredCapabilities: ["account:identity:link"]
  }),
  Object.freeze({
    id: "account-session-revoke", productId: "shared-account",
    pathPrefix: "/v1/account/sessions", methods: ["DELETE"],
    authenticationRequired: true, requiredCapabilities: ["account:sessions:revoke"]
  }),
  Object.freeze({
    id: "account-sessions-revoke-all", productId: "shared-account",
    pathPrefix: "/v1/account/sessions", methods: ["DELETE"],
    authenticationRequired: true, requiredCapabilities: ["account:sessions:revoke-all"]
  })
]);
