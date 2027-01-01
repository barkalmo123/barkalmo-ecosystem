/**
 * Durable employee lifecycle outbox repository.
 * Must receive the dedicated HR PostgreSQL pool, never the ecosystem pool.
 */
const parse = value => typeof value === "string" ? JSON.parse(value) : value;
const mapRow = row => row ? Object.freeze({
 id: row.id,
 idempotencyKey: row.idempotency_key,
 employeeId: row.employee_id,
 eventType: row.event_type,
 lifecycleVersion: Number(row.lifecycle_version),
 status: row.employee_status,
 departmentId: row.department_id,
 positionId: row.position_id,
 managerEmployeeId: row.manager_employee_id,
 effectiveAt: row.effective_at instanceof Date ? row.effective_at.toISOString() : row.effective_at,
 sourceReference: row.source_reference,
 deliveredConsumers: parse(row.delivered_consumers) || [],
 failures: parse(row.failures) || [],
 deliveryState: row.delivery_state,
 attempts: Number(row.attempts),
 nextAttemptAt: row.next_attempt_at instanceof Date ? row.next_attempt_at.toISOString() : row.next_attempt_at,
 createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
 deliveredAt: row.delivered_at instanceof Date ? row.delivered_at.toISOString() : row.delivered_at,
 version: Number(row.version)
}) : null;

export function createPostgresEmployeeLifecycleOutboxRepository({pool,idFactory}={}) {
 if (!pool || typeof pool.query !== "function") throw new TypeError("Dedicated HR PostgreSQL pool is required.");
 const makeId = idFactory || (() => { throw new TypeError("A UUID idFactory is required."); });
 return Object.freeze({
  async createIfAbsent({event}) {
   const q = await pool.query(`insert into hr_private.employee_lifecycle_outbox
    (id,idempotency_key,employee_id,event_type,lifecycle_version,employee_status,department_id,position_id,manager_employee_id,effective_at,source_reference,delivery_state,attempts,next_attempt_at,created_at)
    values($1::uuid,$2,$3::uuid,$4,$5,$6,$7::uuid,$8::uuid,$9::uuid,$10::timestamptz,$11,'pending',0,now(),$12::timestamptz)
    on conflict(idempotency_key) do update set idempotency_key=excluded.idempotency_key
    returning *`,[makeId(),event.idempotencyKey,event.employeeId,event.eventType,event.lifecycleVersion,event.status,event.departmentId,event.positionId,event.managerEmployeeId,event.effectiveAt,event.sourceReference,event.createdAt]);
   return mapRow(q.rows?.[0]);
  },
  async listDue({limit=50,at=new Date().toISOString()}={}) {
   if(!Number.isSafeInteger(limit)||limit<1||limit>200) throw new TypeError("limit must be between 1 and 200.");
   const q=await pool.query(`select * from hr_private.employee_lifecycle_outbox
    where delivery_state in ('pending','retrying') and next_attempt_at <= $1::timestamptz
    order by created_at,id limit $2`,[at,limit]);
   return (q.rows||[]).map(mapRow);
  },
  async markFailed({eventId,expectedVersion,deliveredConsumers,failures,nextAttemptAt}) {
   const q=await pool.query(`update hr_private.employee_lifecycle_outbox
    set delivery_state='retrying',attempts=attempts+1,delivered_consumers=$3::jsonb,failures=$4::jsonb,
        next_attempt_at=$5::timestamptz,version=version+1,updated_at=now()
    where id=$1::uuid and version=$2 and delivery_state in ('pending','retrying') returning *`,
    [eventId,expectedVersion,JSON.stringify(deliveredConsumers),JSON.stringify(failures),nextAttemptAt]);
   return mapRow(q.rows?.[0]);
  },
  async markDelivered({eventId,expectedVersion,deliveredConsumers,deliveredAt}) {
   const q=await pool.query(`update hr_private.employee_lifecycle_outbox
    set delivery_state='delivered',attempts=attempts+1,delivered_consumers=$3::jsonb,failures='[]'::jsonb,
        delivered_at=$4::timestamptz,updated_at=now(),version=version+1
    where id=$1::uuid and version=$2 and delivery_state in ('pending','retrying') returning *`,
    [eventId,expectedVersion,JSON.stringify(deliveredConsumers),deliveredAt]);
   return mapRow(q.rows?.[0]);
  },
  async getByIdempotencyKey({idempotencyKey}) {
   const q=await pool.query("select * from hr_private.employee_lifecycle_outbox where idempotency_key=$1",[idempotencyKey]);
   return mapRow(q.rows?.[0]);
  }
 });
}
