const fail=(code,message,status=400)=>{throw Object.assign(new Error(message),{code,status});};
const map=row=>row?({maxLifetimeSeconds:Number(row.max_lifetime_seconds),policyVersion:"policy-"+String(row.policy_version),version:Number(row.policy_version),updatedAt:row.updated_at,updatedBy:row.updated_by}):null;
export function createPostgresOfflineCompanyLeasePolicyRepository({pool}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function")throw new TypeError("A transaction-capable PostgreSQL pool is required.");
 return Object.freeze({
  async getCurrent(){
   const q=await pool.query("select max_lifetime_seconds,policy_version,updated_at,updated_by from identity_private.offline_company_lease_policy where policy_id=1");
   return map(q.rows?.[0]);
  },
  async update({maxLifetimeSeconds,expectedVersion,actorAccountId,updatedAt}={}){
   const client=await pool.connect();
   try{
    await client.query("begin");
    const current=await client.query("select max_lifetime_seconds,policy_version from identity_private.offline_company_lease_policy where policy_id=1 for update");
    const row=current.rows?.[0];
    if(!row)fail("LEASE_POLICY_NOT_INITIALIZED","The offline lease policy has not been initialized.",503);
    if(Number(row.policy_version)!==expectedVersion)fail("STALE_LEASE_POLICY","The lease policy changed; refresh before saving.",409);
    const changed=await client.query("update identity_private.offline_company_lease_policy set max_lifetime_seconds=$1,policy_version=policy_version+1,updated_by=$2,updated_at=$3 where policy_id=1 returning max_lifetime_seconds,policy_version,updated_at,updated_by",[maxLifetimeSeconds,actorAccountId,updatedAt]);
    await client.query("insert into identity_private.account_security_events(account_id,actor_id,action,reason,metadata,before_state,after_state,occurred_at) values($1,$2,'offline_company.lease_policy.updated','Offline Company lease policy updated',$3::jsonb,$4::jsonb,$5::jsonb,$6)",
     [actorAccountId,actorAccountId,JSON.stringify({maxLifetimeSeconds}),JSON.stringify({maxLifetimeSeconds:Number(row.max_lifetime_seconds),policyVersion:Number(row.policy_version)}),JSON.stringify({maxLifetimeSeconds,policyVersion:Number(changed.rows[0].policy_version)}),updatedAt]);
    await client.query("commit");
    return map(changed.rows[0]);
   }catch(error){await client.query("rollback").catch(()=>{});throw error;}
   finally{client.release?.();}
  }
 });
}
