import {randomUUID} from "node:crypto";

const row=r=>r?Object.freeze({...r.payload,id:r.record_id,version:r.version,createdAt:r.created_at,updatedAt:r.updated_at??null}):null;
export function createPostgresHrDomainRepositories({pool,idFactory=randomUUID}={}){
 if(!pool||typeof pool.query!=="function")throw new TypeError("Dedicated HR PostgreSQL pool required.");
 async function insert(domain,payload){
  const id=payload.id??idFactory(),departmentId=payload.departmentId??null,employeeId=payload.employeeId??null,periodKey=payload.period??payload.payPeriod??null,status=payload.status??null;
  const q=await pool.query("insert into hr_private.domain_records(domain_key,record_id,employee_id,department_id,period_key,status,version,payload,created_by) values($1,$2::uuid,$3::uuid,$4::uuid,$5,$6,$7,$8::jsonb,$9::uuid) returning *",[domain,id,employeeId,departmentId,periodKey,status,payload.version??1,JSON.stringify({...payload,id}),payload.createdBy??payload.updatedBy??id]);
  return row(q.rows?.[0]);
 }
 async function get(domain,id){const q=await pool.query("select * from hr_private.domain_records where domain_key=$1 and record_id=$2::uuid",[domain,id]);return row(q.rows?.[0]);}
 async function list(domain,{employeeId=null,departmentId=null,departmentIds=null,period=null,status=null,limit=100}={}){const q=await pool.query("select * from hr_private.domain_records where domain_key=$1 and ($2::uuid is null or employee_id=$2::uuid) and ($3::uuid is null or department_id=$3::uuid) and ($4::uuid[] is null or department_id=any($4::uuid[])) and ($5::text is null or period_key=$5) and ($6::text is null or status=$6) order by created_at desc,record_id limit $7",[domain,employeeId,departmentId,departmentIds,period,status,limit]);return (q.rows??[]).map(row);}
 async function update(domain,id,expectedVersion,patch){if(domain==="payroll_payslip")throw Object.assign(new Error("Published payslips are immutable."),{code:"PAYSLIP_IMMUTABLE"});const current=await get(domain,id);if(!current||current.version!==expectedVersion)return null;const payload={...current,...patch,id,version:expectedVersion+1};const q=await pool.query("update hr_private.domain_records set employee_id=$3::uuid,department_id=$4::uuid,period_key=$5,status=$6,version=version+1,payload=$7::jsonb,updated_by=$8::uuid,updated_at=now() where domain_key=$1 and record_id=$2::uuid and version=$9 returning *",[domain,id,payload.employeeId??null,payload.departmentId??null,payload.period??payload.payPeriod??null,payload.status??null,JSON.stringify(payload),patch.updatedBy??patch.reviewedBy??patch.assignedBy??patch.createdBy??null,expectedVersion]);return row(q.rows?.[0]);}
 const workforceRepository={
  createPosition:({position})=>insert("workforce_position",position),getPosition:({positionId})=>get("workforce_position",positionId),
  listPositions:({departmentIds,includeArchived=false})=>list("workforce_position",{departmentIds,status:includeArchived?null:"active",limit:500}),
  updatePosition:({positionId,patch,expectedVersion,updatedBy,updatedAt})=>update("workforce_position",positionId,expectedVersion,{...patch,updatedBy,updatedAt}),
  createBudget:({budget})=>insert("workforce_budget",budget),getBudget:({budgetId})=>get("workforce_budget",budgetId),
  listBudgets:({period,departmentIds})=>list("workforce_budget",{period,departmentIds,limit:500}),
  async createRequisitionLink({idempotencyKey,...data}){
   const client=await pool.connect();
   try{
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtext($1))",["workforce-position:"+String(data.positionId||idempotencyKey)]);
    const existing=await client.query("select * from hr_private.domain_records where domain_key='workforce_requisition' and payload->>'positionId'=$1 order by created_at desc limit 1",[data.positionId??null]);
    if(existing.rows?.[0]&&!["closed","cancelled","rejected"].includes(existing.rows[0].status)){await client.query("commit");return row(existing.rows[0]);}
    const id=idFactory(),payload={...data,id,idempotencyKey,version:1};
    const q=await client.query("insert into hr_private.domain_records(domain_key,record_id,department_id,status,version,payload,created_by) values('workforce_requisition',$1::uuid,$2::uuid,$3,$4,$5::jsonb,$6::uuid) returning *",[id,payload.departmentId??null,payload.status??null,1,JSON.stringify(payload),payload.createdBy??payload.updatedBy??null]);
    await client.query("commit");
    return row(q.rows?.[0]);
   }catch(error){try{await client.query("rollback");}catch{}throw error;}
   finally{client.release();}
  },
  async getRequisitionLink({idempotencyKey,positionId}){const q=await pool.query("select * from hr_private.domain_records where domain_key='workforce_requisition' and (($1::text is not null and payload->>'idempotencyKey'=$1) or ($1::text is null and payload->>'positionId'=$2)) order by created_at desc limit 1",[idempotencyKey??null,positionId??null]);return row(q.rows?.[0]);},
  updateRequisitionLink:async({id,...patch})=>{const q=await pool.query("select version from hr_private.domain_records where domain_key='workforce_requisition' and record_id=$1::uuid",[id]);return q.rows?.[0]?update("workforce_requisition",id,q.rows[0].version,patch):null;},
  listOpenRequisitions:({departmentIds})=>list("workforce_requisition",{departmentIds,limit:500})
 };
 const paymentDestinationRepository={
  create:({employeeId,provider,maskedLabel,status,reason,createdBy,createdAt,version=1})=>insert("employee_payment_destination",{employeeId,provider,maskedLabel,status,reason,createdBy,createdAt,version}),
  async getForEmployee({employeeId}){const rows=await list("employee_payment_destination",{employeeId,limit:1});return rows[0]??null;},
  async listForVerification({limit=100}={}){const q=await pool.query("select d.*,e.display_name as employee_name,e.department_id as employee_department_id from hr_private.domain_records d join hr_private.employees e on e.id=d.employee_id where d.domain_key='employee_payment_destination' and d.status='pending_verification' order by d.created_at asc,d.record_id limit $1",[Math.min(200,Math.max(1,limit))]);return (q.rows??[]).map(r=>({...row(r),employeeName:r.employee_name,departmentId:r.employee_department_id}));},
  get:({destinationId})=>get("employee_payment_destination",destinationId),
  update:({destinationId,expectedVersion,patch})=>update("employee_payment_destination",destinationId,expectedVersion,patch),
  async getVerifiedToken({employeeId}){const r=await this.getForEmployee({employeeId});return r?.status==="verified"&&typeof r.beneficiaryToken==="string"?r.beneficiaryToken:null;}
 };
 const paymentStatusRepository={listForEmployees:async({employeeIds,payPeriod})=>{if(!employeeIds?.length)return [];const q=await pool.query("select payload from hr_private.domain_records where domain_key='payroll_payment_status' and employee_id=any($1::uuid[]) and period_key=$2",[employeeIds,payPeriod]);return (q.rows??[]).map(x=>x.payload);},record:({paymentStatus})=>insert("payroll_payment_status",paymentStatus)};
 const payrollAmountRepository={listForPeriod:async({payPeriod,departmentId,departmentIds,limit})=>{const q=await pool.query("select payload from hr_private.domain_records where domain_key='payroll_draft' and period_key=$1 order by created_at desc limit 500",[payPeriod]);const entries=(q.rows??[]).flatMap(r=>r.payload?.entries??[]).filter(e=>(!departmentId||e.departmentId===departmentId)&&(!departmentIds||departmentIds.includes(e.departmentId)));const selected=entries.slice(0,limit);if(!selected.length)return [];const ids=[...new Set(selected.map(e=>e.employeeId))];const employees=await pool.query("select id,display_name from hr_private.employees where id=any($1::uuid[])",[ids]);const names=new Map((employees.rows??[]).map(e=>[e.id,e.display_name]));return selected.map(e=>({...e,displayName:names.get(e.employeeId)??"Employee"}));}};
 const payrollRepository={
  createDraft:async({payPeriod,entries,createdBy,reason,source})=>insert("payroll_draft",{payPeriod,period:payPeriod,entries,createdBy,reason,source,status:"draft",version:1}),
  get:({payrollId})=>get("payroll_draft",payrollId),
  listDrafts:({payPeriod,limit=50})=>list("payroll_draft",{period:payPeriod,limit}),
  reviewDraft:async({payrollId,decision,reason,reviewedBy,expectedVersion,reviewedAt})=>update("payroll_draft",payrollId,expectedVersion,{status:decision,reason,reviewedBy,reviewedAt}),
  submitForApproval:async({payrollId,submittedBy,reason,expectedVersion})=>update("payroll_draft",payrollId,expectedVersion,{status:"pending_approval",submittedBy,reason})
 };
 const attendanceRepository={
  create:({record})=>insert("attendance",record),get:({attendanceId})=>get("attendance",attendanceId),
  async getOpenForEmployee({employeeId}){return (await list("attendance",{employeeId,status:"open",limit:10}))[0]??null;},
  close:({attendanceId,expectedVersion,...patch})=>update("attendance",attendanceId,expectedVersion,{...patch,status:"closed"}),
  async listForEmployee({employeeId,from,to,limit=100}){const rows=await list("attendance",{employeeId,limit});return rows.filter(r=>(!from||r.clockInAt>=from)&&(!to||r.clockInAt<=to));},
  async report({from,to,departmentId,departmentIds,limit=200}){const rows=await list("attendance",{departmentId,departmentIds,limit:500});return rows.filter(r=>(!from||r.clockInAt>=from)&&(!to||r.clockInAt<=to)).slice(0,limit);}
 };
 const shiftRepository={
  create:({shift})=>insert("shift",shift),get:({shiftId})=>get("shift",shiftId),
  list:({departmentId,departmentIds,limit=100})=>list("shift",{departmentId,departmentIds,status:"active",limit}),
  assign:({employeeId,shiftId,...data})=>insert("shift_assignment",{...data,employeeId,shiftId,status:"assigned"})
 };
 const leaveRepository={
  create:data=>insert("leave_request",data),get:({requestId})=>get("leave_request",requestId),
  listForEmployee:({employeeId,limit=100})=>list("leave_request",{employeeId,limit}),
  reconcilePayrollImpact:({impact})=>insert("payroll_leave_impact",impact),
  async listForDepartments({departmentId,departmentIds,status="pending",limit=100}){const rows=await list("leave_request",{departmentId,departmentIds,status,limit});return rows;},
  review:({requestId,expectedVersion,...patch})=>update("leave_request",requestId,expectedVersion,{...patch,status:patch.decision,approvalStatus:patch.decision}),
  async getPayrollImpact({employeeId,payPeriod}){const rows=await list("payroll_leave_impact",{employeeId,period:payPeriod,limit:10});return rows.find(r=>r.approvalStatus==="approved")??null;}
 };
 const leaveBalanceRepository={
  async getForEmployee({employeeId}){return list("leave_balance",{employeeId,limit:100});},
  async set({employeeId,leaveType,days,expectedVersion,updatedBy,updatedAt}){const q=await pool.query("select record_id,version from hr_private.domain_records where domain_key='leave_balance' and employee_id=$1::uuid and payload->>'leaveType'=$2 order by created_at desc limit 1",[employeeId,leaveType]);if(q.rows?.[0])return update("leave_balance",q.rows[0].record_id,expectedVersion,{days,leaveType,employeeId,updatedBy,updatedAt});return insert("leave_balance",{employeeId,leaveType,days,createdBy:updatedBy,version:1});}
 };
 const assetRepository={
  create:({asset})=>insert("asset",asset),get:({assetId})=>get("asset",assetId),
  list:({departmentId,departmentIds,status,limit=100})=>list("asset",{departmentId,departmentIds,status,limit}),
  update:({assetId,expectedVersion,patch})=>update("asset",assetId,expectedVersion,patch)
 };
 const assignmentRepository={
  create:({assignment})=>insert("asset_assignment",assignment),get:({assignmentId})=>get("asset_assignment",assignmentId),
  listForEmployee:({employeeId,limit=100})=>list("asset_assignment",{employeeId,limit}),
  listForAsset:async({assetId,limit=100})=>{const q=await pool.query("select * from hr_private.domain_records where domain_key='asset_assignment' and payload->>'assetId'=$1 order by created_at desc limit $2",[assetId,limit]);return (q.rows??[]).map(row);},
  update:({assignmentId,expectedVersion,patch})=>update("asset_assignment",assignmentId,expectedVersion,patch)
 };
 const performanceRepository={
  createObjective:({objective})=>insert("performance_objective",objective),getObjective:({objectiveId})=>get("performance_objective",objectiveId),
  listObjectives:({employeeId,limit=100})=>list("performance_objective",{employeeId,limit}),
  updateObjective:({objectiveId,expectedVersion,patch})=>update("performance_objective",objectiveId,expectedVersion,patch),
  createReview:({review})=>insert("performance_review",review),getReview:({reviewId})=>get("performance_review",reviewId),
  listReviews:({employeeId,limit=100})=>list("performance_review",{employeeId,limit}),
  updateReview:({reviewId,expectedVersion,patch})=>update("performance_review",reviewId,expectedVersion,patch),
  createProbation:({probation})=>insert("probation",probation),getProbation:({probationId})=>get("probation",probationId),
  updateProbation:({probationId,expectedVersion,patch})=>update("probation",probationId,expectedVersion,patch),
  createDevelopmentPlan:({plan})=>insert("development_plan",plan),listDevelopmentPlans:({employeeId,limit=100})=>list("development_plan",{employeeId,limit}),
  createPromotionRecommendation:({recommendation})=>insert("promotion_recommendation",recommendation),
  listPromotionRecommendations:({employeeId,limit=100})=>list("promotion_recommendation",{employeeId,limit})
 };
 const compensationRepository={create:({compensation})=>insert("payroll_compensation",compensation),listForEmployee:({employeeId,limit=100})=>list("payroll_compensation",{employeeId,limit}),async getEffectiveForEmployee({employeeId,payPeriod}){const rows=await list("payroll_compensation",{employeeId,limit:100});return rows.find(r=>(r.effectiveFrom??"")<=payPeriod+"-31"&&(!r.effectiveTo||r.effectiveTo>=payPeriod+"-01"))??null;}};
 const attendanceApprovalRepository={record:({approval})=>insert("payroll_attendance_approval",approval),async getApprovedPayrollInput({employeeId,payPeriod}){const rows=await list("payroll_attendance_approval",{employeeId,period:payPeriod,limit:10});return rows.find(r=>r.approvalStatus==="approved")??null;}};
 const payslipRepository={
  listForEmployee:({employeeId,limit=24})=>list("payroll_payslip",{employeeId,limit}),
  async createForPayrollEntry({snapshot}={}){
   if(!snapshot||typeof snapshot.payrollId!=="string"||typeof snapshot.employeeId!=="string"||typeof snapshot.payPeriod!=="string")throw new TypeError("A validated payroll payslip snapshot is required.");
   const client=await pool.connect();
   try{
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtext($1))",["payroll-payslip:"+snapshot.payrollId+":"+snapshot.employeeId]);
    const existing=await client.query("select * from hr_private.domain_records where domain_key='payroll_payslip' and employee_id=$1::uuid and period_key=$2 and payload->>'payrollId'=$3 order by created_at limit 1",[snapshot.employeeId,snapshot.payPeriod,snapshot.payrollId]);
    if(existing.rows?.[0]){await client.query("commit");return row(existing.rows[0]);}
    const id=idFactory(),payload={...snapshot,id,version:1};
    const saved=await client.query("insert into hr_private.domain_records(domain_key,record_id,employee_id,department_id,period_key,status,version,payload,created_by) values('payroll_payslip',$1::uuid,$2::uuid,$3::uuid,$4,'published',1,$5::jsonb,$6::uuid) returning *",[id,payload.employeeId,payload.departmentId,payload.payPeriod,JSON.stringify(payload),payload.createdBy]);
    await client.query("commit");
    return row(saved.rows?.[0]);
   }catch(error){try{await client.query("rollback");}catch{}throw error;}
   finally{client.release();}
  }
 };
 const taxProfileRepository={async getForEmployee({employeeId}){const rows=await list("payroll_tax_profile",{employeeId,limit:1});return rows[0]??null;}};
 const onboardingChecklistRepository={
  async getChecklist({employeeId}){const q=await pool.query("select * from hr_private.domain_records where domain_key='employee_onboarding_checklist' and employee_id=$1::uuid order by created_at desc limit 1",[employeeId]);return row(q.rows?.[0]);},
  async updateChecklist({employeeId,items,updatedBy}){const old=await this.getChecklist({employeeId});if(old)return update("employee_onboarding_checklist",old.id,old.version,{items,updatedBy});return insert("employee_onboarding_checklist",{employeeId,items,createdBy:updatedBy});}
 };
 const lifecycleHistoryRepository={listForEmployee:({employeeId,limit=100})=>list("employee_lifecycle_event",{employeeId,limit})};
 const workplaceRequestRepository={
  create:({request})=>insert("workplace_request",{...request,status:"pending"}),
  get:({requestId})=>get("workplace_request",requestId),
  listForEmployee:({employeeId,limit=100})=>list("workplace_request",{employeeId,limit}),
  listForDepartments:({departmentId=null,departmentIds=null,status=null,limit=100})=>list("workplace_request",{departmentId,departmentIds,status,limit}),
  listApprovedExpenseClaims:async({departmentIds=null,limit=100}={})=>{const q=await pool.query("select * from hr_private.domain_records where domain_key='workplace_request' and status='approved' and payload->>'category'='expense' and ($1::uuid[] is null or department_id=any($1::uuid[])) order by updated_at desc nulls last,created_at desc,record_id limit $2",[departmentIds,limit]);return (q.rows??[]).map(row);},
  review:({requestId,expectedVersion,...patch})=>update("workplace_request",requestId,expectedVersion,patch)
 };
 const teamWorkRepository={
  create:({workItem})=>insert("team_work_item",{...workItem,departmentId:workItem.departmentId,status:workItem.status??"todo"}),
  get:({workItemId})=>get("team_work_item",workItemId),
  list:({departmentId=null,departmentIds=null,status=null,limit=100}={})=>list("team_work_item",{departmentId,departmentIds,status,limit}),
  listForAssignee:async({assigneeId,status=null,limit=100})=>{const q=await pool.query("select * from hr_private.domain_records where domain_key=$1 and payload->>'assigneeId'=$2 and ($3::text is null or status=$3) order by created_at desc,record_id limit $4",["team_work_item",assigneeId,status,limit]);return (q.rows??[]).map(row);},
  update:({workItemId,expectedVersion,patch})=>update("team_work_item",workItemId,expectedVersion,patch),
  async updateIdempotently({actorId,operationId,requestHash,workItemId,expectedVersion,patch,auditEvent}={}){
   const client=await pool.connect();
   const replay=record=>{if(record.request_hash!==requestHash)throw Object.assign(new Error("This operation ID was already used for a different task update."),{code:"IDEMPOTENCY_KEY_REUSE"});return record.response_payload;};
   try{
    await client.query("begin");
    await client.query("select pg_advisory_xact_lock(hashtext($1))",["team-work-update:"+actorId+":"+operationId]);
    const prior=await client.query("select request_hash,response_payload from hr_private.team_work_update_operations where actor_id=$1::uuid and operation_id=$2::uuid",[actorId,operationId]);
    if(prior.rows?.[0]){const saved=replay(prior.rows[0]);await client.query("commit");return saved;}
    const current=await client.query("select * from hr_private.domain_records where domain_key='team_work_item' and record_id=$1::uuid for update",[workItemId]);
    if(!current.rows?.[0]){await client.query("commit");return null;}
    if(current.rows[0].version!==expectedVersion)throw Object.assign(new Error("Work item changed. Refresh and retry."),{code:"WORK_ITEM_VERSION_CONFLICT"});
    const previous=current.rows[0],payload={...previous.payload,...patch,id:previous.record_id,version:expectedVersion+1};
    const saved=await client.query("update hr_private.domain_records set employee_id=$3::uuid,department_id=$4::uuid,period_key=$5,status=$6,version=version+1,payload=$7::jsonb,updated_by=$8::uuid,updated_at=now() where domain_key='team_work_item' and record_id=$1::uuid and version=$2 returning *",[workItemId,expectedVersion,payload.employeeId??null,payload.departmentId??null,payload.period??null,payload.status??null,JSON.stringify(payload),actorId]);
    if(!saved.rows?.[0])throw Object.assign(new Error("Work item changed. Refresh and retry."),{code:"WORK_ITEM_VERSION_CONFLICT"});
    // Store and return the exact JSON representation so first responses and JSONB replays have identical types.\n    const response=JSON.parse(JSON.stringify(row(saved.rows[0])));
    await client.query("insert into hr_private.audit_events(actor_id,action,target_id,reason,occurred_at) values($1::uuid,$2,$3,$4,$5::timestamptz)",[auditEvent.actorId,auditEvent.action,String(auditEvent.targetId),auditEvent.reason,auditEvent.occurredAt]);
    await client.query("insert into hr_private.team_work_update_operations(actor_id,operation_id,request_hash,response_payload) values($1::uuid,$2::uuid,$3,$4::jsonb)",[actorId,operationId,requestHash,JSON.stringify(response)]);
    await client.query("commit");
    return response;
   }catch(error){await client.query("rollback").catch(()=>{});throw error;}
   finally{client.release?.();}
  }
 };
 return Object.freeze({workplaceRequestRepository,teamWorkRepository,workforceRepository,paymentDestinationRepository,paymentStatusRepository,payrollAmountRepository,payrollRepository,attendanceRepository,shiftRepository,leaveRepository,leaveBalanceRepository,assetRepository,assignmentRepository,performanceRepository,compensationRepository,attendanceApprovalRepository,payslipRepository,taxProfileRepository,onboardingChecklistRepository,lifecycleHistoryRepository,insert,get,list,update});
}
