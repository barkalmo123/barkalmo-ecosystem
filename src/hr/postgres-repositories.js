import {randomUUID} from "node:crypto";

const iso=value=>value instanceof Date?value.toISOString():value??null;
const departmentRow=r=>r?Object.freeze({
 id:r.id,name:r.name,code:r.code,description:r.description,status:r.status,version:r.version,
 createdAt:iso(r.created_at),createdBy:r.created_by,updatedAt:iso(r.updated_at),archivedAt:iso(r.archived_at)
}):null;
const employeeRow=r=>r?Object.freeze({
 id:r.id,accountId:r.account_id,exitCaseId:r.exit_case_id,employeeNumber:r.employee_number,positionId:r.position_id,
 hireHandoffId:r.hire_handoff_id,displayName:r.display_name,departmentId:r.department_id,
 jobTitle:r.job_title,publicTeamRoleKey:r.public_team_role_key??null,managerEmployeeId:r.manager_employee_id,employmentType:r.employment_type,
 status:r.status,startDate:r.start_date,effectiveAt:iso(r.effective_at),statusReason:r.status_reason,
 departmentTransferReason:r.department_transfer_reason,departmentTransferredAt:iso(r.department_transferred_at),
 departmentTransferredBy:r.department_transferred_by,version:r.version,createdAt:iso(r.created_at),
 createdBy:r.created_by,updatedAt:iso(r.updated_at)
}):null;

