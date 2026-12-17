/**
 * Read-only, privacy-safe operational counters for Barkalmo AI billing.
 * This module deliberately returns aggregate counts only; never references,
 * account identifiers, email addresses, card metadata, or provider payloads.
 */
const boundedInteger = (value, fallback, min, max, name) => {
  const parsed = value === undefined ? fallback : value;
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new TypeError(name + " must be between " + min + " and " + max + ".");
  }
  return parsed;
};

export function createAiBillingOperationalHealth({
  pool,
  clock = () => new Date(),
  staleAfterMs = 5 * 60 * 1000,
  batchAgeMs = 24 * 60 * 60 * 1000
} = {}) {
  if (!pool || typeof pool.query !== "function") {
    throw new TypeError("A trusted PostgreSQL pool is required.");
  }
  boundedInteger(staleAfterMs, 5 * 60 * 1000, 60_000, 86_400_000, "staleAfterMs");
  boundedInteger(batchAgeMs, 24 * 60 * 60 * 1000, 60_000, 30 * 86_400_000, "batchAgeMs");

  return Object.freeze({
    async snapshot() {
      const now = clock();
      if (!(now instanceof Date) || !Number.isFinite(now.getTime())) {
        throw new TypeError("clock must return a valid Date.");
      }
      const staleBefore = new Date(now.getTime() - staleAfterMs).toISOString();
      const oldBefore = new Date(now.getTime() - batchAgeMs).toISOString();
      const [checkouts, webhooks, subscriptions] = await Promise.all([
        pool.query(`
          select
            count(*) filter (where status in ('initializing','initialized') and updated_at <= $1::timestamptz)::int as stale,
            count(*) filter (where status='initializing')::int as initializing,
            count(*) filter (where status='initialized')::int as initialized,
            count(*) filter (where status='paid')::int as paid_unarchived
          from ai_billing_private.subscription_checkouts
        `, [staleBefore]),
        pool.query(`
          select
            count(*) filter (where status='failed')::int as failed,
            count(*) filter (where status='received')::int as received,
            count(*) filter (where status='processing' and locked_at <= $1::timestamptz)::int as stale_locks,
            count(*) filter (where status in ('received','failed') and next_attempt_at <= now() and attempts < 8)::int as retry_due,
            count(*) filter (where status='failed' and attempts >= 8)::int as exhausted
          from ai_billing_private.webhook_inbox
          where scope='barkalmo_subscription'
        `, [staleBefore]),
        pool.query(`
          select
            count(*) filter (where status='past_due')::int as past_due,
            count(*) filter (where status='grace')::int as grace,
            count(*) filter (where status='suspended')::int as suspended,
            count(*) filter (where status in ('active','past_due','grace') and updated_at <= $1::timestamptz)::int as unchanged_24h
          from ai_billing_private.account_subscriptions
        `, [oldBefore])
      ]);
      const c = checkouts.rows?.[0] || {};
      const w = webhooks.rows?.[0] || {};
      const s = subscriptions.rows?.[0] || {};
      const count = value => Number.isSafeInteger(Number(value)) && Number(value) >= 0 ? Number(value) : 0;
      const result = {
        generatedAt: now.toISOString(),
        thresholds: { staleAfterMs, batchAgeMs },
        checkouts: {
          stale: count(c.stale), initializing: count(c.initializing),
          initialized: count(c.initialized), paidUnarchived: count(c.paid_unarchived)
        },
        webhooks: {
          failed: count(w.failed), received: count(w.received),
          staleLocks: count(w.stale_locks), retryDue: count(w.retry_due),
          exhausted: count(w.exhausted)
        },
        subscriptions: {
          pastDue: count(s.past_due), grace: count(s.grace),
          suspended: count(s.suspended), unchanged24h: count(s.unchanged_24h)
        }
      };
      const attention = [];
      if (result.checkouts.stale) attention.push("STALE_CHECKOUTS");
      if (result.webhooks.retryDue || result.webhooks.staleLocks) attention.push("WEBHOOK_RECOVERY_DUE");
      if (result.webhooks.exhausted) attention.push("WEBHOOK_RETRIES_EXHAUSTED");
      if (result.subscriptions.pastDue || result.subscriptions.grace) attention.push("SUBSCRIPTIONS_NEED_PAYMENT");
      return Object.freeze({ ...result, status: attention.length ? "attention_required" : "healthy", attention: Object.freeze(attention) });
    }
  });
}
