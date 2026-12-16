/**
 * Idempotent, multi-instance-safe subscription period enforcement.
 * This worker does not charge cards or call payment providers.
 */
export function createPostgresSubscriptionLifecycleWorker({pool,clock=()=>new Date(),batchSize=100}={}) {
 if(!pool||typeof pool.query!=="function")throw new TypeError("A PostgreSQL pool is required.");
 if(!Number.isInteger(batchSize)||batchSize<1||batchSize>500)throw new TypeError("batchSize must be between 1 and 500.");
 return Object.freeze({
  async runOnce() {
   const now=clock();
   if(!(now instanceof Date)||!Number.isFinite(now.getTime()))throw new TypeError("clock must return a valid Date.");
   const result=await pool.query(`
    with due as (
     select subscription_id
     from ai_billing_private.account_subscriptions
     where
       (status='active' and current_period_end <= $1)
       or (status in ('past_due','grace') and grace_ends_at is not null and grace_ends_at <= $1)
     order by least(current_period_end,coalesce(grace_ends_at,current_period_end)),subscription_id
     for update skip locked
     limit $2
    )
    update ai_billing_private.account_subscriptions s
    set status=case
       when s.status='active' and s.cancel_at_period_end then 'cancelled'
       when s.status='active' then 'expired'
       else 'suspended'
      end,
      cancelled_at=case when s.status='active' and s.cancel_at_period_end then $1 else s.cancelled_at end,
      cancel_at_period_end=false,
      version=s.version+1,
      updated_at=$1
    from due
    where s.subscription_id=due.subscription_id
    returning s.subscription_id,s.status
   `,[now.toISOString(),batchSize]);
   const rows=result.rows||[];
   return Object.freeze({
    processed:rows.length,
    cancelled:rows.filter(r=>r.status==="cancelled").length,
    expired:rows.filter(r=>r.status==="expired").length,
    suspended:rows.filter(r=>r.status==="suspended").length
   });
  }
 });
}
