import {randomUUID} from "node:crypto";
const parse=v=>typeof v==="string"?JSON.parse(v):v;
const iso=v=>v instanceof Date?v.toISOString():v??null;
const row=r=>r?Object.freeze({
 id:r.id,employeeId:r.employee_id,departmentId:r.department_id,jobTitle:r.job_title,type:r.exit_type,status:r.status,
 requestedEffectiveAt:iso(r.requested_effective_at),noticePeriodDays:r.notice_period_days,reason:r.reason,
 replacementRequired:r.replacement_required,clearanceItems:parse(r.clearance_items)||[],
 finalPayrollReview:parse(r.final_payroll_review)||{status:"pending"},revocation:parse(r.revocation)||{status:"not_started"},
 careers:parse(r.careers)||{status:"not_requested"},decision:r.decision,decisionReason:r.decision_reason,
 decidedBy:r.decided_by,decidedAt:iso(r.decided_at),effectiveAt:iso(r.effective_at),processedAt:iso(r.processed_at),
 createdBy:r.created_by,createdAt:iso(r.created_at),version:r.version
}):null;
const PATCH=new Set(["status","decision","decisionReason","decidedBy","decidedAt","clearanceItems","finalPayrollReview","revocation","careers","effectiveAt","processedAt"]);
export function createPostgresEmployeeExitRepository({pool,idFactory=randomUUID,clock=()=>new Date().toISOString()}={}){
 if(!pool||typeof pool.query!=="function")throw new TypeError("A dedicated HR PostgreSQL pool is required.");
 return Object.freeze({
  async create({exitCase:c}){
   const q=await pool.query(`insert into hr_private.employee_exit_cases
    (id,employee_id,department_id,job_title,exit_type,status,requested_effective_at,notice_period_days,reason,
     replacement_required,clearance_items,final_payroll_review,revocation,careers,created_by,created_at,version)
    values($1,$2::uuid,$3::uuid,$4,$5,$6,$7::timestamptz,$8,$9,$10,$11::jsonb,$12::jsonb,$13::jsonb,$14::jsonb,$15::uuid,$16::timestamptz,$17)
    returning *`,[idFactory(),c.employeeId,c.departmentId,c.jobTitle,c.type,c.status,c.requestedEffectiveAt,c.noticePeriodDays,c.reason,
     c.replacementRequired,JSON.stringify(c.clearanceItems),JSON.stringify(c.finalPayrollReview),JSON.stringify(c.revocation),JSON.stringify(c.careers),c.createdBy,c.createdAt||clock(),c.version||1]);
   return row(q.rows?.[0]);
  },
  async get({exitCaseId}){const q=await pool.query("select * from hr_private.employee_exit_cases where id=$1::uuid",[exitCaseId]);return row(q.rows?.[0]);},
  async update({exitCaseId,expectedVersion,patch}){
   if(!patch||Object.keys(patch).some(k=>!PATCH.has(k)))throw new TypeError("Unsupported employee exit patch.");
   const keys=[...PATCH],vals=[exitCaseId,expectedVersion];
   const sets=keys.map((key,i)=>{
    const present=Object.hasOwn(patch,key),value=patch[key];
    vals.push(key==="clearanceItems"||key==="finalPayrollReview"||key==="revocation"||key==="careers"?(present?JSON.stringify(value):null):(present?value:null));
    const idx=vals.length;
    const json=["clearanceItems","finalPayrollReview","revocation","careers"].includes(key);
    return `${({decisionReason:"decision_reason",decidedBy:"decided_by",decidedAt:"decided_at",clearanceItems:"clearance_items",finalPayrollReview:"final_payroll_review",effectiveAt:"effective_at",processedAt:"processed_at"}[key]||key)}=case when $ ${idx+1}::boolean then $ ${idx+2}${json?"::jsonb":""} else ${({decisionReason:"decision_reason",decidedBy:"decided_by",decidedAt:"decided_at",clearanceItems:"clearance_items",finalPayrollReview:"final_payroll_review",effectiveAt:"effective_at",processedAt:"processed_at"}[key]||key)} end`;
   });
   // Use explicit boolean/value pairs so null can intentionally clear a field.
   const pairs=[],params=[exitCaseId,expectedVersion];
   for(const key of keys){const present=Object.hasOwn(patch,key);params.push(present);let v=patch[key];if(["clearanceItems","finalPayrollReview","revocation","careers"].includes(key)&&present)v=JSON.stringify(v);params.push(present?v:null);const col=({decisionReason:"decision_reason",decidedBy:"decided_by",decidedAt:"decided_at",clearanceItems:"clearance_items",finalPayrollReview:"final_payroll_review",effectiveAt:"effective_at",processedAt:"processed_at"}[key]||key);const cast=["clearance_items","final_payroll_review","revocation","careers"].includes(col)?"::jsonb":(["decided_by"].includes(col)?"::uuid":(["decided_at","effective_at","processed_at"].includes(col)?"::timestamptz":""));pairs.push(`${col}=case when $ ${params.length-1}::boolean then $ ${params.length}${cast} else ${col} end`);}
   const sql=`update hr_private.employee_exit_cases set ${pairs.join(",")},version=version+1 where id=$1::uuid and version=$2 returning *`.replace(/\$ (\d+)/g,"$$$1");
   const q=await pool.query(sql,params);return row(q.rows?.[0]);
  },
  async listDue({at=clock(),limit=100}={}){const q=await pool.query("select * from hr_private.employee_exit_cases where status='approved' and requested_effective_at <= $1::timestamptz order by requested_effective_at,id limit $2",[at,limit]);return(q.rows||[]).map(row);}
 });
}
