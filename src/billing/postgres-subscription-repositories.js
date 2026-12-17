import { randomUUID, createHash } from "node:crypto";

const required = (v, name) => { if (typeof v !== "string" || !v.trim()) throw new TypeError(name + " is required."); return v; };
const date = v => v instanceof Date ? v.toISOString() : new Date(v).toISOString();
const mapSubscription = r => r && ({
 id:r.subscription_id, accountId:r.account_id, planId:r.plan_id, interval:r.billing_interval,
 status:r.status, currentPeriodStart:date(r.current_period_start), currentPeriodEnd:date(r.current_period_end),
 graceEndsAt:r.grace_ends_at ? date(r.grace_ends_at) : null, cancelAtPeriodEnd:r.cancel_at_period_end,
 cancelledAt:r.cancelled_at ? date(r.cancelled_at) : null, paymentReference:r.payment_reference,
 pendingChange:r.pending_change, version:r.version, createdAt:date(r.created_at), updatedAt:date(r.updated_at)
});

export function createPostgresSubscriptionRepositories({pool}={}) {
 if(!pool || typeof pool.query!=="function" || typeof pool.connect!=="function") throw new TypeError("PostgreSQL pool is required.");
 const subscriptionRepository=Object.freeze({
  async create({subscription,idempotencyKey}) {
   required(subscription?.accountId,"accountId"); required(idempotencyKey,"idempotencyKey");
   const id=subscription.id || randomUUID();
   const q=await pool.query(`insert into ai_billing_private.account_subscriptions
    (subscription_id,account_id,plan_id,billing_interval,status,current_period_start,current_period_end,
     grace_ends_at,cancel_at_period_end,cancelled_at,payment_reference,pending_change,version,idempotency_key)
    values($1::uuid,$2::uuid,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
    on conflict(account_id,idempotency_key) where idempotency_key is not null do update set updated_at=ai_billing_private.account_subscriptions.updated_at
    returning *`,[id,subscription.accountId,subscription.planId,subscription.interval,subscription.status,
      subscription.currentPeriodStart,subscription.currentPeriodEnd,subscription.graceEndsAt,
      Boolean(subscription.cancelAtPeriodEnd),subscription.cancelledAt,subscription.paymentReference,
      subscription.pendingChange||null,subscription.version||1,idempotencyKey]);
   const saved=q.rows[0];
   if(saved.plan_id!==subscription.planId||saved.billing_interval!==subscription.interval) {
    const error=new Error("Subscription idempotency key was reused with different plan details.");error.code="SUBSCRIPTION_IDEMPOTENCY_CONFLICT";throw error;
   }
   return mapSubscription(saved);
  },
  async getForAccount({accountId,subscriptionId}) {
   const q=await pool.query("select * from ai_billing_private.account_subscriptions where account_id=$1::uuid and subscription_id=$2::uuid",[required(accountId,"accountId"),required(subscriptionId,"subscriptionId")]);
   return mapSubscription(q.rows[0]);
  },
  async updateForAccount({accountId,subscriptionId,expectedVersion,patch}) {
   const fields={status:"status",paymentReference:"payment_reference",currentPeriodStart:"current_period_start",currentPeriodEnd:"current_period_end",graceEndsAt:"grace_ends_at",cancelAtPeriodEnd:"cancel_at_period_end",cancelledAt:"cancelled_at",pendingChange:"pending_change"};
   const sets=[],values=[required(accountId,"accountId"),required(subscriptionId,"subscriptionId"),expectedVersion];
   for(const [key,value] of Object.entries(patch||{})){if(!fields[key] || value===undefined)continue;values.push(value);sets.push(fields[key]+"=$"+values.length+(key==="pendingChange"?"::jsonb":""));}
   if(!sets.length)return this.getForAccount({accountId,subscriptionId});
   sets.push("version=version+1","updated_at=now()");
   const q=await pool.query("update ai_billing_private.account_subscriptions set "+sets.join(",")+" where account_id=$1::uuid and subscription_id=$2::uuid and version=$3 returning *",values);
   return mapSubscription(q.rows[0]);
  },
  async listForAccount({accountId,limit=20}) {
   const q=await pool.query("select * from ai_billing_private.account_subscriptions where account_id=$1::uuid order by updated_at desc limit $2",[required(accountId,"accountId"),limit]);
   return q.rows.map(mapSubscription);
  }
 });
 const checkoutRepository=Object.freeze({
  async getByReference({reference}) {
   const q=await pool.query("select * from ai_billing_private.subscription_checkouts where provider_reference=$1",[required(reference,"reference")]);
   const r=q.rows[0];return r&&{reference:r.provider_reference,accountId:r.account_id,subscriptionId:r.subscription_id,planId:r.plan_id,interval:r.billing_interval,amountMinor:Number(r.amount_minor),currency:r.currency,customerEmail:r.customer_email,saveCardForRenewal:r.save_card_for_renewal===true,renewalConsentVersion:r.renewal_consent_version||null,authorizationUrl:r.authorization_url,accessCode:r.access_code,status:r.status,createdAt:date(r.created_at),updatedAt:date(r.updated_at),providerTransactionId:r.provider_transaction_id};
  },
  async listStale({olderThan,limit=25}) {
   const q=await pool.query(`select provider_reference,account_id,subscription_id,plan_id,billing_interval,amount_minor,currency,status,created_at,updated_at,customer_email,save_card_for_renewal,renewal_consent_version
    from ai_billing_private.subscription_checkouts
    where status in ('initializing','initialized') and updated_at <= $1::timestamptz
    order by updated_at asc,provider_reference asc limit $2`,[olderThan,limit]);
   return q.rows.map(r=>({reference:r.provider_reference,accountId:r.account_id,subscriptionId:r.subscription_id,planId:r.plan_id,interval:r.billing_interval,amountMinor:Number(r.amount_minor),currency:r.currency,status:r.status,createdAt:date(r.created_at),updatedAt:date(r.updated_at),customerEmail:r.customer_email,saveCardForRenewal:r.save_card_for_renewal===true,renewalConsentVersion:r.renewal_consent_version||null}));
  },
  async reserve({reference,accountId,subscriptionId,planId,interval,amountMinor,currency,customerEmail,saveCardForRenewal=false,renewalConsentVersion=null}) {
   const client=await pool.connect();
   try {
    await client.query("begin");
    const owner=await client.query("select payment_reference from ai_billing_private.account_subscriptions where account_id=$1::uuid and subscription_id=$2::uuid for update",[accountId,subscriptionId]);
    if(!owner.rowCount)throw Object.assign(new Error("Subscription checkout owner was not found."),{code:"SUBSCRIPTION_CHECKOUT_NOT_FOUND"});
    const current=owner.rows[0].payment_reference;
    if(current) {
     const existing=await client.query("select * from ai_billing_private.subscription_checkouts where provider_reference=$1 for update",[current]);
     const row=existing.rows[0];
     if(row && !["failed","expired"].includes(row.status)) {
      const prior={reference:row.provider_reference,accountId:row.account_id,subscriptionId:row.subscription_id,planId:row.plan_id,interval:row.billing_interval,amountMinor:Number(row.amount_minor),currency:row.currency,customerEmail:row.customer_email,saveCardForRenewal:row.save_card_for_renewal===true,renewalConsentVersion:row.renewal_consent_version||null,authorizationUrl:row.authorization_url,accessCode:row.access_code,status:row.status,createdAt:date(row.created_at),updatedAt:date(row.updated_at),providerTransactionId:row.provider_transaction_id};
      if(prior.accountId!==accountId||prior.subscriptionId!==subscriptionId||prior.planId!==planId||prior.interval!==interval||prior.amountMinor!==amountMinor||prior.currency!==currency||prior.saveCardForRenewal!==saveCardForRenewal||prior.renewalConsentVersion!==(saveCardForRenewal?renewalConsentVersion:null))throw Object.assign(new Error("The existing checkout does not match the trusted subscription quote."),{code:"PAYMENT_REFERENCE_CONFLICT"});
      await client.query("commit");
      return {reserved:false,prior,reference:current};
     }
    }
    await client.query("update ai_billing_private.account_subscriptions set payment_reference=$3,updated_at=now() where account_id=$1::uuid and subscription_id=$2::uuid",[accountId,subscriptionId,reference]);
    await client.query(`insert into ai_billing_private.subscription_checkouts
     (provider_reference,account_id,subscription_id,plan_id,billing_interval,amount_minor,currency,status,customer_email,save_card_for_renewal,renewal_consent_version,renewal_consent_at)
     values($1,$2::uuid,$3::uuid,$4,$5,$6,$7,'initializing',$8,$9,$10,case when $9 then now() else null end)`,
     [reference,accountId,subscriptionId,planId,interval,amountMinor,currency,customerEmail,saveCardForRenewal,saveCardForRenewal?renewalConsentVersion:null]);
    await client.query("commit");
    return {reserved:true,reference};
   } catch(error) {
    try{await client.query("rollback");}catch{}
    throw error;
   } finally {client.release();}
  },
  async markInitializationFailed({reference}) {
   await pool.query("update ai_billing_private.subscription_checkouts set status='failed',updated_at=now() where provider_reference=$1 and status in ('initializing','initialized')",[required(reference,"reference")]);
  },
  async markReconciliationPending({reference}) {
   await pool.query("update ai_billing_private.subscription_checkouts set updated_at=now() where provider_reference=$1 and status in ('initializing','initialized')",[required(reference,"reference")]);
  },
  async recordInitialized(data) {
   const q=await pool.query(`update ai_billing_private.subscription_checkouts set authorization_url=$2,access_code=$3,status='initialized',updated_at=now()
    where provider_reference=$1 and account_id=$4::uuid and subscription_id=$5::uuid and status in ('initializing','initialized') returning provider_reference`,
    [data.reference,data.authorizationUrl,data.accessCode,data.accountId,data.subscriptionId]);
   if(q.rowCount!==1)throw new Error("Checkout reservation could not be finalized.");
  },
  async saveCardAuthorization({authorizationId,accountId,envelope,signatureHash,cardType,last4,expMonth,expYear,bank,countryCode}) {
   const q=await pool.query("insert into ai_billing_private.card_authorizations (authorization_id,account_id,provider,authorization_ciphertext,authorization_iv,authorization_tag,key_version,signature_hash,card_type,last4,exp_month,exp_year,bank,country_code,reusable,status) values($1::uuid,$2::uuid,'paystack',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,true,'active') on conflict(account_id,signature_hash) do update set authorization_ciphertext=excluded.authorization_ciphertext,authorization_iv=excluded.authorization_iv,authorization_tag=excluded.authorization_tag,key_version=excluded.key_version,updated_at=now(),status='active' returning authorization_id,account_id,card_type,last4,exp_month,exp_year,bank,country_code,reusable,status,created_at",[authorizationId,accountId,envelope.ciphertext,envelope.iv,envelope.tag,envelope.keyVersion,signatureHash,cardType||null,last4||null,expMonth||null,expYear||null,bank||null,countryCode||null]);
   const r=q.rows[0];return r&&{authorizationId:r.authorization_id,accountId:r.account_id,cardType:r.card_type,last4:r.last4,expMonth:r.exp_month,expYear:r.exp_year,bank:r.bank,countryCode:r.country_code,reusable:r.reusable,status:r.status,createdAt:date(r.created_at)};
  },
  async listCardAuthorizations({accountId}) {
   const q=await pool.query("select authorization_id,account_id,card_type,last4,exp_month,exp_year,bank,country_code,reusable,status,created_at from ai_billing_private.card_authorizations where account_id=$1::uuid and status='active' order by created_at desc",[required(accountId,'accountId')]);
   return q.rows.map(r=>({authorizationId:r.authorization_id,accountId:r.account_id,cardType:r.card_type,last4:r.last4,expMonth:r.exp_month,expYear:r.exp_year,bank:r.bank,countryCode:r.country_code,reusable:r.reusable,status:r.status,createdAt:date(r.created_at)}));
  },
  async enableRenewalConsent({accountId,subscriptionId,authorizationId,consentVersion}) {
   const client=await pool.connect();
   try {
    await client.query('begin');
    const sub=await client.query("select status from ai_billing_private.account_subscriptions where account_id=$1::uuid and subscription_id=$2::uuid for update",[accountId,subscriptionId]);
    if(!sub.rowCount||sub.rows[0].status!=='active')throw Object.assign(new Error('An active subscription is required.'),{code:'ACTIVE_SUBSCRIPTION_REQUIRED'});
    const auth=await client.query("select authorization_id from ai_billing_private.card_authorizations where account_id=$1::uuid and authorization_id=$2::uuid and status='active' and reusable=true for update",[accountId,authorizationId]);
    if(!auth.rowCount)throw Object.assign(new Error('A reusable saved card is required.'),{code:'REUSABLE_CARD_REQUIRED'});
    const q=await client.query("insert into ai_billing_private.recurring_renewal_consents(subscription_id,account_id,authorization_id,consent_version,consented_at,revoked_at,status) values($1::uuid,$2::uuid,$3::uuid,$4,now(),null,'active') on conflict(subscription_id) do update set authorization_id=excluded.authorization_id,consent_version=excluded.consent_version,consented_at=now(),revoked_at=null,status='active',updated_at=now() returning subscription_id,authorization_id,consent_version,consented_at,status",[subscriptionId,accountId,authorizationId,consentVersion]);
    await client.query('commit');const r=q.rows[0];return {subscriptionId:r.subscription_id,authorizationId:r.authorization_id,consentVersion:r.consent_version,consentedAt:date(r.consented_at),status:r.status};
   } catch(error){try{await client.query('rollback');}catch{}throw error;} finally{client.release();}
  },
  async revokeRenewalConsent({accountId,subscriptionId}) {
   const q=await pool.query("update ai_billing_private.recurring_renewal_consents set status='revoked',revoked_at=now(),updated_at=now() where account_id=$1::uuid and subscription_id=$2::uuid and status='active' returning subscription_id,revoked_at,status",[accountId,subscriptionId]);
   const r=q.rows[0];return r?{subscriptionId:r.subscription_id,revokedAt:date(r.revoked_at),status:r.status}:null;
  },
  async getRenewalConsent({accountId,subscriptionId}) {
   const q=await pool.query('select subscription_id,authorization_id,consent_version,consented_at,revoked_at,status from ai_billing_private.recurring_renewal_consents where account_id=$1::uuid and subscription_id=$2::uuid',[accountId,subscriptionId]);
   const r=q.rows[0];return r&&{subscriptionId:r.subscription_id,authorizationId:r.authorization_id,consentVersion:r.consent_version,consentedAt:date(r.consented_at),revokedAt:r.revoked_at?date(r.revoked_at):null,status:r.status};
  },
  async recordVerified({reference,paidAt,providerTransactionId}) {
   await pool.query("update ai_billing_private.subscription_checkouts set status='paid',paid_at=$2,provider_transaction_id=$3,updated_at=now() where provider_reference=$1 and status<>'paid'",[reference,paidAt,providerTransactionId||null]);
  }
 });
 const inbox=Object.freeze({
  async insertIfAbsent({scope,provider,eventId,event,receivedAt}) {
   const q=await pool.query("insert into ai_billing_private.webhook_inbox(scope,provider,event_id,event_payload,received_at,status) values($1,$2,$3,$4::jsonb,$5,'received') on conflict(scope,provider,event_id) do nothing returning event_id",[scope,provider,eventId,JSON.stringify(event),receivedAt]);
   return {inserted:q.rowCount===1};
  },
  async markProcessed({scope,provider,eventId,processedAt}) {await pool.query("update ai_billing_private.webhook_inbox set status='processed',processed_at=$4 where scope=$1 and provider=$2 and event_id=$3",[scope,provider,eventId,processedAt]);},
  async markFailed({scope,provider,eventId,failedAt,reasonCode}) {
   await pool.query("update ai_billing_private.webhook_inbox set status='failed',failed_at=$4,failure_code=$5,attempts=attempts+1,next_attempt_at=case when attempts+1 < 8 then $4::timestamptz + make_interval(secs => least(900,5 * power(2,least(attempts,8))::integer)) else null end,locked_at=null where scope=$1 and provider=$2 and event_id=$3",[scope,provider,eventId,failedAt,reasonCode]);
  },
  async claimRetryable({scope,limit=25,now}) {
   const q=await pool.query("with candidates as (select scope,provider,event_id from ai_billing_private.webhook_inbox where scope=$1 and attempts < 8 and ((status in ('received','failed') and coalesce(next_attempt_at,received_at) <= $2::timestamptz) or (status='processing' and locked_at < $2::timestamptz - interval '5 minutes')) order by coalesce(next_attempt_at,received_at),received_at for update skip locked limit $3) update ai_billing_private.webhook_inbox w set status='processing',locked_at=$2::timestamptz from candidates c where w.scope=c.scope and w.provider=c.provider and w.event_id=c.event_id returning w.provider,w.event_id,w.event_payload",[scope,now,limit]);
   return q.rows.map(r=>({provider:r.provider,event_id:r.event_id,event:r.event_payload}));
  }
 });
 return Object.freeze({subscriptionRepository,checkoutRepository,inbox});
}
