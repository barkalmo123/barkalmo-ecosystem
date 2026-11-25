/**
 * Shared account lifecycle domain service.
 *
 * Credentials, verification challenges and OAuth/OIDC protocol flows belong
 * to the approved identity provider. This service only accepts identity
 * assertions already verified by a trusted server-side adapter.
 */
const nonEmpty = value => typeof value === "string" && value.trim().length > 0;
const safeText = (value, max) => typeof value === "string" && value.trim().length <= max;
const fail = (code, message) => Object.assign(new Error(message), { code });

function requireVerifiedIdentity(identity) {
  if (!identity || identity.verified !== true ||
      !nonEmpty(identity.issuer) || !nonEmpty(identity.providerSubject)) {
    throw fail("VERIFIED_IDENTITY_REQUIRED", "A verified external identity is required.");
  }
}

function requireAccountId(value) {
  if (!nonEmpty(value)) throw fail("ACCOUNT_REQUIRED", "An authenticated Barkalmo account is required.");
}

export function createAccountLifecycleService({
  accountRepository,
  sessionRepository,
  audit = async () => {},
  clock = () => new Date()
}) {
  const requiredAccountMethods = [
    "createOrGetByExternalIdentity", "getAccount", "updateProfile",
    "linkExternalIdentity", "countActiveIdentities"
  ];
  if (!accountRepository || requiredAccountMethods.some(name => typeof accountRepository[name] !== "function")) {
    throw new TypeError("Account repository does not implement the lifecycle contract.");
  }
  if (!sessionRepository || typeof sessionRepository.revoke !== "function" ||
      typeof sessionRepository.revokeAllForAccount !== "function") {
    throw new TypeError("Session repository does not implement revocation.");
  }

  return Object.freeze({
    async register({ verifiedIdentity, profile = {} }) {
      requireVerifiedIdentity(verifiedIdentity);
      if (profile.displayName !== undefined &&
          (!safeText(profile.displayName, 120) || !profile.displayName.trim())) {
        throw fail("INVALID_PROFILE", "Display name must be 1–120 characters.");
      }
      const result = await accountRepository.createOrGetByExternalIdentity({
        issuer: verifiedIdentity.issuer,
        providerSubject: verifiedIdentity.providerSubject,
        displayName: profile.displayName?.trim() || null,
        verifiedEmail: verifiedIdentity.emailVerified === true && nonEmpty(verifiedIdentity.email)
          ? verifiedIdentity.email.trim().toLowerCase()
          : null,
        createdAt: clock().toISOString()
      });
      if (!result || !nonEmpty(result.accountId)) throw fail("ACCOUNT_CREATE_FAILED", "Account could not be created.");
      await audit({
        eventType: "account.registered_or_reused",
        accountId: result.accountId,
        identityIssuer: verifiedIdentity.issuer
      });
      return Object.freeze({ accountId: result.accountId, created: result.created === true });
    },

    async getProfile({ accountId }) {
      requireAccountId(accountId);
      const account = await accountRepository.getAccount(accountId);
      if (!account || account.status !== "active") throw fail("ACCOUNT_UNAVAILABLE", "Account is unavailable.");
      return Object.freeze({
        accountId: account.accountId,
        displayName: account.displayName ?? null,
        status: account.status,
        createdAt: account.createdAt
      });
    },

    async updateProfile({ accountId, displayName }) {
      requireAccountId(accountId);
      if (!safeText(displayName, 120) || !displayName.trim()) {
        throw fail("INVALID_PROFILE", "Display name must be 1–120 characters.");
      }
      const account = await accountRepository.getAccount(accountId);
      if (!account || account.status !== "active") throw fail("ACCOUNT_UNAVAILABLE", "Account is unavailable.");
      const updated = await accountRepository.updateProfile({
        accountId,
        displayName: displayName.trim(),
        updatedAt: clock().toISOString()
      });
      if (!updated) throw fail("PROFILE_UPDATE_FAILED", "Profile could not be updated.");
      await audit({ eventType: "account.profile_updated", accountId });
      return Object.freeze({ accountId, displayName: updated.displayName });
    },

    async linkIdentity({ accountId, recentAuthentication, verifiedIdentity }) {
      requireAccountId(accountId);
      if (recentAuthentication !== true) {
        throw fail("RECENT_AUTHENTICATION_REQUIRED", "Re-authenticate before linking another sign-in method.");
      }
      requireVerifiedIdentity(verifiedIdentity);
      const account = await accountRepository.getAccount(accountId);
      if (!account || account.status !== "active") throw fail("ACCOUNT_UNAVAILABLE", "Account is unavailable.");
      const linked = await accountRepository.linkExternalIdentity({
        accountId,
        issuer: verifiedIdentity.issuer,
        providerSubject: verifiedIdentity.providerSubject,
        linkedAt: clock().toISOString()
      });
      if (!linked || linked.linked !== true) {
        throw fail("IDENTITY_ALREADY_LINKED", "This sign-in identity cannot be linked to this account.");
      }
      await audit({
        eventType: "account.identity_linked",
        accountId,
        identityIssuer: verifiedIdentity.issuer
      });
      return Object.freeze({ linked: true });
    },

    async revokeSession({ accountId, sessionId }) {
      requireAccountId(accountId);
      if (!nonEmpty(sessionId)) throw fail("SESSION_REQUIRED", "A session ID is required.");
      const revoked = await sessionRepository.revoke({ accountId, sessionId, revokedAt: clock().toISOString() });
      if (revoked !== true) throw fail("SESSION_NOT_FOUND", "Session was not found for this account.");
      await audit({ eventType: "account.session_revoked", accountId });
      return Object.freeze({ revoked: true });
    },

    async revokeAllSessions({ accountId, recentAuthentication }) {
      requireAccountId(accountId);
      if (recentAuthentication !== true) {
        throw fail("RECENT_AUTHENTICATION_REQUIRED", "Re-authenticate before revoking all sessions.");
      }
      const account = await accountRepository.getAccount(accountId);
      if (!account || account.status !== "active") throw fail("ACCOUNT_UNAVAILABLE", "Account is unavailable.");
      const count = await sessionRepository.revokeAllForAccount({
        accountId,
        revokedAt: clock().toISOString()
      });
      await audit({ eventType: "account.all_sessions_revoked", accountId, count });
      return Object.freeze({ revokedCount: Number.isInteger(count) && count >= 0 ? count : 0 });
    }
  });
}
