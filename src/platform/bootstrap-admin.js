import {createHash,randomUUID} from "node:crypto";
const ref=id=>"ref_"+createHash("sha256").update(String(id)).digest("hex");
export async function bootstrapFirstAdministrator({pool,accountId,clock=()=>new Date().toISOString()}={}){
 if(!pool||typeof pool.connect!=="function"||typeof accountId!=="string"||!/^[0-9a-f-]{36}$/i.test(accountId))throw new TypeError("Pool and valid Supabase Auth subject are required.");
 const c=await pool.connect();
 try{
  await c.query("begin");
  const exists=await c.query("select access_private.account_exists($1::uuid) as exists",[accountId]);
  if(exists.rows?.[0]?.exists!==true)throw Object.assign(new Error("Bootstrap identity does not exist in Supabase Auth."),{code:"ACCOUNT_NOT_FOUND"});
  const role=await c.query("select id from access_private.roles where role_key='super-admin' and system_managed=true for update");
  if(!role.rows?.[0])throw new Error("System super-admin role is missing.");
  const own=await c.query("select id from access_private.role_assignments where account_id=$1 and role_id=$2 and revoked_at is null limit 1",[accountId,role.rows[0].id]);
  if(own.rows?.length){await c.query("commit");return {created:false,alreadyBootstrapped:true};}
  const count=await c.query("select count(*)::int as total from access_private.role_assignments where revoked_at is null");
  if(Number(count.rows?.[0]?.total||0)>0)throw Object.assign(new Error("Access control already has active assignments; bootstrap is locked."),{code:"BOOTSTRAP_LOCKED"});
  const reasonHash=createHash("sha256").update("Initial Barkalmo ecosystem administrator bootstrap").digest("hex");
  const assignment=await c.query("insert into access_private.role_assignments(account_id,role_id,department_id,assigned_by,reason_hash) values($1,$2,null,'system-bootstrap',$3) returning id",[accountId,role.rows[0].id,reasonHash]);
  await c.query("insert into audit_private.audit_events(producer_id,product_id,idempotency_key,event_type,category,severity,actor_ref,target_ref,summary,metadata,occurred_at) values('admin-control-plane','admin',$1,'access.bootstrap.completed','access','critical',null,$2,'Initial administrator access bootstrapped',$3::jsonb,$4)",[randomUUID(),ref(accountId),JSON.stringify({roleKey:"super-admin",reasonHash}),clock()]);
  await c.query("commit");return {created:true,assignmentId:assignment.rows[0].id};
 }catch(e){await c.query("rollback");throw e;}finally{c.release?.();}
}
