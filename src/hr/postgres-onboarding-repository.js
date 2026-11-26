import {randomUUID} from "node:crypto";

const iso=value=>value instanceof Date?value.toISOString():value??null;
const parse=value=>typeof value==="string"?JSON.parse(value):value;
const caseRow=row=>row?Object.freeze({
 id:row.id,handoffId:row.handoff_id,applicationId:row.application_id,offerId:row.offer_id,
 candidateId:row.candidate_id,positionId:row.position_id,departmentId:row.department_id,
 status:row.status,employeeId:row.employee_id,tasks:parse(row.tasks)||[],
 accountProvisioning:parse(row.account_provisioning)||{status:"not_requested"},
 version:row.version,createdAt:iso(row.created_at),approvedBy:row.approved_by,
 approvedAt:iso(row.approved_at)
}):null;
const documentRow=row=>row?Object.freeze({
 id:row.id,onboardingId:row.onboarding_id,fileId:row.file_id,type:row.document_type,
 visibility:row.visibility,uploadedBy:row.uploaded_by,uploadedAt:iso(row.uploaded_at),
 expiresAt:iso(row.expires_at)
}):null;
const equipmentRow=row=>row?Object.freeze({
 id:row.id,onboardingId:row.onboarding_id,employeeId:row.employee_id,assetId:row.asset_id,
 conditionAtHandover:row.condition_at_handover,serialNumber:row.serial_number,
 handedOverBy:row.handed_over_by,handedOverAt:iso(row.handed_over_at),
 employeeAcknowledgementReference:row.employee_acknowledgement_reference,status:row.status,
 conditionAtReturn:row.condition_at_return,returnedBy:row.returned_by,
 returnedAt:iso(row.returned_at),returnReason:row.return_reason
}):null;

