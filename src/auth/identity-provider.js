/**
 * Provider-neutral identity adapter.
 *
 * This module defines the browser-facing contract only. It does not implement
 * OAuth/OIDC redirects, token exchange, signature verification, or persistence.
 * A production adapter must delegate protocol security to a trusted backend or
 * a vetted OIDC client and must never accept unverified identity claims.
 */

const REQUIRED_METHODS = ["getSession", "signIn", "signOut"];

export function createIdentityProvider(adapter) {
  if (!adapter || typeof adapter !== "object") {
    throw new TypeError("An identity provider adapter is required.");
  }

  for (const method of REQUIRED_METHODS) {
    if (typeof adapter[method] !== "function") {
      throw new TypeError(`Identity provider must implement ${method}().`);
    }
  }

  return Object.freeze({
    getSession: (...args) => adapter.getSession(...args),
    signIn: (...args) => adapter.signIn(...args),
    signOut: (...args) => adapter.signOut(...args),
  });
}

/**
 * Explicit unavailable adapter for deployments that have not configured
 * identity yet. It fails closed instead of pretending a user is authenticated.
 */
export const unavailableIdentityProvider = createIdentityProvider({
  async getSession() {
    return null;
  },
  async signIn() {
    throw new Error("Identity provider is not configured.");
  },
  async signOut() {
    return null;
  },
});
