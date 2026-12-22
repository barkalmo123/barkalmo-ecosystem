import { randomBytes, randomUUID } from "node:crypto";

const PURPOSES = new Set(["face-enrollment", "face-sign-in"]);
const MAX_CAPTURE_BYTES = 2 * 1024 * 1024;
const CHALLENGE_TTL_MS = 90_000;
const ASSERTION_TTL_MS = 60_000;

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}
function requireAdapter(value, method, label) {
  if (!value || typeof value[method] !== "function") throw new TypeError(label + " must implement " + method + "().");
}
function validateCapture(capture) {
  if (!(capture instanceof Uint8Array) || capture.byteLength < 1 || capture.byteLength > MAX_CAPTURE_BYTES) {
    throw fail("INVALID_CAPTURE", "A valid camera capture is required.");
  }
}
function validateProviderResult(result, { requireTemplate = false } = {}) {
  if (!result || result.livenessPassed !== true || result.qualityPassed !== true) {
    throw fail("FACE_VERIFICATION_FAILED", "Face verification could not be completed.");
  }
  if (requireTemplate && (typeof result.templateRef !== "string" || !result.templateRef || result.templateRef.length > 512)) {
    throw fail("FACE_PROVIDER_INVALID_RESULT", "The recognition provider returned an invalid credential reference.");
  }
  if (!requireTemplate && (typeof result.accountId !== "string" || !result.accountId || result.accountId.length > 128)) {
    throw fail("FACE_VERIFICATION_FAILED", "Face verification could not be completed.");
  }
}

/**
 * Server-only orchestration for optional camera-based face authentication.
 *
 * The injected recognition provider owns model inference, liveness/presentation
 * attack detection, template encryption and matching. The repository must
 * consume challenges atomically and store only encrypted/opaque template refs.
 * The session issuer must return a one-time code through a supported identity
 * provider integration; it must never mint Supabase JWTs in application code.
 *
 * This module deliberately accepts camera bytes only in memory and never logs,
 * persists, or returns them. It is not usable until all three production
 * adapters are configured and independently security-tested.
 */
