import {createHash,randomUUID} from "node:crypto";

const fail=(code,message)=>Object.assign(new Error(message),{code});
const nonEmpty=v=>typeof v==="string"&&v.trim().length>0;
const asDate=v=>v instanceof Date?v:new Date(v);

/**
 * PostgreSQL repositories for central AI billing. The pool must use the
 * ecosystem's trusted service-role database connection. Browser clients never
 * receive access to these tables.
 */
export function createPostgresAiBillingRepositories({pool,clock=()=>new Date(),reservationTtlSeconds=900}={}){
 if(!pool||typeof pool.connect!=="function")throw new TypeError("A PostgreSQL pool is required.");
 if(!Number.isSafeInteger(reservationTtlSeconds)||reservationTtlSeconds<60||reservationTtlSeconds>86400)throw new TypeError("reservationTtlSeconds must be 60..86400.");
 const usageResolver=Object.freeze({
  async getUsage({accountId,productId,feature}){const q=await pool.query("select coalesce(sum(units),0)::bigint as used from ai_billing_private.usage_events where account_id=$1::uuid and product_id=$2 and feature=$3 and event_type='usage_committed' and occurred_at>=date_trunc('month',now())",[accountId,productId,feature]);return {[productId]:{[feature]:Number(q.rows?.[0]?.used??0)}};},
  async getUsageSummary({accountId}){const q=await pool.query("select product_id,feature,coalesce(sum(units),0)::bigint as used from ai_billing_private.usage_events where account_id=$1::uuid and event_type='usage_committed' and occurred_at>=date_trunc('month',now()) group by product_id,feature",[accountId]);const out={};for(const row of q.rows){out[row.product_id]??={};out[row.product_id][row.feature]=Number(row.used);}return out;}
 });
 const subscriptionRepository=Object.freeze({
  async getCurrentForAccount({accountId}){
   if(!nonEmpty(accountId))throw new TypeError("accountId is required.");
   const q=await pool.query(`select plan_id as "planId",billing_interval as interval,status,
    current_period_start as "currentPeriodStart",current_period_end as "currentPeriodEnd",
    grace_ends_at as "graceEndsAt",version
    from ai_billing_private.account_subscriptions where account_id=$1::uuid
    and status in ('pending','active','past_due','grace','suspended')
    order by updated_at desc limit 1`,[accountId]);
   return q.rows?.[0]??null;
  }
 });
 const reservationRepository=Object.freeze({
  async reserveAtomically({accountId,productId,feature,units,plan,planVersion,idempotencyKey,requestedAt}){
   const client=await pool.connect();
   const requestHash=createHash("sha256").update(JSON.stringify({productId,feature,units,planId:plan?.id??null})).digest("hex");
   try{
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtextextended($1,0))",[accountId+":"+productId+":"+feature]);
    const prior=await client.query(`select reservation_id,status,request_hash,expires_at
      from ai_billing_private.usage_reservations
      where account_id=$1::uuid and product_id=$2 and feature=$3 and idempotency_key=$4
      for update`,[accountId,productId,feature,idempotencyKey]);
    if(prior.rows.length){
     const p=prior.rows[0];
     if(p.request_hash!==requestHash){await client.query("rollback");throw fail("IDEMPOTENCY_CONFLICT","Idempotency key was reused with different usage.");}
     if(["reserved","committed"].includes(p.status)){await client.query("commit");return {status:"replayed",reservationId:p.reservation_id,expiresAt:p.expires_at};}
    }
    const quota=plan?.products?.[productId]?.quotas?.[feature];
    if(!plan?.products?.[productId]?.features?.includes(feature)){await client.query("commit");return {status:"feature_not_included"};}
    const usage=await client.query(`select
      coalesce((select sum(units) from ai_billing_private.usage_events
        where account_id=$1::uuid and product_id=$2 and feature=$3
        and event_type='usage_committed'
        and occurred_at >= date_trunc('month',now())),0)::bigint
      + coalesce((select sum(units) from ai_billing_private.usage_reservations
        where account_id=$1::uuid and product_id=$2 and feature=$3
        and status='reserved' and expires_at>now()),0)::bigint as used`,
      [accountId,productId,feature]);
    const used=Number(usage.rows[0].used);
    if(Number.isSafeInteger(quota)&&used+units>quota){await client.query("commit");return {status:"quota_exceeded",limit:quota,used,remaining:Math.max(0,quota-used)};}
    const reservationId=randomUUID(),expiresAt=new Date(asDate(requestedAt).getTime()+reservationTtlSeconds*1000);
    await client.query(`insert into ai_billing_private.usage_reservations
      (reservation_id,account_id,product_id,feature,units,idempotency_key,request_hash,plan_version,status,expires_at)
      values($1::uuid,$2::uuid,$3,$4,$5,$6,$7,$8,'reserved',$9)`,
      [reservationId,accountId,productId,feature,units,idempotencyKey,requestHash,planVersion,expiresAt.toISOString()]);
    await client.query("commit");
    return {status:"reserved",reservationId,expiresAt:expiresAt.toISOString()};
   }catch(error){try{await client.query("rollback");}catch{}throw error;}finally{client.release();}
  },
  async commit({accountId,reservationId,outcomeId,committedAt}){
   const client=await pool.connect();
   try{
    await client.query("begin");
    const q=await client.query(`select * from ai_billing_private.usage_reservations
      where reservation_id=$1::uuid and account_id=$2::uuid for update`,[reservationId,accountId]);
    const r=q.rows[0];if(!r){await client.query("rollback");return false;}
    if(r.status==="committed"){await client.query("commit");return r.outcome_id===outcomeId;}
    if(r.status!=="reserved"||new Date(r.expires_at)<=asDate(committedAt)){await client.query("rollback");return false;}
    await client.query(`update ai_billing_private.usage_reservations set status='committed',outcome_id=$3,updated_at=$4
      where reservation_id=$1::uuid and account_id=$2::uuid`,[reservationId,accountId,outcomeId,committedAt]);
    await client.query(`insert into ai_billing_private.usage_events
      (account_id,product_id,feature,units,event_type,reservation_id,outcome_id,idempotency_key,occurred_at)
      values($1::uuid,$2,$3,$4,'usage_committed',$5::uuid,$6,$7,$8)
      on conflict(account_id,idempotency_key) do nothing`,
      [accountId,r.product_id,r.feature,r.units,reservationId,outcomeId,"commit:"+reservationId,committedAt]);
    await client.query("commit");return true;
   }catch(error){try{await client.query("rollback");}catch{}throw error;}finally{client.release();}
  },
  async release({accountId,reservationId,releasedAt}){
   const q=await pool.query(`update ai_billing_private.usage_reservations set status='released',updated_at=$3
    where reservation_id=$1::uuid and account_id=$2::uuid and status='reserved' returning reservation_id`,
    [reservationId,accountId,releasedAt]);
   return q.rowCount===1;
  }
 });
 return Object.freeze({subscriptionRepository,reservationRepository,usageResolver});
}
