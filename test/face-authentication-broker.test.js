import test from "node:test";
import assert from "node:assert/strict";
import { createFaceAuthenticationBroker } from "../src/auth/face-authentication-broker.js";

function fixture() {
  let now = 1_800_000_000_000;
  const challenges = new Map();
  const credentials = new Map();
  const calls = { enroll: 0, match: 0, issue: 0, revoked: 0 };
  const repository = {
    async createChallenge(challenge) { challenges.set(challenge.id, { ...challenge, used: false }); },
    async consumeChallenge({ challengeId, purpose, accountId, now: timestamp }) {
      const row = challenges.get(challengeId);
      if (!row || row.used || row.purpose !== purpose || row.accountId !== accountId || Date.parse(row.expiresAt) <= Date.parse(timestamp)) return null;
      row.used = true;
      return { ...row };
    },
    async storeCredential(value) { credentials.set(value.accountId, value); },
    async hasActiveCredential({ accountId }) { return credentials.has(accountId); },
    async revokeCredential({ accountId }) { credentials.delete(accountId); calls.revoked++; }
  };
  const recognitionProvider = {
    async enroll({ accountId }) { calls.enroll++; return { livenessPassed: true, qualityPassed: true, templateRef: "encrypted-template:" + accountId }; },
    async match() { calls.match++; return { livenessPassed: true, qualityPassed: true, accountId: "account-123" }; }
  };
  const sessionIssuer = { async issueOneTimeCode() { calls.issue++; return { code: "single-use-oidc-code" }; } };
  const broker = createFaceAuthenticationBroker({ repository, recognitionProvider, sessionIssuer, clock: () => now });
  return { broker, challenges, credentials, calls, advance(ms) { now += ms; } };
}

test("face broker requires all trusted server adapters", () => {
  assert.throws(() => createFaceAuthenticationBroker(), /must implement/);
});

test("enrollment requires recent authentication and explicit biometric consent", async () => {
  const { broker } = fixture();
  await assert.rejects(broker.beginEnrollment({ accountId: "account-123", recentlyAuthenticated: false, consent: true }), { code: "RECENT_AUTHENTICATION_REQUIRED" });
  await assert.rejects(broker.beginEnrollment({ accountId: "account-123", recentlyAuthenticated: true, consent: false }), { code: "BIOMETRIC_CONSENT_REQUIRED" });
});

test("enrollment stores only the opaque provider template reference after liveness and quality checks", async () => {
  const { broker, credentials, calls } = fixture();
  const challenge = await broker.beginEnrollment({ accountId: "account-123", recentlyAuthenticated: true, consent: true });
  const result = await broker.completeEnrollment({ accountId: "account-123", challengeId: challenge.challengeId, capture: new Uint8Array([1, 2, 3]), consent: true });
  assert.deepEqual(result, { enrolled: true });
  assert.equal(credentials.get("account-123").templateRef, "encrypted-template:account-123");
  assert.equal(calls.enroll, 1);
});

test("enrollment challenge is single-use and expired challenges fail closed", async () => {
  const { broker, advance } = fixture();
  const first = await broker.beginEnrollment({ accountId: "account-123", recentlyAuthenticated: true, consent: true });
  const args = { accountId: "account-123", challengeId: first.challengeId, capture: new Uint8Array([1]), consent: true };
  await broker.completeEnrollment(args);
  await assert.rejects(broker.completeEnrollment(args), { code: "CHALLENGE_INVALID" });
  const second = await broker.beginEnrollment({ accountId: "account-123", recentlyAuthenticated: true, consent: true });
  advance(91_000);
  await assert.rejects(broker.completeEnrollment({ ...args, challengeId: second.challengeId }), { code: "CHALLENGE_INVALID" });
});

test("face sign-in issues a short-lived one-time central identity code only after liveness and active credential checks", async () => {
  const { broker, calls } = fixture();
  const enrollment = await broker.beginEnrollment({ accountId: "account-123", recentlyAuthenticated: true, consent: true });
  await broker.completeEnrollment({ accountId: "account-123", challengeId: enrollment.challengeId, capture: new Uint8Array([1]), consent: true });
  const challenge = await broker.beginSignIn();
  const result = await broker.completeSignIn({ challengeId: challenge.challengeId, capture: new Uint8Array([4, 5]) });
  assert.deepEqual(result, { code: "single-use-oidc-code", expiresInSeconds: 60 });
  assert.equal(calls.match, 1);
  assert.equal(calls.issue, 1);
});

test("failed liveness never issues a central account code", async () => {
  const { broker, calls } = fixture();
  const enrollment = await broker.beginEnrollment({ accountId: "account-123", recentlyAuthenticated: true, consent: true });
  await broker.completeEnrollment({ accountId: "account-123", challengeId: enrollment.challengeId, capture: new Uint8Array([1]), consent: true });
  const challenge = await broker.beginSignIn();
  // A provider result without liveness approval must be rejected.
  const badProvider = { enroll: async () => ({}), match: async () => ({ accountId: "account-123", livenessPassed: false, qualityPassed: true }) };
  const badBroker = createFaceAuthenticationBroker({
    repository: { createChallenge: async () => {}, consumeChallenge: async () => ({ purpose: "face-sign-in", accountId: null, nonce: "nonce" }), storeCredential: async () => {}, hasActiveCredential: async () => true, revokeCredential: async () => {} },
    recognitionProvider: badProvider,
    sessionIssuer: { issueOneTimeCode: async () => { calls.issue++; return { code: "must-not-issue" }; } }
  });
  await assert.rejects(badBroker.completeSignIn({ challengeId: challenge.challengeId, capture: new Uint8Array([7]) }), { code: "FACE_VERIFICATION_FAILED" });
  assert.equal(calls.issue, 0);
});

test("revocation requires recent authentication", async () => {
  const { broker, calls } = fixture();
  await assert.rejects(broker.revoke({ accountId: "account-123", recentlyAuthenticated: false }), { code: "RECENT_AUTHENTICATION_REQUIRED" });
  assert.equal(calls.revoked, 0);
});