export function createFaceAuthenticationBroker({
  repository,
  recognitionProvider,
  sessionIssuer,
  clock = () => Date.now(),
  challengeTtlMs = CHALLENGE_TTL_MS,
  assertionTtlMs = ASSERTION_TTL_MS
} = {}) {
  for (const [adapter, method, label] of [
    [repository, "createChallenge", "Face repository"],
    [repository, "consumeChallenge", "Face repository"],
    [repository, "storeCredential", "Face repository"],
    [repository, "revokeCredential", "Face repository"],
    [repository, "hasActiveCredential", "Face repository"],
    [recognitionProvider, "enroll", "Recognition provider"],
    [recognitionProvider, "match", "Recognition provider"],
    [sessionIssuer, "issueOneTimeCode", "Central session issuer"]
  ]) requireAdapter(adapter, method, label);

  if (!Number.isInteger(challengeTtlMs) || challengeTtlMs < 15_000 || challengeTtlMs > 180_000) throw new TypeError("Challenge TTL must be between 15 and 180 seconds.");
  if (!Number.isInteger(assertionTtlMs) || assertionTtlMs < 10_000 || assertionTtlMs > 90_000) throw new TypeError("Assertion TTL must be between 10 and 90 seconds.");

  async function createChallenge({ purpose, accountId = null }) {
    if (!PURPOSES.has(purpose)) throw fail("INVALID_PURPOSE", "The face authentication purpose is invalid.");
    const now = clock();
    const challenge = {
      id: randomUUID(),
      nonce: randomBytes(32).toString("base64url"),
      purpose,
      accountId,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + challengeTtlMs).toISOString()
    };
    await repository.createChallenge(challenge);
    return Object.freeze({ challengeId: challenge.id, nonce: challenge.nonce, expiresAt: challenge.expiresAt });
  }

  return Object.freeze({
    async beginEnrollment({ accountId, recentlyAuthenticated, consent } = {}) {
      if (typeof accountId !== "string" || !accountId) throw fail("AUTHENTICATION_REQUIRED", "A signed-in Barkalmo account is required.");
      if (recentlyAuthenticated !== true) throw fail("RECENT_AUTHENTICATION_REQUIRED", "Re-authenticate before registering face sign-in.");
      if (consent !== true) throw fail("BIOMETRIC_CONSENT_REQUIRED", "Explicit biometric consent is required.");
      return createChallenge({ purpose: "face-enrollment", accountId });
    },

    async completeEnrollment({ accountId, challengeId, capture, consent } = {}) {
      if (typeof accountId !== "string" || !accountId || typeof challengeId !== "string" || !challengeId) throw fail("INVALID_REQUEST", "The enrollment request is invalid.");
      if (consent !== true) throw fail("BIOMETRIC_CONSENT_REQUIRED", "Explicit biometric consent is required.");
      validateCapture(capture);
      const challenge = await repository.consumeChallenge({ challengeId, purpose: "face-enrollment", accountId, now: new Date(clock()).toISOString() });
      if (!challenge || challenge.accountId !== accountId || challenge.purpose !== "face-enrollment") throw fail("CHALLENGE_INVALID", "The face enrollment challenge is invalid or expired.");
      const result = await recognitionProvider.enroll({ accountId, capture, nonce: challenge.nonce, challengeId });
      validateProviderResult(result, { requireTemplate: true });
      await repository.storeCredential({
        accountId,
        templateRef: result.templateRef,
        providerId: result.providerId || "configured-recognition-provider",
        enrolledAt: new Date(clock()).toISOString(),
        consentVersion: "face-sign-in-v1"
      });
      return Object.freeze({ enrolled: true });
    },

    async beginSignIn() {
      // No account identifier is accepted here, preventing account enumeration.
      return createChallenge({ purpose: "face-sign-in" });
    },

    async completeSignIn({ challengeId, capture } = {}) {
      if (typeof challengeId !== "string" || !challengeId) throw fail("INVALID_REQUEST", "The face sign-in request is invalid.");
      validateCapture(capture);
      const challenge = await repository.consumeChallenge({ challengeId, purpose: "face-sign-in", accountId: null, now: new Date(clock()).toISOString() });
      if (!challenge || challenge.purpose !== "face-sign-in" || challenge.accountId !== null) throw fail("CHALLENGE_INVALID", "The face sign-in challenge is invalid or expired.");
      const match = await recognitionProvider.match({ capture, nonce: challenge.nonce, challengeId });
      validateProviderResult(match);
      const active = await repository.hasActiveCredential({ accountId: match.accountId });
      if (!active) throw fail("FACE_VERIFICATION_FAILED", "Face verification could not be completed.");
      const issued = await sessionIssuer.issueOneTimeCode({
        accountId: match.accountId,
        challengeId,
        nonce: challenge.nonce,
        expiresAt: new Date(clock() + assertionTtlMs).toISOString()
      });
      if (!issued || typeof issued.code !== "string" || !issued.code || issued.code.length > 2048) {
        throw fail("SESSION_ISSUANCE_FAILED", "The central account session could not be issued.");
      }
      return Object.freeze({ code: issued.code, expiresInSeconds: Math.floor(assertionTtlMs / 1000) });
    },

    async revoke({ accountId, recentlyAuthenticated } = {}) {
      if (typeof accountId !== "string" || !accountId) throw fail("AUTHENTICATION_REQUIRED", "A signed-in Barkalmo account is required.");
      if (recentlyAuthenticated !== true) throw fail("RECENT_AUTHENTICATION_REQUIRED", "Re-authenticate before removing face sign-in.");
      await repository.revokeCredential({ accountId, revokedAt: new Date(clock()).toISOString() });
      return Object.freeze({ revoked: true });
    }
  });
}