/** Dedicated HR onboarding repository. Never accepts the central identity pool. */
export function createPostgresEmployeeOnboardingRepository({pool,idFactory=randomUUID,clock=()=>new Date().toISOString()}={}){
 if(!pool||typeof pool.query!=="function")throw new TypeError("A dedicated HR PostgreSQL pool is required.");
 const getCase=async({onboardingId})=>{
  const q=await pool.query("select * from hr_private.onboarding_cases where id=$1::uuid",[onboardingId]);
  return caseRow(q.rows?.[0]);
 };
 return Object.freeze({
  async getByHandoffId({handoffId}){
   const q=await pool.query("select * from hr_private.onboarding_cases where handoff_id=$1",[handoffId]);
   return caseRow(q.rows?.[0]);
  },
  async createCase({case:record}){
   const q=await pool.query(`insert into hr_private.onboarding_cases
    (id,handoff_id,application_id,offer_id,candidate_id,position_id,department_id,status,
     employee_id,tasks,account_provisioning,version,created_at,approved_by,approved_at)
    values($1,$2,$3,$4,$5,$6,$7::uuid,$8,$9::uuid,$10::jsonb,$11::jsonb,$12,$13,$14::uuid,$15::timestamptz)
    returning *`,[idFactory(),record.handoffId,record.applicationId,record.offerId,record.candidateId,
     record.positionId,record.departmentId,record.status,record.employeeId||null,
     JSON.stringify(record.tasks||[]),JSON.stringify(record.accountProvisioning||{status:"not_requested"}),
     record.version||1,record.createdAt||clock(),record.approvedBy||null,record.approvedAt||null]);
   return caseRow(q.rows?.[0]);
  },
  getCase,
  async updateCase({onboardingId,expectedVersion,patch}){
   const allowed=["status","employeeId","approvedBy","approvedAt","accountProvisioning"];
   if(!patch||Object.keys(patch).some(key=>!allowed.includes(key)))throw new TypeError("Unsupported onboarding case patch.");
   const q=await pool.query(`update hr_private.onboarding_cases set
    status=coalesce($3,status),employee_id=case when $4::boolean then $5::uuid else employee_id end,
    approved_by=case when $6::boolean then $7::uuid else approved_by end,
    approved_at=case when $8::boolean then $9::timestamptz else approved_at end,
    account_provisioning=case when $10::boolean then $11::jsonb else account_provisioning end,
    version=version+1
    where id=$1::uuid and version=$2 returning *`,[
     onboardingId,expectedVersion,patch.status??null,Object.hasOwn(patch,"employeeId"),patch.employeeId??null,
     Object.hasOwn(patch,"approvedBy"),patch.approvedBy??null,Object.hasOwn(patch,"approvedAt"),patch.approvedAt??null,
     Object.hasOwn(patch,"accountProvisioning"),patch.accountProvisioning===undefined?null:JSON.stringify(patch.accountProvisioning)
    ]);
   return caseRow(q.rows?.[0]);
  },
  async listCases({limit=50,departmentIds=null}={}){
   const q=await pool.query(`select * from hr_private.onboarding_cases
    where ($2::uuid[] is null or department_id=any($2::uuid[]))
    order by created_at desc,id limit $1`,[limit,Array.isArray(departmentIds)?departmentIds:null]);
   return (q.rows||[]).map(caseRow);
  },
  async createTask({onboardingId,task}){
   const q=await pool.query(`update hr_private.onboarding_cases set tasks=tasks||jsonb_build_array($2::jsonb),version=version+1
    where id=$1::uuid returning *`,[onboardingId,JSON.stringify(task)]);
   const saved=caseRow(q.rows?.[0]);return saved?.tasks.find(item=>item.key===task?.key)??null;
  },
  async updateTask({onboardingId,taskKey,patch,expectedVersion}){
   const q=await pool.query(`update hr_private.onboarding_cases c set
    tasks=(select coalesce(jsonb_agg(case when t->>'key'=$3 then t||$4::jsonb else t end order by ord),'[]'::jsonb)
      from jsonb_array_elements(c.tasks) with ordinality as x(t,ord)),
    version=version+1
    where c.id=$1::uuid and c.version=$2
      and exists(select 1 from jsonb_array_elements(c.tasks) t where t->>'key'=$3)
    returning c.*`,[onboardingId,expectedVersion,taskKey,JSON.stringify(patch)]);
   const saved=caseRow(q.rows?.[0]);return saved?.tasks.find(item=>item.key===taskKey)??null;
  },
  async listTasks({onboardingId}){
   const record=await getCase({onboardingId});
   return record?.tasks||[];
  },
  async createDocumentRecord({onboardingId,document}){
   const q=await pool.query(`insert into hr_private.onboarding_documents
    (id,onboarding_id,file_id,document_type,visibility,uploaded_by,uploaded_at,expires_at)
    values($1,$2::uuid,$3,$4,$5,$6::uuid,$7::timestamptz,$8::timestamptz) returning *`,
    [idFactory(),onboardingId,document.fileId,document.type,document.visibility,document.uploadedBy,document.uploadedAt||clock(),document.expiresAt||null]);
   return documentRow(q.rows?.[0]);
  },
  async listDocuments({onboardingId}){
   const q=await pool.query("select * from hr_private.onboarding_documents where onboarding_id=$1::uuid order by uploaded_at desc,id",[onboardingId]);
   return (q.rows||[]).map(documentRow);
  },
  async createEquipmentAllocation({onboardingId,employeeId,allocation}){
   const q=await pool.query(`insert into hr_private.onboarding_equipment
    (id,onboarding_id,employee_id,asset_id,condition_at_handover,serial_number,handed_over_by,
     handed_over_at,employee_acknowledgement_reference,status)
    values($1,$2::uuid,$3::uuid,$4,$5,$6,$7::uuid,$8::timestamptz,$9,'allocated') returning *`,
    [idFactory(),onboardingId,employeeId,allocation.assetId,allocation.conditionAtHandover,
     allocation.serialNumber,allocation.handedOverBy,allocation.handedOverAt||clock(),allocation.employeeAcknowledgementReference]);
   return equipmentRow(q.rows?.[0]);
  },
  async listEquipment({onboardingId}){
   const q=await pool.query("select * from hr_private.onboarding_equipment where onboarding_id=$1::uuid order by handed_over_at desc,id",[onboardingId]);
   return (q.rows||[]).map(equipmentRow);
  },
  async updateEquipment({onboardingId,allocationId,patch}){
   if(!patch||Object.keys(patch).some(key=>!["status","conditionAtReturn","returnedBy","returnedAt","returnReason"].includes(key)))throw new TypeError("Unsupported equipment patch.");
   const q=await pool.query(`update hr_private.onboarding_equipment set status=$3,condition_at_return=$4,
    returned_by=$5::uuid,returned_at=$6::timestamptz,return_reason=$7
    where id=$1::uuid and onboarding_id=$2::uuid and status='allocated' returning *`,
    [allocationId,onboardingId,patch.status,patch.conditionAtReturn,patch.returnedBy,patch.returnedAt,patch.returnReason]);
   return equipmentRow(q.rows?.[0]);
  }
 });
}
