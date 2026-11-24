/**
 * Shared entitlement decision engine.
 *
 * This module is policy logic only. The caller must load the account's current
 * plan and usage from trusted server-side sources and atomically reserve usage
 * before performing a metered operation. Never accept plan, usage or role data
 * supplied by the browser as authoritative.
 */
const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);

export function evaluateEntitlement({ plan, productId, feature, usage = {}, requestedUnits = 1 }) {
  if (!isRecord(plan) || typeof productId !== "string" || !productId ||
      typeof feature !== "string" || !feature) {
    throw new TypeError("A plan, productId and feature are required.");
  }
  if (!Number.isSafeInteger(requestedUnits) || requestedUnits < 1) {
    throw new TypeError("requestedUnits must be a positive safe integer.");
  }

  const product = plan.products?.[productId];
  const featureAllowed = product?.features?.includes(feature) === true;
  if (!featureAllowed) {
    return Object.freeze({ allowed: false, reason: "FEATURE_NOT_INCLUDED", limit: 0, used: 0, remaining: 0 });
  }

  const limit = product?.quotas?.[feature];
  if (limit !== null && (!Number.isSafeInteger(limit) || limit < 0)) {
    throw new TypeError("Quota must be a non-negative integer or null for unlimited.");
  }

  const used = usage[productId]?.[feature] ?? 0;
  if (!Number.isSafeInteger(used) || used < 0) {
    throw new TypeError("Usage must be a non-negative safe integer.");
  }

  if (limit === null) {
    return Object.freeze({ allowed: true, reason: "UNLIMITED", limit: null, used, remaining: null });
  }

  const remaining = Math.max(0, limit - used);
  const allowed = requestedUnits <= remaining;
  return Object.freeze({
    allowed,
    reason: allowed ? "WITHIN_QUOTA" : "QUOTA_EXCEEDED",
    limit,
    used,
    remaining
  });
}

export function summarizeEntitlements({ plan, usage = {} }) {
  if (!isRecord(plan)) throw new TypeError("A plan is required.");
  const summary = [];
  for (const [productId, product] of Object.entries(plan.products ?? {})) {
    for (const feature of product.features ?? []) {
      const limit = product.quotas?.[feature];
      const used = usage[productId]?.[feature] ?? 0;
      summary.push(Object.freeze({
        productId,
        feature,
        limit: limit ?? null,
        used,
        remaining: limit === null || limit === undefined ? null : Math.max(0, limit - used)
      }));
    }
  }
  return summary;
}
