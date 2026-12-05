const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const account=r=>r?({id:r.id,email:r.email,displayName:r.display_name,status:r.status,createdAt:r.created_at,lastSeenAt:r.last_seen_at,verifiedAt:r.verified_at,updatedAt:r.updated_at}):null;
const cursorEncode=r=>Buffer.from(r.created_at.toISOString()+"|"+r.id).toString("base64url");
function cursorDecode(value){if(!value)return null;try{const [createdAt,id]=Buffer.from(value,"base64url").toString().split("|");if(!createdAt||!id||!Number.isFinite(Date.parse(createdAt)))throw 0;return {createdAt,id};}catch{fail("INVALID_QUERY","Account cursor is invalid.");}}
export function createPostgresAccountAdministrationRepository({pool,revokeSessions}={}){
 if(!pool||typeof pool.connect!=="function")throw new TypeError("A PostgreSQL pool is required.");
 return Object.freeze({async transaction(work){
  const client=await pool.connect();
  try{
   await client.query("begin");
   const tx={
    async searchAccounts({query="",status=null,limit=50,cursor=null}){
     const values=[],where=[];let n=1;
     if(query){where.push("(email ilike $"+n+" or display_name ilike $"+n+")");values.push("%"+query+"%");n++;}
     if(status){where.push("status=$"+n++);values.push(status);}
     const c=cursorDecode(cursor);if(c){where.push("(created_at,id)<($"+n+"::timestamptz,$"+(n+1)+")");values.push(c.createdAt,c.id);n+=2;}
     values.push(limit+1);
     const q=await client.query("select id,email,display_name,status,created_at,last_seen_at,verified_at,updated_at from identity_private.accounts "+(where.length?"where "+where.join(" and "):"")+" order by created_at desc,id desc limit $"+n,values);
     const rows=q.rows||[],more=rows.length>limit,items=rows.slice(0,limit);
     return {items:items.map(account),nextCursor:more?cursorEncode(items[items.length-1]):null};
    },
    async findAccountByEmail(email){const q=await client.query("select id from identity_private.accounts where lower(email)=lower($1) limit 1",[email]);return q.rows?.[0]||null;},
    async createPendingAccount(a){const q=await client.query("insert into identity_private.accounts(id,email,display_name,status,created_at,created_by) values($1,$2,$3,'invited',$4,$5) returning id,email,display_name,status,created_at,last_seen_at,verified_at,updated_at",[a.id,a.email,a.displayName,a.createdAt,a.createdBy]);return account(q.rows[0]);},
    async findActiveRoleInvitation({accountId,roleId}){const q=await client.query("select id,expires_at from identity_private.invitations where account_id=$1 and invited_role_id=$2::uuid and status='pending' and expires_at>now() order by created_at desc limit 1",[accountId,roleId]);const r=q.rows?.[0];return r?{id:r.id,expiresAt:r.expires_at}:null;},
    async getAssignableRole({roleKey,departmentId=null}){const q=await client.query("select id,role_key,scope,department_id,system_managed from access_private.roles where role_key=$1 and ((scope='global' and $2::text is null) or (scope='department' and department_id=$2)) and system_managed=false and not exists (select 1 from access_private.role_capabilities rc where rc.role_id=access_private.roles.id and rc.capability_key in ('admin:permissions:supermanage','admin:permissions:global')) limit 1",[roleKey,departmentId]);const r=q.rows?.[0];return r?{id:r.id,roleKey:r.role_key,departmentId:r.department_id}:null;},
    async createInvitation(i){const q=await client.query("insert into identity_private.invitations(id,account_id,token_hash,expires_at,created_by,created_at,invited_role_id,invited_department_id,invitation_kind) values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id,account_id,expires_at,created_at,status",[i.id,i.accountId,i.tokenHash,i.expiresAt,i.createdBy,i.createdAt,i.roleId||null,i.departmentId||null,i.roleId?"role":"account"]);const r=q.rows[0];return {id:r.id,accountId:r.account_id,expiresAt:r.expires_at,createdAt:r.created_at,status:r.status};},
    async enqueueInvitationDelivery(x){await client.query("insert into identity_private.invitation_outbox(invitation_id,account_id,delivery_envelope) values($1,$2,$3::jsonb)",[x.invitationId,x.accountId,JSON.stringify(x.deliveryEnvelope)]);},
    async acceptInvitation({tokenHash,subject,email,identityId,acceptedAt}){
     const q=await client.query("select * from identity_private.accept_invitation($1,$2,$3,$4,$5)",[tokenHash,subject,email,identityId,acceptedAt]);
     if(!q.rows?.length){const e=new Error("Invitation is invalid, expired, already used, or does not match the verified email.");e.code="INVITATION_INVALID_OR_EXPIRED";throw e;}
     return account(q.rows[0]);
    },
    async getAccount(id){const q=await client.query("select id,email,display_name,status,created_at,last_seen_at,verified_at,updated_at from identity_private.accounts where id=$1",[id]);return account(q.rows?.[0]);},
    async assertStatusChangeAllowed({account,targetStatus}){
     if(targetStatus==="suspended"||targetStatus==="closed"){
      const q=await client.query("select count(distinct a.account_id)::int as total from access_private.role_assignments a join access_private.role_capabilities c on c.role_id=a.role_id where a.account_id=$1 and a.revoked_at is null and c.capability_key='admin:permissions:supermanage'",[account.id]);
      if((q.rows?.[0]?.total||0)>0){const all=await client.query("select count(distinct a.account_id)::int as total from access_private.role_assignments a join access_private.role_capabilities c on c.role_id=a.role_id join identity_private.accounts i on i.id=a.account_id where a.revoked_at is null and i.status='active' and c.capability_key='admin:permissions:supermanage'");if((all.rows?.[0]?.total||0)<=1)fail("LAST_ROOT_ADMIN","The last active root administrator cannot be suspended or closed.");}
     }
    },
    async updateAccountStatus({accountId,status,changedAt}){const q=await client.query("update identity_private.accounts set status=$2,updated_at=$3 where id=$1 returning id,email,display_name,status,created_at,last_seen_at,verified_at,updated_at",[accountId,status,changedAt]);return account(q.rows?.[0]);},
    async revokeSessions(x){
     const reason=x.reason==="account_closed"?"account_closed":"account_suspended";
     const q=await client.query("select identity_private.revoke_account_sessions($1::text,$2::uuid,$3) as revoked_count",[x.accountId,x.revokedBy||null,reason]);
     return {revokedCount:Number(q.rows?.[0]?.revoked_count||0)};
    },
    async appendAudit(e){await client.query("insert into identity_private.account_security_events(account_id,actor_id,action,reason,metadata,before_state,after_state,occurred_at) values($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8)",[e.targetId,e.actorId,e.action,e.reason,JSON.stringify(e.metadata||{}),e.before?JSON.stringify(e.before):null,e.after?JSON.stringify(e.after):null,e.occurredAt]);},
    async findExternalIdentity({provider,providerSubject}){const q=await client.query("select id from identity_private.external_identities where provider=$1 and provider_subject=$2 and active=true",[provider,providerSubject]);return q.rows?.[0]||null;},
    async consumeProviderAssertion({assertionId,consumedBy,consumedAt}){const q=await client.query("update identity_private.provider_assertions set consumed_at=$2,consumed_by=$3 where assertion_id=$1 and consumed_at is null and expires_at>$2 returning assertion_id",[assertionId,consumedAt,consumedBy]);return Boolean(q.rows?.length);},
    async linkExternalIdentity(x){const q=await client.query("insert into identity_private.external_identities(id,account_id,provider,provider_subject,linked_by,linked_at) values($1,$2,$3,$4,$5,$6) returning id,account_id,provider,provider_subject,active,linked_at",[x.id,x.accountId,x.provider,x.providerSubject,x.linkedBy,x.linkedAt]);const r=q.rows[0];return {id:r.id,accountId:r.account_id,provider:r.provider,providerSubject:r.provider_subject,active:r.active,linkedAt:r.linked_at};},
    async getExternalIdentity({accountId,linkId}){const q=await client.query("select id,account_id,provider,provider_subject,active from identity_private.external_identities where id=$1 and account_id=$2",[linkId,accountId]);const r=q.rows?.[0];return r?{id:r.id,accountId:r.account_id,provider:r.provider,providerSubject:r.provider_subject,active:r.active}:null;},
    async assertUnlinkAllowed({accountId,link}){const q=await client.query("select count(*)::int as total from identity_private.external_identities where account_id=$1 and active=true",[accountId]);if((q.rows?.[0]?.total||0)<=1)fail("LAST_SIGN_IN_METHOD","Cannot unlink the account's last linked external sign-in method.");},
    async unlinkExternalIdentity({accountId,linkId,unlinkedBy,unlinkedAt}){await client.query("update identity_private.external_identities set active=false,unlinked_by=$3,unlinked_at=$4 where id=$1 and account_id=$2 and active=true",[linkId,accountId,unlinkedBy,unlinkedAt]);},
    async getAccountRoles({accountId}){
     const q=await client.query("select a.id as assignment_id,r.role_key,a.department_id,a.assigned_at,a.revoked_at,a.revoked_by from access_private.role_assignments a join access_private.roles r on r.id=a.role_id where a.account_id=$1 order by a.assigned_at desc,a.id",[accountId]);
     return (q.rows||[]).map(r=>({assignmentId:r.assignment_id,roleKey:r.role_key,departmentId:r.department_id,assignedAt:r.assigned_at,revokedAt:r.revoked_at,revokedBy:r.revoked_by,active:!r.revoked_at}));
    },
    async revokeRoleAssignment({accountId,assignmentId,actorId,reason}){
     const current=await client.query("select id from access_private.role_assignments where id=$1::uuid and account_id=$2 and revoked_at is null for update",[assignmentId,accountId]);
     if(!current.rows?.length)fail("ROLE_ASSIGNMENT_NOT_FOUND","Active role assignment was not found for this account.");
     try{
      const q=await client.query("select * from access_private.revoke_role_assignment($1::uuid,$2::text,$3::text)",[assignmentId,actorId,reason]);
      const row=q.rows?.[0];if(!row||row.account_id!==accountId)fail("ROLE_ASSIGNMENT_NOT_FOUND","Active role assignment was not found for this account.");
      return {assignmentId:row.assignment_id,accountId:row.account_id,roleKey:row.role_key,revokedAt:row.revoked_at,revoked:true};
     }catch(error){
      if(error?.code==="23514")fail("LAST_ROOT_ADMIN","The last active root administrator cannot be removed.");
      if(error?.code==="P0002")fail("ROLE_ASSIGNMENT_NOT_FOUND","Active role assignment was not found for this account.");
      throw error;
     }
    },
    async getSecurityHistory({accountId,limit}){const q=await client.query("select id,action,occurred_at,actor_id,metadata from identity_private.account_security_events where account_id=$1 order by occurred_at desc,id desc limit $2",[accountId,limit]);return (q.rows||[]).map(r=>({id:r.id,action:r.action,occurredAt:r.occurred_at,actorId:r.actor_id,ipRiskLabel:r.metadata?.ipRiskLabel??null}));}
   };
   const result=await work(tx);await client.query("commit");return result;
  }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release?.();}
 }});
}