export function createPostgresHrRepositories({pool,idFactory=randomUUID,clock=()=>new Date().toISOString()}={}){
 if(!pool||typeof pool.query!=="function")throw new TypeError("A dedicated HR PostgreSQL pool is required.");
 const departmentRepository=Object.freeze({
  async create({department}){
   const q=await pool.query(`insert into hr_private.departments
    (id,name,code,description,status,version,created_at,created_by)
    values($1,$2,$3,$4,'active',1,$5,$6) returning *`,
    [idFactory(),department.name,department.code,department.description||"",clock(),department.createdBy]);
   return departmentRow(q.rows?.[0]);
  },
  async get({departmentId,code}={}){
   if(!departmentId&&!code)return null;
   const q=await pool.query("select * from hr_private.departments where ($1::uuid is not null and id=$1::uuid) or ($2::text is not null and code=$2) limit 1",[departmentId||null,code||null]);
   return departmentRow(q.rows?.[0]);
  },
  async list({includeArchived=false}={}){
   const q=await pool.query("select * from hr_private.departments where ($1::boolean or status='active') order by name",[includeArchived===true]);
   return (q.rows||[]).map(departmentRow);
  },
  async update({departmentId,patch,expectedVersion,updatedAt,updatedBy}){
   const q=await pool.query(`update hr_private.departments set
    name=coalesce($3,name),description=coalesce($4,description),version=version+1,
    updated_at=$5,updated_by=$6 where id=$1::uuid and version=$2 and status='active'
    returning *`,[departmentId,expectedVersion,patch.name??null,patch.description??null,updatedAt,updatedBy]);
   return departmentRow(q.rows?.[0]);
  },
  async archive({departmentId,expectedVersion,archivedAt,archivedBy,reason}){
   const q=await pool.query(`update hr_private.departments set status='archived',version=version+1,
    archived_at=$3,archived_by=$4,archive_reason=$5 where id=$1::uuid and version=$2 and status='active'
    returning *`,[departmentId,expectedVersion,archivedAt,archivedBy,reason]);
   return departmentRow(q.rows?.[0]);
  }
 });
 const employeeRepository=Object.freeze({
  async create({employee}){
   const q=await pool.query(`insert into hr_private.employees
    (id,account_id,employee_number,position_id,hire_handoff_id,display_name,department_id,job_title,
     manager_employee_id,employment_type,status,start_date,effective_at,status_reason,version,created_at,created_by)
    values($1,$2,$3,$4,$5,$6,$7::uuid,$8,$9,$10,$11,$12,$13,$14,1,$15,$16) returning *`,
    [idFactory(),employee.accountId||null,employee.employeeNumber||null,employee.positionId||null,
     employee.hireHandoffId||null,employee.displayName,employee.departmentId,employee.jobTitle,
     employee.managerEmployeeId||null,employee.employmentType,employee.status,employee.startDate||null,
     employee.effectiveAt||null,employee.statusReason||null,employee.createdAt||clock(),employee.createdBy]);
   return employeeRow(q.rows?.[0]);
  },
  async get({employeeId}){
   const q=await pool.query("select * from hr_private.employees where id=$1::uuid",[employeeId]);
   return employeeRow(q.rows?.[0]);
  },
  async linkAccount({employeeId,accountId,actorId,reason,expectedVersion}){
   const client=await pool.connect();
   try{await client.query("begin");
    const q=await client.query(`update hr_private.employees set account_id=$2::uuid,updated_at=now(),updated_by=$3,version=version+1 where id=$1::uuid and account_id is null and version=$4 returning *`,[employeeId,accountId,actorId,expectedVersion]);
    if(!q.rows?.[0]){const current=await client.query("select account_id,version from hr_private.employees where id=$1::uuid",[employeeId]);if(!current.rows?.length){const e=new Error("Employee record was not found.");e.code="EMPLOYEE_NOT_FOUND";throw e;}if(current.rows[0].account_id){const e=new Error("This employee is already linked to an account.");e.code="EMPLOYEE_ALREADY_LINKED";throw e;}const e=new Error("Employee changed since it was loaded. Refresh and retry.");e.code="EMPLOYEE_VERSION_CONFLICT";throw e;}
    await client.query(`insert into hr_private.audit_events(actor_id,action,target_id,reason,occurred_at) values($1::uuid,'employee.account_linked',$2,$3,now())`,[actorId,employeeId,reason]);
    await client.query("commit");return employeeRow(q.rows[0]);
   }catch(error){await client.query("rollback").catch(()=>{});if(error?.code==="23505"){const e=new Error("That Ecosystem account is already linked to another employee.");e.code="ACCOUNT_ALREADY_LINKED";throw e;}throw error;}finally{client.release?.();}
  },
  async getByAccountId({accountId}){
   const q=await pool.query("select * from hr_private.employees where account_id=$1::uuid",[accountId]);
   return employeeRow(q.rows?.[0]);
  },
  async list({limit=50,departmentId=null,departmentIds=null}={}){
   const q=await pool.query(`select * from hr_private.employees
    where ($2::uuid is null or department_id=$2::uuid)
      and ($3::uuid[] is null or department_id=any($3::uuid[]))
    order by created_at desc,id limit $1`,
    [limit,departmentId,Array.isArray(departmentIds)?departmentIds:null]);
   return (q.rows||[]).map(employeeRow);
  },
  async updateLifecycle({employeeId,expectedVersion,patch}){
   const q=await pool.query(`update hr_private.employees set status=$3,effective_at=$4::timestamptz,
    status_reason=$5,updated_at=$6,exit_case_id=case when $7::boolean then $8::uuid else exit_case_id end,
    version=version+1 where id=$1::uuid and version=$2 returning *`,
    [employeeId,expectedVersion,patch.status,patch.effectiveAt,patch.statusReason,patch.updatedAt,
     Object.hasOwn(patch,"exitCaseId"),patch.exitCaseId??null]);
   return employeeRow(q.rows?.[0]);
  },
  async transferDepartment({employeeId,departmentId,positionId,managerEmployeeId,expectedVersion,reason,updatedAt,updatedBy}){
   const q=await pool.query(`update hr_private.employees set department_id=$3::uuid,
    position_id=$4::uuid,manager_employee_id=$5::uuid,
    job_title=coalesce((select payload->>'title' from hr_private.domain_records where domain_key='workforce_position' and record_id=$4::uuid),job_title),
    department_transfer_reason=$6,department_transferred_at=$7::timestamptz,
    department_transferred_by=$8,updated_at=$7::timestamptz,updated_by=$8,version=version+1
    where id=$1::uuid and version=$2 returning *`,
    [employeeId,expectedVersion,departmentId,positionId??null,managerEmployeeId??null,reason,updatedAt,updatedBy]);
   return employeeRow(q.rows?.[0]);
  }
 });
 const auditRepository=Object.freeze({
  async list({limit=100}={}){const q=await pool.query('select id,actor_id as "actorId",action,target_id as "targetId",reason,occurred_at as "occurredAt" from hr_private.audit_events order by occurred_at desc,id desc limit $1',[Math.min(500,Math.max(1,limit))]);return q.rows||[];},
  async append(event){
   await pool.query(`insert into hr_private.audit_events(actor_id,action,target_id,reason,occurred_at)
    values($1::uuid,$2,$3,$4,$5::timestamptz)`,
    [event.actorId,event.action,String(event.targetId),event.reason,event.occurredAt||clock()]);
  }
 });
 return Object.freeze({departmentRepository,employeeRepository,auditRepository});
}
