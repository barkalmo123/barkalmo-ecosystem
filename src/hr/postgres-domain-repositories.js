import {randomUUID} from "node:crypto";

const row=r=>r?Object.freeze({...r.payload,id:r.record_id,version:r.version,createdAt:r.created_at,updatedAt:r.updated_at??null}):null;
export function createPostgresHrDomainRepositories({pool,idFactory=randomUUID}={}){
 if(!pool||typeof pool.query!=="function")throw new TypeError("Dedicated HR PostgreSQL pool required.");
 async function insert(domain,payload){
  const id=payload.id??idFactory(),departmentId=payload.departmentId??null,employeeId=payload.employeeId??null,periodKey=payload.period??payload.payPeriod??null,status=payload.status??null;
  const q=await pool.query("insert into hr_private.domain_records(domain_key,record_id,employee_id,department_id,period_key,status,version,payload,created_by) values($1,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7,$8::jsonb,$9::uuid) returning *",[domain,id,employeeId,departmentId,periodKey,status,payload.version??1,JSON.stringify({...payload,id}),payload.createdBy??payload.updatedBy]);
  return row(q.rows?.[0]);
 }
 async function get(domain,id){const q=await pool.query("select * from hr_private.domain_records where domain_key=$1 and record_id=$2::uuid",[domain,id]);return row(q.rows?.[0]);}
 async function list(domain,{employeeId=null,departmentId=null,departmentIds=null,period=null,status=null,limit=100}={}){const q=await pool.query("select * from hr_private.domain_records where domain_key=$1 and ($2::uuid is null or employee_id=$2::uuid) and ($3::uuid is null or department_id=$3::uuid) and ($4::uuid[] is null or department_id=any($4::uuid[])) and ($5::text is null or period_key=$5) and ($6::text is null or status=$6) order by created_at desc,record_id limit $7",[domain,employeeId,departmentId,departmentIds,period,status,limit]);return (q.rows??[]).map(row);}
 async function update(domain,id,expectedVersion,patch){const current=await get(domain,id);if(!current||current.version!==expectedVersion)return null;const payload={...current,...patch,id,version:expectedVersion+1};const q=await pool.query("update hr_private.domain_records set employee_id=$3::uuid,department_id=$4::uuid,period_key=$5,status=$6,version=version+1,payload=$7::jsonb,updated_by=$8::uuid,updated_at=now() where domain_key=$1 and record_id=$2::uuid and version=$9 returning *",[domain,id,payload.employeeId??null,payload.departmentId??null,payload.period??payload.payPeriod??null,payload.status??null,JSON.stringify(payload),patch.updatedBy??patch.reviewedBy??patch.assignedBy??patch.createdBy??null,expectedVersion]);return row(q.rows?.[0]);}
 const workforceRepository={
  createPosition:({position})=>insert("workforce_position",position),getPosition:({positionId})=>get("workforce_position",positionId),
  listPositions:({departmentIds,includeArchived=false})=>list("workforce_position",{departmentIds,status:includeArchived?null:"active",limit:500}),
  updatePosition:({positionId,patch,expectedVersion,updatedBy,updatedAt})=>update("workforce_position",positionId,expectedVersion,{...patch,updatedBy,updatedAt}),
  createBudget:({budget})=>insert("workforce_budget",budget),getBudget:({budgetId})=>get("workforce_budget",budgetId),
  listBudgets:({period,departmentIds})=>list("workforce_budget",{period,departmentIds,limit:500}),
  createRequisitionLink:({idempotencyKey,...data})=>insert("workforce_requisition",{...data,idempotencyKey}),
  async getRequisitionLink({idempotencyKey,positionId}){const q=await pool.query("select * from hr_private.domain_records where domain_key='workforce_requisition' and (($1::text is not null and payload->>'idempotencyKey'=$1) or ($1::text is null and payload->>'positionId'=$2)) order by created_at desc limit 1",[idempotencyKey??null,positionId??null]);return row(q.rows?.[0]);},
  updateRequisitionLink:async({id,...patch})=>{const q=await pool.query("select version from hr_private.domain_records where domain_key='workforce_requisition' and record_id=$1::uuid",[id]);return q.rows?.[0]?update("workforce_requisition",id,q.rows[0].version,patch):null;},
  listOpenRequisitions:({departmentIds})=>list("workforce_requisition",{departmentIds,limit:500})
 };
 const paymentStatusRepository={listForEmployees:async({employeeIds,payPeriod})=>{if(!employeeIds?.length)return [];const q=await pool.query("select payload from hr_private.domain_records where domain_key='payroll_payment_status' and employee_id=any($1::uuid[]) and period_key=$2",[employeeIds,payPeriod]);return (q.rows??[]).map(x=>x.payload);}};
 const payrollAmountRepository={listForPeriod:async({payPeriod,departmentId,departmentIds,limit})=>{const rows=await list("payroll_draft",{period:payPeriod,departmentId,departmentIds,limit:500});return rows.flatMap(d=>d.entries??[]).slice(0,limit);}};
 const payrollRepository={
  createDraft:async({payPeriod,entries,createdBy,reason,source})=>insert("payroll_draft",{payPeriod,period:payPeriod,entries,createdBy,reason,source,status:"draft",version:1}),
  get:({payrollId})=>get("payroll_draft",payrollId),
  reviewDraft:async({payrollId,decision,reason,reviewedBy,expectedVersion,reviewedAt})=>update("payroll_draft",payrollId,expectedVersion,{status:decision,reason,reviewedBy,reviewedAt}),
  submitForApproval:async({payrollId,submittedBy,reason,expectedVersion})=>update("payroll_draft",payrollId,expectedVersion,{status:"pending_approval",submittedBy,reason})
 };
 return Object.freeze({workforceRepository,paymentStatusRepository,payrollAmountRepository,payrollRepository,insert,get,list,update});
}
