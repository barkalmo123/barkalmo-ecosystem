/**
 * Resolve a trusted effective plan from subscription state.
 * This is a policy adapter for usage metering and product feature checks;
 * it does not persist data or trust browser-supplied plan/status/usage.
 */
import { evaluateEntitlement, summarizeEntitlements } from "./entitlements.js";

const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
const fail = message => { throw new TypeError(message); };

function validPlan(plan, expectedId) {
  return record(plan) && plan.id === expectedId && record(plan.products);
}

export function createEffectiveEntitlementService({
  subscriptionRepository,
  planResolver,
  usageResolver,
  clock = () => new Date(),
  allowGraceAccess = false
} = {}) {
  if (!subscriptionRepository || typeof subscriptionRepository.getCurrentForAccount !== "function") {
    fail("subscriptionRepository.getCurrentForAccount is required.");
  }
  if (!planResolver || typeof planResolver.resolve !== "function" ||
      typeof planResolver.resolveFree !== "function") {
    fail("Trusted planResolver.resolve and resolveFree methods are required.");
  }
  if (!usageResolver || typeof usageResolver.getUsage !== "function" || typeof usageResolver.getUsageSummary !== "function") {
    fail("usageResolver.getUsage and getUsageSummary are required.");
  }
  if (typeof allowGraceAccess !== "boolean") fail("allowGraceAccess must be boolean.");

  async function effective({accountId}) {
    if (typeof accountId !== "string" || !accountId.trim()) fail("accountId is required.");
    const now = clock();
    if (!(now instanceof Date) || !Number.isFinite(now.getTime())) fail("clock must return a valid Date.");
    const subscription = await subscriptionRepository.getCurrentForAccount({accountId});
    let plan, status = "active", source = "free", subscriptionStatus = subscription?.status ?? null;

    const periodStart = subscription?.currentPeriodStart ? new Date(subscription.currentPeriodStart) : null;
    const periodEnd = subscription?.currentPeriodEnd ? new Date(subscription.currentPeriodEnd) : null;
    const graceEnd = subscription?.graceEndsAt ? new Date(subscription.graceEndsAt) : null;
    const periodValid = periodStart && periodEnd &&
      Number.isFinite(periodStart.getTime()) && Number.isFinite(periodEnd.getTime()) &&
      now >= periodStart && now < periodEnd;
    const graceValid = graceEnd && Number.isFinite(graceEnd.getTime()) && now < graceEnd;
    const started = periodStart && Number.isFinite(periodStart.getTime()) && now >= periodStart;
    const paidActive = subscription?.status === "active" && periodValid;
    // Grace may extend beyond the paid period end, but never before period start.
    const paidGrace = allowGraceAccess &&
      ["past_due","grace"].includes(subscription?.status) && graceValid && started;

    if (paidActive || paidGrace) {
      plan = await planResolver.resolve({planId:subscription.planId, interval:subscription.interval});
      if (!validPlan(plan, subscription.planId)) fail("Trusted paid plan resolution failed.");
      source = "subscription";
      status = "active";
    } else {
      plan = await planResolver.resolveFree();
      if (!record(plan) || !record(plan.products) || typeof plan.id !== "string") {
        fail("Trusted Free plan resolution failed.");
      }
    }
    return Object.freeze({
      status, plan, version: subscription?.version ?? null,
      source, subscriptionStatus,
      graceAccess: paidGrace
    });
  }

  return Object.freeze({
    async getEffectivePlan({accountId, productId}) {
      if (typeof productId !== "string" || !productId.trim()) fail("productId is required.");
      const resolved = await effective({accountId});
      return Object.freeze({
        status: resolved.status, plan: resolved.plan, version: resolved.version,
        source: resolved.source, subscriptionStatus: resolved.subscriptionStatus,
        graceAccess: resolved.graceAccess
      });
    },
    async authorizeFeature({accountId, productId, feature, requestedUnits = 1}) {
      const resolved = await effective({accountId});
      const usage = await usageResolver.getUsage({accountId, productId, feature});
      const decision = evaluateEntitlement({
        plan:resolved.plan, productId, feature,
        usage: usage ?? {}, requestedUnits
      });
      return Object.freeze({
        ...decision, planId:resolved.plan.id,
        source:resolved.source, subscriptionStatus:resolved.subscriptionStatus,
        graceAccess:resolved.graceAccess
      });
    },
    async summary({accountId}) {
      const resolved = await effective({accountId});
      const usage = await usageResolver.getUsageSummary({accountId});
      return Object.freeze({
        planId:resolved.plan.id, source:resolved.source,
        subscriptionStatus:resolved.subscriptionStatus,
        graceAccess:resolved.graceAccess,
        entitlements:summarizeEntitlements({plan:resolved.plan,usage:usage ?? {}})
      });
    }
  });
}
