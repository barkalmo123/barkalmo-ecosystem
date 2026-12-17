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
  async removeCardAuthorization({accountId,authorizationId}) {
   required(accountId,"accountId");required(authorizationId,"authorizationId");
   const client=await pool.connect();
   try {
    await client.query("begin");
    const locked=await client.query("select authorization_id,card_type,last4,exp_month,exp_year,status from ai_billing_private.card_authorizations where account_id=$1::uuid and authorization_id=$2::uuid for update",[accountId,authorizationId]);
    if(!locked.rowCount){await client.query("commit");return null;}
    const revoked=await client.query("update ai_billing_private.recurring_renewal_consents set status='revoked',revoked_at=now(),updated_at=now() where account_id=$1::uuid and authorization_id=$2::uuid and status='active' returning subscription_id",[accountId,authorizationId]);
    await client.query("update ai_billing_private.card_authorizations set status='disabled',updated_at=now() where account_id=$1::uuid and authorization_id=$2::uuid and status<>'disabled'",[accountId,authorizationId]);
    await client.query("update ai_billing_private.subscription_renewal_attempts set status='failed',failure_code='CARD_AUTHORIZATION_REMOVED',next_attempt_at=null,authorization_url=null,locked_at=null,updated_at=now() where account_id=$1::uuid and authorization_id=$2::uuid and submitted_at is null and status in ('reserved','processing','pending','challenge_required')",[accountId,authorizationId]);
    await client.query("commit");
    const card=locked.rows[0];
    return {authorizationId:card.authorization_id,status:"disabled",revokedSubscriptions:revoked.rows.map(row=>row.subscription_id),card:{cardType:card.card_type,last4:card.last4,expMonth:card.exp_month,expYear:card.exp_year}};
   } catch(error){try{await client.query("rollback");}catch{}throw error;} finally{client.release();}
  },
  async getRenewalConsent({accountId,subscriptionId}) {
   const q=await pool.query('select subscription_id,authorization_id,consent_version,consented_at,revoked_at,status from ai_billing_private.recurring_renewal_consents where account_id=$1::uuid and subscription_id=$2::uuid',[accountId,subscriptionId]);
   const r=q.rows[0];return r&&{subscriptionId:r.subscription_id,authorizationId:r.authorization_id,consentVersion:r.consent_version,consentedAt:date(r.consented_at),revokedAt:r.revoked_at?date(r.revoked_at):null,status:r.status};
  },
  async recordVerified({reference,paidAt,providerTransactionId}) {
   await pool.query("update ai_billing_private.subscription_checkouts set status='paid',paid_at=$2,provider_transaction_id=$3,updated_at=now() where provider_reference=$1 and status<>'paid'",[reference,paidAt,providerTransactionId||null]);
  }
 });
 const renewalRepository=Object.freeze({
  async getByReference({reference}) {
   const q=await pool.query("select attempt_id,account_id,subscription_id,authorization_id,period_end,attempt_number,amount_minor,currency,provider_reference,status,submitted_at,authorization_url,failure_code from ai_billing_private.subscription_renewal_attempts where provider_reference=$1",[required(reference,"reference")]);
   const r=q.rows[0];return r&&{attemptId:r.attempt_id,accountId:r.account_id,subscriptionId:r.subscription_id,authorizationId:r.authorization_id,periodEnd:date(r.period_end),attemptNumber:r.attempt_number,amountMinor:Number(r.amount_minor),currency:r.currency,reference:r.provider_reference,status:r.status,submittedAt:r.submitted_at?date(r.submitted_at):null,authorizationUrl:r.authorization_url,failureCode:r.failure_code};
  },
  async listDueCandidates({now,limit=25}) {
   const q=await pool.query("select s.account_id,s.subscription_id,s.plan_id,s.billing_interval,s.current_period_end,s.status,c.authorization_id,a.authorization_ciphertext,a.authorization_iv,a.authorization_tag,a.key_version,a.card_type,a.last4,latest.attempt_id,latest.attempt_number,latest.status as attempt_status,latest.provider_reference,latest.authorization_url,latest.submitted_at from ai_billing_private.account_subscriptions s join ai_billing_private.recurring_renewal_consents c on c.subscription_id=s.subscription_id and c.account_id=s.account_id and c.status='active' join ai_billing_private.card_authorizations a on a.authorization_id=c.authorization_id and a.account_id=s.account_id and a.status='active' and a.reusable=true left join lateral (select r.attempt_id,r.attempt_number,r.status,r.provider_reference,r.authorization_url,r.submitted_at,r.next_attempt_at from ai_billing_private.subscription_renewal_attempts r where r.subscription_id=s.subscription_id and r.period_end=s.current_period_end order by r.attempt_number desc limit 1) latest on true where s.status in ('active','past_due','grace') and s.cancel_at_period_end=false and s.current_period_end <= $1::timestamptz and (s.grace_ends_at is null or s.grace_ends_at >= $1::timestamptz) and (latest.attempt_id is null or (latest.status='failed' and latest.next_attempt_at <= $1::timestamptz and latest.attempt_number < 5) or latest.status in ('reserved','pending','challenge_required')) order by s.current_period_end,s.subscription_id limit $2",[now,limit]);
   return q.rows.map(r=>({accountId:r.account_id,subscriptionId:r.subscription_id,planId:r.plan_id,interval:r.billing_interval,periodEnd:date(r.current_period_end),subscriptionStatus:r.status,authorizationId:r.authorization_id,envelope:{ciphertext:r.authorization_ciphertext,iv:r.authorization_iv,tag:r.authorization_tag,keyVersion:r.key_version},card:{cardType:r.card_type,last4:r.last4},attempt:r.attempt_id?{attemptId:r.attempt_id,attemptNumber:r.attempt_number,status:r.attempt_status,reference:r.provider_reference,authorizationUrl:r.authorization_url,submittedAt:r.submitted_at?date(r.submitted_at):null}:null}));
  },
  async reserveAttempt({accountId,subscriptionId,authorizationId,periodEnd,amountMinor,currency:ccy,attemptId,reference}) {
   const client=await pool.connect();
   try {
    await client.query("begin");
    const s=await client.query("select current_period_end,status,cancel_at_period_end from ai_billing_private.account_subscriptions where account_id=$1::uuid and subscription_id=$2::uuid for update",[accountId,subscriptionId]);
    if(!s.rowCount||date(s.rows[0].current_period_end)!==new Date(periodEnd).toISOString()||s.rows[0].cancel_at_period_end||!['active','past_due','grace'].includes(s.rows[0].status)){await client.query("commit");return null;}
    const consent=await client.query("select 1 from ai_billing_private.recurring_renewal_consents c join ai_billing_private.card_authorizations a on a.authorization_id=c.authorization_id and a.account_id=c.account_id where c.account_id=$1::uuid and c.subscription_id=$2::uuid and c.authorization_id=$3::uuid and c.status='active' and a.status='active' and a.reusable=true",[accountId,subscriptionId,authorizationId]);
    if(!consent.rowCount){await client.query("commit");return null;}
    const latest=await client.query("select attempt_id,attempt_number,status,next_attempt_at from ai_billing_private.subscription_renewal_attempts where subscription_id=$1::uuid and period_end=$2::timestamptz order by attempt_number desc limit 1 for update",[subscriptionId,periodEnd]);
    if(latest.rowCount){const row=latest.rows[0];if(row.status!=='failed'||row.attempt_number>=5||!row.next_attempt_at||new Date(row.next_attempt_at)>new Date()){await client.query("commit");return {attemptId:row.attempt_id,attemptNumber:row.attempt_number,status:row.status};}}
    const attemptNumber=latest.rowCount?latest.rows[0].attempt_number+1:1;
    const q=await client.query("insert into ai_billing_private.subscription_renewal_attempts(attempt_id,account_id,subscription_id,authorization_id,period_end,attempt_number,amount_minor,currency,provider_reference,status) values($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::timestamptz,$6,$7,$8,$9,'reserved') returning attempt_id,attempt_number,status,provider_reference",[attemptId,accountId,subscriptionId,authorizationId,periodEnd,attemptNumber,amountMinor,ccy,reference]);
    await client.query("commit");const r=q.rows[0];return {attemptId:r.attempt_id,attemptNumber:r.attempt_number,status:r.status,reference:r.provider_reference};
   } catch(error){try{await client.query("rollback");}catch{}throw error;}finally{client.release();}
  },
  async claimAttempts({now,limit=25}) {
   const q=await pool.query("with candidates as (select attempt_id from ai_billing_private.subscription_renewal_attempts where (status in ('reserved','pending','challenge_required') and (locked_at is null or locked_at < $1::timestamptz - interval '5 minutes')) or (status='processing' and locked_at < $1::timestamptz - interval '5 minutes') order by created_at,attempt_id for update skip locked limit $2) update ai_billing_private.subscription_renewal_attempts r set status='processing',locked_at=$1::timestamptz,updated_at=$1::timestamptz from candidates c where r.attempt_id=c.attempt_id returning r.*",[now,limit]);
   return q.rows.map(r=>({attemptId:r.attempt_id,accountId:r.account_id,subscriptionId:r.subscription_id,authorizationId:r.authorization_id,periodEnd:date(r.period_end),attemptNumber:r.attempt_number,amountMinor:Number(r.amount_minor),currency:r.currency,reference:r.provider_reference,status:r.status,submittedAt:r.submitted_at?date(r.submitted_at):null,authorizationUrl:r.authorization_url}));
  },
  async getAuthorization({accountId,authorizationId}) {
   const q=await pool.query("select authorization_ciphertext,authorization_iv,authorization_tag,key_version from ai_billing_private.card_authorizations where account_id=$1::uuid and authorization_id=$2::uuid and status='active' and reusable=true",[accountId,authorizationId]);
   const r=q.rows[0];return r?{ciphertext:r.authorization_ciphertext,iv:r.authorization_iv,tag:r.authorization_tag,keyVersion:r.key_version}:null;
  },
  async markChargeInitiated({attemptId}) {
   const client=await pool.connect();
   try {
    await client.query("begin");
    const attempt=await client.query("select account_id,authorization_id from ai_billing_private.subscription_renewal_attempts where attempt_id=$1::uuid and status='processing'",[attemptId]);
    if(!attempt.rowCount){await client.query("commit");return false;}
    const owner=attempt.rows[0];
    // Lock order matches card removal: authorization first, then renewal attempt.
    const auth=await client.query("select authorization_id from ai_billing_private.card_authorizations a where a.account_id=$1::uuid and a.authorization_id=$2::uuid and a.status='active' and a.reusable=true and exists(select 1 from ai_billing_private.recurring_renewal_consents c where c.account_id=a.account_id and c.authorization_id=a.authorization_id and c.status='active') for update",[owner.account_id,owner.authorization_id]);
    if(!auth.rowCount){await client.query("commit");return false;}
    const lockedAttempt=await client.query("select attempt_id from ai_billing_private.subscription_renewal_attempts where attempt_id=$1::uuid and status='processing' for update",[attemptId]);
    if(!lockedAttempt.rowCount){await client.query("commit");return false;}
    const updated=await client.query("update ai_billing_private.subscription_renewal_attempts r set submitted_at=coalesce(r.submitted_at,now()),updated_at=now() where r.attempt_id=$1::uuid and r.status='processing' and not exists (select 1 from ai_billing_private.subscription_renewal_attempts paid where paid.subscription_id=r.subscription_id and paid.period_end=r.period_end and paid.status='succeeded' and paid.attempt_id<>r.attempt_id) returning r.attempt_id",[attemptId]);
    await client.query("commit");return updated.rowCount===1;
   }catch(error){try{await client.query("rollback");}catch{}throw error;}finally{client.release();}
  },
  async listForAccount({accountId,limit=20}) {
   const q=await pool.query("select attempt_id,subscription_id,period_end,attempt_number,amount_minor,currency,status,authorization_url,failure_code,created_at,paid_at from ai_billing_private.subscription_renewal_attempts where account_id=$1::uuid order by created_at desc limit $2",[accountId,limit]);
   return q.rows.map(r=>({attemptId:r.attempt_id,subscriptionId:r.subscription_id,periodEnd:date(r.period_end),attemptNumber:r.attempt_number,amountMinor:Number(r.amount_minor),currency:r.currency,status:r.status,authorizationUrl:r.authorization_url,failureCode:r.failure_code,createdAt:date(r.created_at),paidAt:r.paid_at?date(r.paid_at):null}));
  },
  async markSubmitted({attemptId,authorizationUrl=null}) {
   await pool.query("update ai_billing_private.subscription_renewal_attempts set submitted_at=coalesce(submitted_at,now()),authorization_url=$2,status=case when $2 is not null then 'challenge_required' else 'pending' end,locked_at=null,updated_at=now() where attempt_id=$1::uuid and status='processing'",[attemptId,authorizationUrl]);
  },
  async markSucceeded({attemptId,paidAt,providerTransactionId}) {
   const client=await pool.connect();
   try {
    await client.query("begin");
    const current=await client.query("update ai_billing_private.subscription_renewal_attempts set status='succeeded',paid_at=$2::timestamptz,provider_transaction_id=$3,authorization_url=null,locked_at=null,next_attempt_at=null,updated_at=now() where attempt_id=$1::uuid returning subscription_id,period_end",[attemptId,paidAt,providerTransactionId]);
    if(current.rowCount){const row=current.rows[0];await client.query("update ai_billing_private.subscription_renewal_attempts set status='failed',failure_code='PERIOD_ALREADY_PAID',next_attempt_at=null,authorization_url=null,locked_at=null,updated_at=now() where subscription_id=$1::uuid and period_end=$2::timestamptz and attempt_id<>$3::uuid and status in ('reserved','processing','pending','challenge_required','failed')",[row.subscription_id,row.period_end,attemptId]);}
    await client.query("commit");
   }catch(error){try{await client.query("rollback");}catch{}throw error;}finally{client.release();}
  },
  async markFailed({attemptId,attemptNumber,failureCode}) {
   await pool.query("update ai_billing_private.subscription_renewal_attempts set status='failed',failure_code=$3,next_attempt_at=case when $2 < 5 then now()+make_interval(secs=>least(21600,300*power(2,least($2,6))::integer)) else null end,authorization_url=null,locked_at=null,updated_at=now() where attempt_id=$1::uuid",[attemptId,attemptNumber,failureCode]);
  },
  async releasePending({attemptId,authorizationUrl=null}) {
   await pool.query("update ai_billing_private.subscription_renewal_attempts set status=case when $2 is not null then 'challenge_required' else 'pending' end,authorization_url=$2,locked_at=null,updated_at=now() where attempt_id=$1::uuid and status='processing'",[attemptId,authorizationUrl]);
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
 return Object.freeze({subscriptionRepository,checkoutRepository,renewalRepository,inbox});
}

  async listDueCandidates({now,limit=25}) {
   const q=await pool.query("select s.account_id,s.subscription_id,s.plan_id,s.billing_interval,s.current_period_end,s.status,c.authorization_id,a.authorization_ciphertext,a.authorization_iv,a.authorization_tag,a.key_version,a.card_type,a.last4,latest.attempt_id,latest.attempt_number,latest.status as attempt_status,latest.provider_reference,latest.authorization_url,latest.submitted_at from ai_billing_private.account_subscriptions s join ai_billing_private.recurring_renewal_consents c on c.subscription_id=s.subscription_id and c.account_id=s.account_id and c.status='active' join ai_billing_private.card_authorizations a on a.authorization_id=c.authorization_id and a.account_id=s.account_id and a.status='active' and a.reusable=true left join lateral (select r.attempt_id,r.attempt_number,r.status,r.provider_reference,r.authorization_url,r.submitted_at from ai_billing_private.subscription_renewal_attempts r where r.subscription_id=s.subscription_id and r.period_end=s.current_period_end order by r.attempt_number desc limit 1) latest on true where s.status in ('active','past_due','grace') and s.cancel_at_period_end=false and s.current_period_end <= $1::timestamptz and (s.grace_ends_at is null or s.grace_ends_at >= $1::timestamptz) and (latest.attempt_id is null or (latest.status='failed' and latest.next_attempt_at <= $1::timestamptz and latest.attempt_number < 5) or latest.status in ('reserved','pending','challenge_required')) order by s.current_period_end,s.subscription_id limit $2",[now,limit]);
   return q.rows.map(r=>({accountId:r.account_id,subscriptionId:r.subscription_id,planId:r.plan_id,interval:r.billing_interval,periodEnd:date(r.current_period_end),subscriptionStatus:r.status,authorizationId:r.authorization_id,envelope:{ciphertext:r.authorization_ciphertext,iv:r.authorization_iv,tag:r.authorization_tag,keyVersion:r.key_version},card:{cardType:r.card_type,last4:r.last4},attempt:r.attempt_id?{attemptId:r.attempt_id,attemptNumber:r.attempt_number,status:r.attempt_status,reference:r.provider_reference,authorizationUrl:r.authorization_url,submittedAt:r.submitted_at?date(r.submitted_at):null}:null}));
  },
  async reserveAttempt({accountId,subscriptionId,authorizationId,periodEnd,amountMinor,currency:ccy,attemptId,reference}) {
   const client=await pool.connect();
   try {
    await client.query("begin");
    const s=await client.query("select current_period_end,status,cancel_at_period_end from ai_billing_private.account_subscriptions where account_id=$1::uuid and subscription_id=$2::uuid for update",[accountId,subscriptionId]);
    if(!s.rowCount||date(s.rows[0].current_period_end)!==new Date(periodEnd).toISOString()||s.rows[0].cancel_at_period_end||!['active','past_due','grace'].includes(s.rows[0].status)){await client.query("commit");return null;}
    const consent=await client.query("select 1 from ai_billing_private.recurring_renewal_consents c join ai_billing_private.card_authorizations a on a.authorization_id=c.authorization_id and a.account_id=c.account_id where c.account_id=$1::uuid and c.subscription_id=$2::uuid and c.authorization_id=$3::uuid and c.status='active' and a.status='active' and a.reusable=true",[accountId,subscriptionId,authorizationId]);
    if(!consent.rowCount){await client.query("commit");return null;}
    const latest=await client.query("select attempt_id,attempt_number,status,next_attempt_at from ai_billing_private.subscription_renewal_attempts where subscription_id=$1::uuid and period_end=$2::timestamptz order by attempt_number desc limit 1 for update",[subscriptionId,periodEnd]);
    if(latest.rowCount){const row=latest.rows[0];if(row.status!=='failed'||row.attempt_number>=5||!row.next_attempt_at||new Date(row.next_attempt_at)>new Date()){await client.query("commit");return {attemptId:row.attempt_id,attemptNumber:row.attempt_number,status:row.status};}}
    const attemptNumber=latest.rowCount?latest.rows[0].attempt_number+1:1;
    const q=await client.query("insert into ai_billing_private.subscription_renewal_attempts(attempt_id,account_id,subscription_id,authorization_id,period_end,attempt_number,amount_minor,currency,provider_reference,status) values($1::uuid,$2::uuid,$3::uuid,$4::uuid,$5::timestamptz,$6,$7,$8,$9,'reserved') returning attempt_id,attempt_number,status,provider_reference",[attemptId,accountId,subscriptionId,authorizationId,periodEnd,attemptNumber,amountMinor,ccy,reference]);
    await client.query("commit");const r=q.rows[0];return {attemptId:r.attempt_id,attemptNumber:r.attempt_number,status:r.status,reference:r.provider_reference};
   } catch(error){try{await client.query("rollback");}catch{}throw error;}finally{client.release();}
  },
  async claimAttempts({now,limit=25}) {
   const q=await pool.query("with candidates as (select attempt_id from ai_billing_private.subscription_renewal_attempts where (status in ('reserved','pending','challenge_required') and (locked_at is null or locked_at < $1::timestamptz - interval '5 minutes')) or (status='processing' and locked_at < $1::timestamptz - interval '5 minutes') order by created_at,attempt_id for update skip locked limit $2) update ai_billing_private.subscription_renewal_attempts r set status='processing',locked_at=$1::timestamptz,updated_at=$1::timestamptz from candidates c where r.attempt_id=c.attempt_id returning r.*",[now,limit]);
   return q.rows.map(r=>({attemptId:r.attempt_id,accountId:r.account_id,subscriptionId:r.subscription_id,authorizationId:r.authorization_id,periodEnd:date(r.period_end),attemptNumber:r.attempt_number,amountMinor:Number(r.amount_minor),currency:r.currency,reference:r.provider_reference,status:r.status,submittedAt:r.submitted_at?date(r.submitted_at):null,authorizationUrl:r.authorization_url}));
  },
  async getAuthorization({accountId,authorizationId}) {
   const q=await pool.query("select authorization_ciphertext,authorization_iv,authorization_tag,key_version from ai_billing_private.card_authorizations where account_id=$1::uuid and authorization_id=$2::uuid and status='active' and reusable=true",[accountId,authorizationId]);
   const r=q.rows[0];return r?{ciphertext:r.authorization_ciphertext,iv:r.authorization_iv,tag:r.authorization_tag,keyVersion:r.key_version}:null;
  },
  async markChargeInitiated({attemptId}) {
   await pool.query("update ai_billing_private.subscription_renewal_attempts set submitted_at=coalesce(submitted_at,now()),updated_at=now() where attempt_id=$1::uuid and status='processing'",[attemptId]);
  },
  async listForAccount({accountId,limit=20}) {
   const q=await pool.query("select attempt_id,subscription_id,period_end,attempt_number,amount_minor,currency,status,authorization_url,failure_code,created_at,paid_at from ai_billing_private.subscription_renewal_attempts where account_id=$1::uuid order by created_at desc limit $2",[accountId,limit]);
   return q.rows.map(r=>({attemptId:r.attempt_id,subscriptionId:r.subscription_id,periodEnd:date(r.period_end),attemptNumber:r.attempt_number,amountMinor:Number(r.amount_minor),currency:r.currency,status:r.status,authorizationUrl:r.authorization_url,failureCode:r.failure_code,createdAt:date(r.created_at),paidAt:r.paid_at?date(r.paid_at):null}));
  },
  async markSubmitted({attemptId,authorizationUrl=null}) {
   await pool.query("update ai_billing_private.subscription_renewal_attempts set submitted_at=coalesce(submitted_at,now()),authorization_url=$2,status=case when $2 is not null then 'challenge_required' else 'pending' end,locked_at=null,updated_at=now() where attempt_id=$1::uuid and status='processing'",[attemptId,authorizationUrl]);
  },
  async markSucceeded({attemptId,paidAt,providerTransactionId}) {
   await pool.query("update ai_billing_private.subscription_renewal_attempts set status='succeeded',paid_at=$2::timestamptz,provider_transaction_id=$3,authorization_url=null,locked_at=null,next_attempt_at=null,updated_at=now() where attempt_id=$1::uuid",[attemptId,paidAt,providerTransactionId]);
  },
  async markFailed({attemptId,attemptNumber,failureCode}) {
   await pool.query("update ai_billing_private.subscription_renewal_attempts set status='failed',failure_code=$3,next_attempt_at=case when $2 < 5 then now()+make_interval(secs=>least(21600,300*power(2,least($2,6))::integer)) else null end,authorization_url=null,locked_at=null,updated_at=now() where attempt_id=$1::uuid",[attemptId,attemptNumber,failureCode]);
  },
  async releasePending({attemptId,authorizationUrl=null}) {
   await pool.query("update ai_billing_private.subscription_renewal_attempts set status=case when $2 is not null then 'challenge_required' else 'pending' end,authorization_url=$2,locked_at=null,updated_at=now() where attempt_id=$1::uuid and status='processing'",[attemptId,authorizationUrl]);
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
 return Object.freeze({subscriptionRepository,checkoutRepository,renewalRepository,inbox});
}
