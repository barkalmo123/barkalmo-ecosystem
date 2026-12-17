import { randomUUID } from "node:crypto";
/**
 * Subscription lifecycle domain service. Storage and payment execution are injected.
 * Platform subscriptions are separate from merchant customer-payment flows.
 */
const isRecord = v => v !== null && typeof v === "object" && !Array.isArray(v);
const STATES = new Set(["pending","active","past_due","grace","suspended","cancelled","expired"]);
const INTERVALS = new Set(["month","year"]);
const fail = message => { throw new TypeError(message); };

function validDate(value, field) {
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) fail(field + " must be a valid date.");
  return d.toISOString();
}
function addInterval(iso, interval) {
  const d = new Date(iso);
  if (interval === "year") d.setUTCFullYear(d.getUTCFullYear()+1);
  else d.setUTCMonth(d.getUTCMonth()+1);
  return d.toISOString();
}
function publicSubscription(s) {
  const { accountId, ...safe } = s;
  return Object.freeze({...safe});
}

export function createSubscriptionService({ repository, planResolver, paymentAdapter, clock = () => new Date() } = {}) {
  if (!repository || !planResolver || !paymentAdapter) fail("repository, planResolver and paymentAdapter are required.");
  for (const method of ["create","getForAccount","updateForAccount","listForAccount"]) {
    if (typeof repository[method] !== "function") fail("repository." + method + " is required.");
  }
  if (typeof planResolver.resolve !== "function") fail("planResolver.resolve is required.");
  if (typeof paymentAdapter.createCheckout !== "function") fail("paymentAdapter.createCheckout is required.");

  async function getOwned(accountId, subscriptionId) {
    if (!accountId || !subscriptionId) fail("accountId and subscriptionId are required.");
    const s = await repository.getForAccount({accountId, subscriptionId});
    if (!s) return null;
    if (s.accountId !== accountId) return null;
    return s;
  }
  return Object.freeze({
    async start({accountId, planId, interval, idempotencyKey, saveCardForRenewal = false, renewalConsentVersion = null}) {
      if (!accountId || !planId || !INTERVALS.has(interval) || !idempotencyKey || typeof saveCardForRenewal !== "boolean" || (saveCardForRenewal && renewalConsentVersion !== "barkalmo-ai-recurring-v1")) fail("accountId, planId, valid interval, idempotencyKey and valid renewal consent are required.");
      const plan = await planResolver.resolve({planId, interval});
      if (!isRecord(plan) || plan.id !== planId || !isRecord(plan.products)) fail("A trusted, entitlement-compatible plan is required.");
      const now = clock().toISOString();
      const record = {
        id: randomUUID(),
        accountId, planId, interval, status: "pending",
        currentPeriodStart: now, currentPeriodEnd: addInterval(now, interval),
        graceEndsAt: null, cancelAtPeriodEnd: false, cancelledAt: null,
        paymentReference: null, version: 1, createdAt: now, updatedAt: now
      };
      const saved = await repository.create({subscription: record, idempotencyKey});
      const checkout = await paymentAdapter.createCheckout({
        purpose: "barkalmo_subscription",
        accountId, subscriptionId: saved.id, planId, interval,
        idempotencyKey, saveCardForRenewal, renewalConsentVersion
      });
      return Object.freeze({subscription: publicSubscription(saved), checkout});
    },
    async changePlan({accountId, subscriptionId, planId, interval, effectiveAt = "period_end"}) {
      const current = await getOwned(accountId, subscriptionId);
      if (!current) return null;
      if (!["active","past_due","grace"].includes(current.status)) fail("Only active or recovering subscriptions can change plan.");
      if (!INTERVALS.has(interval) || !planId || !["now","period_end"].includes(effectiveAt)) fail("Invalid plan change.");
      const nextPlan = await planResolver.resolve({planId, interval});
      if (!isRecord(nextPlan) || nextPlan.id !== planId || !isRecord(nextPlan.products)) fail("A trusted, entitlement-compatible plan is required.");
      const updated = await repository.updateForAccount({
        accountId, subscriptionId, expectedVersion: current.version,
        patch: { pendingChange: {planId, interval, effectiveAt}, updatedAt: clock().toISOString() }
      });
      return updated ? publicSubscription(updated) : null;
    },
    async applyVerifiedPayment({accountId, subscriptionId, providerReference, paidAt}) {
      const current = await getOwned(accountId, subscriptionId);
      if (!current) return null;
      if (!providerReference) fail("A verified provider reference is required.");
      const at = validDate(paidAt, "paidAt");
      const plan = await planResolver.resolve({planId: current.planId, interval: current.interval});
      if (!isRecord(plan) || plan.id !== current.planId || !isRecord(plan.products)) fail("Trusted plan resolution failed.");
      if (current.paymentReference === providerReference && current.status === "active") return publicSubscription(current);
      const updated = await repository.updateForAccount({
        accountId, subscriptionId, expectedVersion: current.version,
        patch: {
          status: "active", paymentReference: providerReference,
          currentPeriodStart: at, currentPeriodEnd: addInterval(at, current.interval),
          graceEndsAt: null, updatedAt: clock().toISOString()
        }
      });
      return updated ? publicSubscription(updated) : null;
    },
    async markPastDue({accountId, subscriptionId, graceEndsAt}) {
      const current = await getOwned(accountId, subscriptionId);
      if (!current) return null;
      if (current.status !== "active") fail("Only active subscriptions can become past_due.");
      const updated = await repository.updateForAccount({
        accountId, subscriptionId, expectedVersion: current.version,
        patch: {status:"past_due", graceEndsAt:validDate(graceEndsAt,"graceEndsAt"), updatedAt:clock().toISOString()}
      });
      return updated ? publicSubscription(updated) : null;
    },
    async suspendAfterGrace({accountId, subscriptionId, now = clock().toISOString()}) {
      const current = await getOwned(accountId, subscriptionId);
      if (!current) return null;
      if (!["past_due","grace"].includes(current.status) || !current.graceEndsAt || new Date(now) < new Date(current.graceEndsAt)) {
        fail("Subscription is not eligible for grace-expiry suspension.");
      }
      const updated = await repository.updateForAccount({
        accountId, subscriptionId, expectedVersion: current.version,
        patch: {status:"suspended", updatedAt:clock().toISOString()}
      });
      return updated ? publicSubscription(updated) : null;
    },
    async cancel({accountId, subscriptionId, atPeriodEnd = true}) {
      const current = await getOwned(accountId, subscriptionId);
      if (!current) return null;
      if (!["active","past_due","grace","pending"].includes(current.status)) fail("Subscription cannot be cancelled from its current state.");
      const patch = atPeriodEnd
        ? {cancelAtPeriodEnd:true, updatedAt:clock().toISOString()}
        : {status:"cancelled",cancelAtPeriodEnd:false,cancelledAt:clock().toISOString(),updatedAt:clock().toISOString()};
      const updated = await repository.updateForAccount({accountId,subscriptionId,expectedVersion:current.version,patch});
      return updated ? publicSubscription(updated) : null;
    },
    async get({accountId, subscriptionId}) {
      const s = await getOwned(accountId, subscriptionId);
      return s ? publicSubscription(s) : null;
    },
    async list({accountId, limit = 20}) {
      if (!accountId || !Number.isSafeInteger(limit) || limit < 1 || limit > 100) fail("A valid accountId and limit (1..100) are required.");
      const items = await repository.listForAccount({accountId,limit});
      return items.map(publicSubscription);
    }
  });
}

export const subscriptionStates = Object.freeze([...STATES]);
