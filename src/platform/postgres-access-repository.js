import {bootstrapFirstAdministrator} from "./bootstrap-admin.js";
import {createHash,randomUUID} from "node:crypto";
const ref=id=>id? "ref_"+createHash("sha256").update(String(id)).digest("hex"):null;
const ROLE_SELECT=`select r.id,r.role_key,r.name,r.description,r.scope,r.department_id,r.system_managed,r.version,r.created_at,r.updated_at,coalesce(array_agg(distinct rc.capability_key) filter(where rc.capability_key is not null),array[]::text[]) as capabilities,coalesce(array_agg(distinct am.module_id) filter(where am.module_id is not null),array[]::text[]) as module_ids from access_private.roles r left join access_private.role_capabilities rc on rc.role_id=r.id left join access_private.role_module_scopes rms on rms.role_id=r.id left join access_private.analytics_module_catalog am on am.module_id=rms.module_id and am.active=true`;
function roleRow(r){return {id:r.id,key:r.role_key,name:r.name,description:r.description,scope:r.scope,departmentId:r.department_id,systemManaged:r.system_managed,version:r.version,createdAt:r.created_at,updatedAt:r.updated_at,capabilities:r.capabilities||[],moduleIds:r.module_ids||[]};}
function assignmentRow(r){return {id:r.id,accountId:r.account_id,roleId:r.role_id,roleKey:r.role_key,roleName:r.role_name,departmentId:r.department_id,assignedAt:r.assigned_at};}
const summaryFor=action=>({"access.role.created":"Access role created","access.role.updated":"Access role updated","access.role.assigned":"Access role assigned","access.role.revoked":"Access role revoked","access.bootstrap.completed":"Initial administrator access bootstrapped"}[action]||"Access control changed");
export function createPostgresAccessRepository({pool,clock=()=>new Date().toISOString()}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function")throw new TypeError("A transaction-capable PostgreSQL pool is required.");
 async function resolveAccess({accountId}={}){
  const q=await pool.query(`select coalesce(array_agg(distinct rc.capability_key) filter(where rc.capability_key is not null),array[]::text[]) as capabilities,
   coalesce(jsonb_agg(distinct jsonb_build_object('key',r.role_key,'name',r.name)) filter(where r.role_key is not null),'[]'::jsonb) as roles
   from access_private.role_assignments a join access_private.roles r on r.id=a.role_id
   left join access_private.role_capabilities rc on rc.role_id=r.id
   where a.account_id=$1 and a.revoked_at is null
   and not exists (select 1 from identity_private.external_identities ei join identity_private.accounts ia on ia.id=ei.account_id where ei.provider='supabase-auth' and ei.provider_subject=$1 and (ei.active=false or ia.status<>'active'))`,[accountId]);
  const row=q.rows?.[0]||{};return {capabilities:row.capabilities||[],roles:row.roles||[]};
 }
 async function resolveDepartmentScope({accountId}={}){
  const q=await pool.query(`select coalesce(bool_or(r.scope='global'),false) as all_departments,
   coalesce(array_agg(distinct a.department_id) filter(where r.scope='department'),array[]::text[]) as department_ids
   from access_private.role_assignments a join access_private.roles r on r.id=a.role_id
   where a.account_id=$1 and a.revoked_at is null
   and not exists (select 1 from identity_private.external_identities ei join identity_private.accounts ia on ia.id=ei.account_id where ei.provider='supabase-auth' and ei.provider_subject=$1 and (ei.active=false or ia.status<>'active'))`,[accountId]);
  return {allDepartments:q.rows?.[0]?.all_departments===true,departmentIds:q.rows?.[0]?.department_ids||[]};
 }

 async function resolveModuleScope({accountId}={}){
  const q=await pool.query("select coalesce(array_agg(distinct am.module_id) filter(where am.module_id is not null),array[]::text[]) as module_ids from access_private.role_assignments a join access_private.roles r on r.id=a.role_id join access_private.role_capabilities rc on rc.role_id=r.id and rc.capability_key in ('analytics:ecosystem:read','analytics:ecosystem:analyze','analytics:reports:export','analytics:analysis:upload','analytics:analysis:review') left join access_private.role_module_scopes rms on rms.role_id=r.id left join access_private.analytics_module_catalog am on am.module_id=rms.module_id and am.active=true where a.account_id=$1 and a.revoked_at is null and not exists (select 1 from identity_private.external_identities ei join identity_private.accounts ia on ia.id=ei.account_id where ei.provider='supabase-auth' and ei.provider_subject=$1 and (ei.active=false or ia.status<>'active'))",[accountId]);
  return {moduleIds:q.rows?.[0]?.module_ids||[]};
 }
 async function getAnalyticsModules(moduleIds){
  if(!Array.isArray(moduleIds)||!moduleIds.length)return [];
  const q=await pool.query("select module_id from access_private.analytics_module_catalog where active=true and module_id=any($1::text[])",[moduleIds]);
  return q.rows||[];
 }
 async function verifyTargetAccount(accountId){
  if(typeof accountId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(accountId))return false;
  const q=await pool.query("select access_private.account_exists($1::uuid) as exists",[accountId]);
  return q.rows?.[0]?.exists===true;
 }
 async function isIdentityActive({accountId}={}){
  const q=await pool.query(`select exists(select 1 from identity_private.external_identities ei join identity_private.accounts ia on ia.id=ei.account_id where ei.provider='supabase-auth' and ei.provider_subject=$1 and ei.active=true and ia.status='active') as active`,[accountId]);
  return q.rows?.[0]?.active===true;
 }
 async function authorize(route,identity){
  if(route?.authenticationRequired&&(!identity||typeof identity.subject!=="string"))return {allowed:false};
  if(route?.authenticationRequired&&route?.id!=="identity-invitation-accept"&&!await isIdentityActive({accountId:identity.subject}))return {allowed:false};
  if(!route?.requiredCapabilities?.length)return {allowed:!route?.authenticationRequired||!!identity};
  if(!identity?.subject)return {allowed:false};
  const access=await resolveAccess({accountId:identity.subject});
  return {allowed:route.requiredCapabilities.every(c=>access.capabilities.includes(c))};
 }
 async function rateLimit({route,identity,producerId}={}){
  const windowSeconds=60,limit=route?.id==="audit-event-ingest"?120:route?.methods?.some(m=>m!=="GET")?30:90;
  const principal=identity?.subject||producerId||"anonymous";
  const bucketKey=String(route?.id||"unknown")+":"+String(principal).slice(0,160);
  const q=await pool.query(`insert into access_private.rate_limit_buckets(bucket_key,window_started_at,request_count,expires_at)
   values($1,now(),1,now()+interval '2 minutes')
   on conflict(bucket_key) do update set
    request_count=case when access_private.rate_limit_buckets.window_started_at <= now()-($2 * interval '1 second') then 1 else access_private.rate_limit_buckets.request_count+1 end,
    window_started_at=case when access_private.rate_limit_buckets.window_started_at <= now()-($2 * interval '1 second') then now() else access_private.rate_limit_buckets.window_started_at end,
    expires_at=now()+interval '2 minutes',updated_at=now()
   returning request_count,window_started_at`,[bucketKey,windowSeconds]);
  const row=q.rows?.[0],count=Number(row?.request_count||0),retry=Math.max(1,Math.ceil(windowSeconds-(Date.now()-Date.parse(row.window_started_at))/1000));
  return {allowed:count<=limit,retryAfterSeconds:retry};
 }
 async function readAdminOverview({departmentIds=null}={}) {
  const scoped=Array.isArray(departmentIds);
  const ids=scoped?departmentIds:[];
  const q=await pool.query(`select
   (select count(*)::int from identity_private.accounts ia
    where ia.status='active' and ($1::boolean or exists(
     select 1 from access_private.role_assignments a join access_private.roles r on r.id=a.role_id
     where a.account_id=ia.id and a.revoked_at is null and
      (r.scope='global' or (r.scope='department' and a.department_id=any($2::text[])))
    ))) as active_accounts,
   (select count(*)::int from access_private.roles r
    where $1::boolean or r.scope='global' or (r.scope='department' and r.department_id=any($2::text[]))) as active_roles,
   (select count(*)::int from access_private.role_assignments a join access_private.roles r on r.id=a.role_id
    where a.revoked_at is null and ($1::boolean or r.scope='global' or a.department_id=any($2::text[]))) as active_assignments,
   (select count(distinct a.account_id)::int from access_private.role_assignments a
    join access_private.role_capabilities rc on rc.role_id=a.role_id
    join identity_private.accounts ia on ia.id=a.account_id
    where a.revoked_at is null and ia.status='active' and rc.capability_key='admin:dashboard:read'
     and ($1::boolean or a.department_id=any($2::text[]))) as active_administrators`,[!scoped,ids]);
  const row=q.rows?.[0]||{};
  return {status:"healthy",updatedAt:clock(),counts:{
   activeAccounts:Number(row.active_accounts||0),activeRoles:Number(row.active_roles||0),
   activeAssignments:Number(row.active_assignments||0),activeAdministrators:Number(row.active_administrators||0)
  }};
 }
 async function listRoles({allDepartments=false,departmentIds=[]}={}){
  const q=await pool.query(ROLE_SELECT+` where (($1::boolean and true) or (r.scope='department' and r.department_id=any($2::text[]))) group by r.id order by r.scope,r.name`,[allDepartments,departmentIds]);
  return (q.rows||[]).map(roleRow);
 }
 async function listAssignments({accountId=null,allDepartments=false,departmentIds=[]}={}){
  const q=await pool.query(`select a.id,a.account_id,a.role_id,a.department_id,a.assigned_at,r.role_key,r.name as role_name
   from access_private.role_assignments a join access_private.roles r on r.id=a.role_id
   where a.revoked_at is null and (($1::boolean and true) or (r.scope='department' and a.department_id=any($2::text[])))
   and ($3::text is null or a.account_id=$3)
   order by a.assigned_at desc limit 200`,[allDepartments,departmentIds,accountId]);
  return (q.rows||[]).map(assignmentRow);
 }
 async function getCapabilities(keys){
  if(!Array.isArray(keys)||!keys.length)return [];
  const q=await pool.query("select capability_key,assignable from access_private.capability_catalog where capability_key=any($1::text[])",[keys]);
  return q.rows||[];
 }
 async function transaction(work){
  const client=await pool.connect();
  const tx={
   lockBootstrap:async()=>{await client.query("select id from access_private.roles where role_key='super-admin' and system_managed=true for update");const q=await client.query("select count(*)::int as total from access_private.role_assignments where revoked_at is null");return q.rows?.[0]?.total||0;},
   getRole:async({roleId})=>{const q=await client.query(ROLE_SELECT+" where r.id=$1 group by r.id",[roleId]);return q.rows?.[0]?roleRow(q.rows[0]):null;},
   createRole:async({role})=>{const q=await client.query(`insert into access_private.roles(role_key,name,description,scope,department_id,created_by) values($1,$2,$3,$4,$5,$6) returning id`,[role.key,role.name,role.description||"",role.scope,role.departmentId||null,role.createdBy]);const id=q.rows[0].id;if(role.capabilities.length)await client.query("insert into access_private.role_capabilities(role_id,capability_key) select $1,unnest($2::text[])",[id,role.capabilities]);if(role.moduleIds?.length)await client.query("insert into access_private.role_module_scopes(role_id,module_id,granted_by) select $1,unnest($2::text[]),$3",[id,role.moduleIds,role.createdBy]);return await tx.getRole({roleId:id});},
   updateRole:async({roleId,version,role,updatedBy})=>{const q=await client.query(`update access_private.roles set name=$3,description=$4,version=version+1,updated_by=$5,updated_at=$6 where id=$1 and version=$2 and system_managed=false returning id`,[roleId,version,role.name,role.description||"",updatedBy,clock()]);if(!q.rowCount)throw Object.assign(new Error("Role was changed or is system-managed."),{code:"STALE_ROLE_VERSION"});await client.query("delete from access_private.role_capabilities where role_id=$1",[roleId]);if(role.capabilities.length)await client.query("insert into access_private.role_capabilities(role_id,capability_key) select $1,unnest($2::text[])",[roleId,role.capabilities]);await client.query("delete from access_private.role_module_scopes where role_id=$1",[roleId]);if(role.moduleIds?.length)await client.query("insert into access_private.role_module_scopes(role_id,module_id,granted_by) select $1,unnest($2::text[]),$3",[roleId,role.moduleIds,updatedBy]);return await tx.getRole({roleId});},
   listRoles:async scope=>{const q=await client.query(ROLE_SELECT+` where (($1::boolean and true) or (r.scope='department' and r.department_id=any($2::text[]))) group by r.id order by r.scope,r.name`,[scope.allDepartments,scope.departmentIds]);return (q.rows||[]).map(roleRow);},
   listAssignments:async scope=>{const q=await client.query(`select a.id,a.account_id,a.role_id,a.department_id,a.assigned_at,r.role_key,r.name as role_name from access_private.role_assignments a join access_private.roles r on r.id=a.role_id where a.revoked_at is null and (($1::boolean and true) or (r.scope='department' and a.department_id=any($2::text[]))) and ($3::text is null or a.account_id=$3) order by a.assigned_at desc limit 200`,[scope.allDepartments,scope.departmentIds,scope.accountId||null]);return (q.rows||[]).map(assignmentRow);},
   assignRole:async({targetAccountId,roleId,departmentId,assignedBy,reasonHash})=>{const q=await client.query(`insert into access_private.role_assignments(account_id,role_id,department_id,assigned_by,reason_hash) values($1,$2,$3,$4,$5) returning id,account_id,role_id,department_id,assigned_at`,[targetAccountId,roleId,departmentId||null,assignedBy,reasonHash]);return q.rows[0];},
   getAssignment:async({assignmentId})=>{const q=await client.query(`select a.id,a.account_id,a.role_id,a.department_id,a.assigned_at,r.role_key,r.name as role_name,r.scope,coalesce(array_agg(rc.capability_key) filter(where rc.capability_key is not null),array[]::text[]) as capabilities from access_private.role_assignments a join access_private.roles r on r.id=a.role_id left join access_private.role_capabilities rc on rc.role_id=r.id where a.id=$1 and a.revoked_at is null group by a.id,r.id`,[assignmentId]);return q.rows?.[0]||null;},
   revokeAssignment:async({assignmentId,revokedBy,reasonHash})=>{const q=await client.query("update access_private.role_assignments set revoked_at=$2,revoked_by=$3,revoke_reason_hash=$4 where id=$1 and revoked_at is null returning id,account_id,role_id,department_id",[assignmentId,clock(),revokedBy,reasonHash]);return q.rows?.[0]||null;},
   countActiveSuperAdmins:async()=>{const q=await client.query(`select count(distinct a.account_id)::int as total from access_private.role_assignments a join access_private.role_capabilities c on c.role_id=a.role_id where a.revoked_at is null and c.capability_key='admin:permissions:supermanage'`);return q.rows?.[0]?.total||0;},
   appendAudit:async(e)=>{const meta={...(e.metadata||{}),reasonHash:e.reasonHash||null};await client.query(`insert into audit_private.audit_events(producer_id,product_id,idempotency_key,event_type,category,severity,actor_ref,target_ref,department_id,summary,metadata,occurred_at) values('admin-control-plane','admin',$1,$2,'access',$3,$4,$5,$6,$7,$8::jsonb,$9)`,[randomUUID(),e.action,e.severity||"info",ref(e.actorId),ref(e.targetId),e.departmentId||null,summaryFor(e.action),JSON.stringify(meta),clock()]);}
  };
  try{await client.query("begin");const result=await work(tx);await client.query("commit");return result;}
  catch(error){await client.query("rollback");if(error?.code==="23505")throw Object.assign(new Error("This role or assignment already exists."),{code:"ALREADY_EXISTS"});throw error;}
  finally{client.release?.();}
 }
 async function bootstrapFirstAdmin(accountId){return bootstrapFirstAdministrator({pool,accountId,clock});}

 async function revokeDepartmentAssignments({accountId,departmentId,revokedBy,reason}={}) {
  if(typeof accountId!=="string"||!accountId||typeof departmentId!=="string"||!departmentId||typeof revokedBy!=="string"||!revokedBy||typeof reason!=="string"||!reason.trim()) throw Object.assign(new Error("Verified account, department, actor and reason are required."),{code:"INVALID_DEPARTMENT_ACCESS_REVOCATION"});
  const client=await pool.connect();
  const reasonHash=createHash("sha256").update(reason.trim()).digest("hex");
  try {
   await client.query("begin");
   const changed=await client.query(`update access_private.role_assignments a
    set revoked_at=$4,revoked_by=$3,revoke_reason_hash=$5
    from access_private.roles r
    where a.role_id=r.id and a.account_id=$1::uuid and a.department_id=$2
      and r.scope='department' and a.revoked_at is null
    returning a.id,a.role_id`,[accountId,departmentId,revokedBy,clock(),reasonHash]);
   if(changed.rowCount) await client.query(`insert into audit_private.audit_events
    (producer_id,product_id,idempotency_key,event_type,category,severity,actor_ref,target_ref,department_id,summary,metadata,occurred_at)
    values('admin-control-plane','admin',$1,'access.department_assignments_revoked','access','warning',$2,$3,$4,$5,$6::jsonb,$7)`,
    [randomUUID(),ref(revokedBy),ref(accountId),departmentId,"Department-scoped access revoked after employee transfer",JSON.stringify({revokedCount:changed.rowCount,reasonHash}),clock()]);
   await client.query("commit");
   return {revokedCount:changed.rowCount||0,departmentId};
  } catch(error) { await client.query("rollback"); throw error; }
  finally { client.release?.(); }
 }
 return Object.freeze({resolveAccess,resolveDepartmentScope,resolveModuleScope,getAnalyticsModules,verifyTargetAccount,isIdentityActive,authorize,rateLimit,listRoles,listAssignments,getCapabilities,readAdminOverview,transaction,revokeDepartmentAssignments,bootstrapFirstAdmin});
}
