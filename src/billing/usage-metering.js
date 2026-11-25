/**
 * Durable usage metering orchestration boundary.
 *
 * This service deliberately delegates quota enforcement to an atomic,
 * persistent repository operation. It never trusts browser-supplied plan or
 * usage values and does not implement storage or payment collection.
 */
const nonEmpty = value => typeof value === "string" && value.trim().length > 0;
const fail = (code, message) => Object.assign(new Error(message), { code });

export function createUsageMeteringService({
  entitlementRepository,
  reservationRepository,
  clock = () => new Date()
}) {
  if (!entitlementRepository || typeof entitlementRepository.getEffectivePlan !== "function") {
    throw new TypeError("An effective-plan repository is required.");
  }
  if (!reservationRepository ||
      typeof reservationRepository.reserveAtomically !== "function" ||
      typeof reservationRepository.commit !== "function" ||
      typeof reservationRepository.release !== "function") {
    throw new TypeError("A durable atomic reservation repository is required.");
  }

  return Object.freeze({
    async reserve({ accountId, productId, feature, units = 1, idempotencyKey }) {
      if (![accountId, productId, feature, idempotencyKey].every(nonEmpty)) {
        throw fail("INVALID_METERING_REQUEST", "Account, product, feature and idempotency key are required.");
      }
      if (!Number.isSafeInteger(units) || units < 1) {
        throw fail("INVALID_METERING_REQUEST", "Units must be a positive safe integer.");
      }

      const plan = await entitlementRepository.getEffectivePlan({ accountId, productId });
      if (!plan || plan.status !== "active" || !plan.plan) {
        throw fail("ENTITLEMENT_UNAVAILABLE", "An active entitlement could not be established.");
      }

      const result = await reservationRepository.reserveAtomically({
        accountId,
        productId,
        feature,
        units,
        plan: plan.plan,
        planVersion: plan.version ?? null,
        idempotencyKey,
        requestedAt: clock().toISOString()
      });

      if (!result || typeof result !== "object") {
        throw fail("METERING_UNAVAILABLE", "Usage could not be reserved.");
      }
      if (result.status === "quota_exceeded") {
        return Object.freeze({
          allowed: false,
          reason: "QUOTA_EXCEEDED",
          limit: result.limit,
          used: result.used,
          remaining: result.remaining
        });
      }
      if (result.status === "feature_not_included") {
        return Object.freeze({ allowed: false, reason: "FEATURE_NOT_INCLUDED" });
      }
      if (!["reserved", "replayed"].includes(result.status) || !nonEmpty(result.reservationId)) {
        throw fail("METERING_UNAVAILABLE", "The usage reservation could not be confirmed.");
      }
      return Object.freeze({
        allowed: true,
        replayed: result.status === "replayed",
        reservationId: result.reservationId,
        expiresAt: result.expiresAt ?? null
      });
    },

    async commit({ accountId, reservationId, outcomeId }) {
      if (![accountId, reservationId, outcomeId].every(nonEmpty)) {
        throw fail("INVALID_METERING_REQUEST", "Account, reservation and outcome IDs are required.");
      }
      const result = await reservationRepository.commit({
        accountId, reservationId, outcomeId, committedAt: clock().toISOString()
      });
      if (result !== true) throw fail("RESERVATION_NOT_COMMITTABLE", "The usage reservation could not be committed.");
      return Object.freeze({ committed: true });
    },

    async release({ accountId, reservationId, reason }) {
      if (![accountId, reservationId].every(nonEmpty)) {
        throw fail("INVALID_METERING_REQUEST", "Account and reservation IDs are required.");
      }
      const result = await reservationRepository.release({
        accountId,
        reservationId,
        reason: nonEmpty(reason) ? reason.trim().slice(0, 160) : "operation_cancelled",
        releasedAt: clock().toISOString()
      });
      if (result !== true) throw fail("RESERVATION_NOT_RELEASABLE", "The usage reservation could not be released.");
      return Object.freeze({ released: true });
    }
  });
}
