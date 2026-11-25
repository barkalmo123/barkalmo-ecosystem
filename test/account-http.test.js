import test from "node:test";
import assert from "node:assert/strict";
import { createAccountDispatch, completeVerifiedAccountRegistration } from "../src/auth/account-http.js";
import { accountRoutes } from "../src/gateway/account-routes.js";
import { matchGatewayRoute, validateGatewayRoutes } from "../src/gateway/route-policy.js";

const calls = [];
const service = {
  getProfile: async args => { calls.push(["getProfile", args]); return { accountId: args.accountId, displayName: "Moses" }; },
  updateProfile: async args => { calls.push(["updateProfile", args]); return { accountId: args.accountId, displayName: args.displayName }; },
  linkIdentity: async args => { calls.push(["linkIdentity", args]); return { linked: true }; },
  revokeSession: async args => { calls.push(["revokeSession", args]); return { revoked: true }; },
  revokeAllSessions: async args => { calls.push(["revokeAllSessions", args]); return { revokedCount: 2 }; },
  register: async args => { calls.push(["register", args]); return { accountId: "acct-1", created: true }; }
};
const dispatch = createAccountDispatch({ accountLifecycleService: service });
const route = id => accountRoutes.find(item => item.id === id);
const req = (pathname, method, body = null, extra = {}) => ({
  pathname, method, body: body === null ? null : new TextEncoder().encode(JSON.stringify(body)),
  identity: { subject: "acct-1" }, headers: new Headers(), requestId: "request-1234", ...extra
});

test("account routes validate and use distinct capabilities", () => {
  assert.deepEqual(validateGatewayRoutes(accountRoutes), []);
  assert.equal(matchGatewayRoute(accountRoutes, "/v1/account", "GET").id, "account-profile-read");
  assert.deepEqual(route("account-profile-update").requiredCapabilities, ["account:profile:update"]);
});

test("profile read and update use authenticated identity, not body account IDs", async () => {
  calls.length = 0;
  const read = await dispatch(route("account-profile-read"), req("/v1/account", "GET"));
  assert.equal(read.status, 200);
  const update = await dispatch(route("account-profile-update"), req("/v1/account", "PATCH", {
    displayName: "Updated", accountId: "attacker"
  }));
  assert.equal(update.status, 400);
  const ok = await dispatch(route("account-profile-update"), req("/v1/account", "PATCH", { displayName: "Updated" }));
  assert.equal(ok.status, 200);
  assert.deepEqual(calls[0], ["getProfile", { accountId: "acct-1" }]);
  assert.deepEqual(calls[1], ["updateProfile", { accountId: "acct-1", displayName: "Updated" }]);
});

test("identity link accepts only provider-verified context outside request JSON", async () => {
  calls.length = 0;
  const blocked = await dispatch(route("account-identity-link"), req("/v1/account/identities/link", "POST", {
    verifiedIdentity: { verified: true, issuer: "evil", providerSubject: "x" }
  }, { authenticationContext: { recentlyAuthenticated: true } }));
  assert.equal(blocked.status, 400);
  const linked = await dispatch(route("account-identity-link"), req("/v1/account/identities/link", "POST", {}, {
    authenticationContext: { recentlyAuthenticated: true },
    verifiedIdentity: { verified: true, issuer: "https://id.example", providerSubject: "subject-2" }
  }));
  assert.equal(linked.status, 200);
  assert.equal(calls[0][1].verifiedIdentity.issuer, "https://id.example");
});

test("session revocation is account-scoped and revoke-all needs recent auth", async () => {
  calls.length = 0;
  const one = await dispatch(route("account-session-revoke"), req("/v1/account/sessions/session-123", "DELETE"));
  assert.equal(one.status, 200);
  assert.deepEqual(calls[0], ["revokeSession", { accountId: "acct-1", sessionId: "session-123" }]);
  const denied = await dispatch(route("account-sessions-revoke-all"), req("/v1/account/sessions/revoke-all", "POST"));
  assert.equal(denied.status, 403);
  const all = await dispatch(route("account-sessions-revoke-all"), req("/v1/account/sessions/revoke-all", "POST", null, {
    authenticationContext: { recentlyAuthenticated: true }
  }));
  assert.equal(all.status, 200);
});

test("registration helper refuses browser-style unverified identity", async () => {
  await assert.rejects(() => completeVerifiedAccountRegistration({
    accountLifecycleService: service,
    verifiedIdentity: { issuer: "https://id.example", providerSubject: "s" }
  }), { code: "VERIFIED_IDENTITY_REQUIRED" });
  const result = await completeVerifiedAccountRegistration({
    accountLifecycleService: service,
    verifiedIdentity: { verified: true, issuer: "https://id.example", providerSubject: "s" },
    profile: { displayName: "New user" }
  });
  assert.equal(result.accountId, "acct-1");
});
