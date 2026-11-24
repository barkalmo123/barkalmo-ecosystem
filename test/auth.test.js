import test from "node:test";
import assert from "node:assert/strict";
import {
  createIdentityProvider,
  unavailableIdentityProvider,
} from "../src/auth/identity-provider.js";
import { normalizeSession, isSessionExpired } from "../src/auth/session.js";
import { hasCapability, getCapabilities } from "../src/auth/permissions.js";

test("identity adapter requires all contract methods", () => {
  assert.throws(() => createIdentityProvider({}), /implement getSession/);
});

test("unconfigured identity provider fails closed", async () => {
  assert.equal(await unavailableIdentityProvider.getSession(), null);
  await assert.rejects(() => unavailableIdentityProvider.signIn(), /not configured/);
});

test("session normalization requires identity and future expiry", () => {
  const session = normalizeSession({
    subject: "user-123",
    issuer: "https://identity.example",
    audience: "barkalmo-ecosystem",
    expiresAt: 2000,
    issuedAt: 1000,
    roles: ["learner", "learner", 4],
  }, 1500);
  assert.deepEqual(session.roles, ["learner"]);
  assert.equal(session.subject, "user-123");
  assert.equal(isSessionExpired(session, 1500), false);
  assert.equal(isSessionExpired(session, 2000), true);
});

test("session rejects missing identity fields and expired sessions", () => {
  assert.throws(() => normalizeSession({ expiresAt: 2000 }, 1000), /subject/);
  assert.throws(() => normalizeSession({
    subject: "u", issuer: "i", audience: "a", expiresAt: 900,
  }, 1000), /expired/);
});

test("capabilities are derived only from known roles", () => {
  assert.equal(hasCapability(["learner"], "learning:access"), true);
  assert.equal(hasCapability(["learner"], "ecosystem:manage"), false);
  assert.equal(hasCapability(["unknown"], "ecosystem:manage"), false);
  assert.deepEqual(getCapabilities(["learner", "unknown"]), [
    "catalogue:read", "community:access", "learning:access",
  ]);
});
