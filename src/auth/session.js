/**
 * Normalize the minimum session envelope shared across ecosystem clients.
 * The envelope is metadata, not proof of authentication. The server must
 * validate the original access token and enforce issuer/audience/expiry.
 */

const REQUIRED_NON_EMPTY = ["subject", "issuer", "audience"];

export function normalizeSession(input, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Session must be an object.");
  }

  for (const key of REQUIRED_NON_EMPTY) {
    if (typeof input[key] !== "string" || input[key].trim() === "") {
      throw new TypeError(`Session ${key} is required.`);
    }
  }

  if (!Number.isInteger(input.expiresAt) || input.expiresAt <= nowSeconds) {
    throw new Error("Session is expired or has an invalid expiry.");
  }

  if (input.issuedAt !== undefined &&
      (!Number.isInteger(input.issuedAt) || input.issuedAt > nowSeconds + 60)) {
    throw new Error("Session issuedAt is invalid.");
  }

  return Object.freeze({
    subject: input.subject,
    issuer: input.issuer,
    audience: input.audience,
    expiresAt: input.expiresAt,
    ...(Number.isInteger(input.issuedAt) ? { issuedAt: input.issuedAt } : {}),
    ...(typeof input.displayName === "string" ? { displayName: input.displayName } : {}),
    ...(Array.isArray(input.roles) ? { roles: [...new Set(input.roles.filter(
      role => typeof role === "string" && role.trim() !== ""
    ))] } : { roles: [] }),
  });
}

export function isSessionExpired(session, nowSeconds = Math.floor(Date.now() / 1000)) {
  return !session || !Number.isInteger(session.expiresAt) || session.expiresAt <= nowSeconds;
}
