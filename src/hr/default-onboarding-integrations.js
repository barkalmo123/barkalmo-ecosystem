import {createPrivateHrDocumentAdapter} from "./private-document-adapter.js";
import {createHash} from "node:crypto";
/**
 * In-process, server-only Careers -> HR bridge.
 * Careers records stay in the central pool; HR records stay in the dedicated HR pool.
 */
export function createHrOnboardingIntegrations({pool,centralPool,platform,env=process.env,fetchImpl=fetch}={}){
 if(!centralPool||typeof centralPool.query!=="function")throw new TypeError("Central Ecosystem pool is required for Careers verification.");
 if(!platform?.access?.resolveAccess)throw new TypeError("Trusted platform access is required.");
 const careersAdapter=Object.freeze({
  async getVerifiedAcceptedHireHandoff({handoffId}){
   const q=await centralPool.query(`select h.id,h.application_id,h.offer_id,h.applicant_id,h.department_id,h.position_id,
      h.status,o.status as offer_status,o.responded_at
     from careers_private.hire_handoffs h
     join careers_private.offers o on o.id=h.offer_id and o.application_id=h.application_id
     join careers_private.applications a on a.id=h.application_id and a.applicant_id=h.applicant_id
     where h.id=$1::uuid and h.status='pending_hr_onboarding' and o.status='accepted'
       and o.responded_at is not null
     limit 1`,[handoffId]);
   const row=q.rows?.[0];if(!row)return null;
   return Object.freeze({status:"pending_hr_onboarding",handoffId:row.id,applicationId:row.application_id,
    offerId:row.offer_id,applicantId:row.applicant_id,positionId:row.position_id||"unassigned",
    departmentId:row.department_id,acceptedOffer:{status:"accepted",respondedAt:row.responded_at}});
  },
  async listPendingHireHandoffs(){
   const q=await centralPool.query(`select h.id as "handoffId",h.application_id as "applicationId",
      h.offer_id as "offerId",h.department_id as "departmentId",h.position_id as "positionId",
      h.status,h.created_at as "acceptedAt"
     from careers_private.hire_handoffs h
     join careers_private.offers o on o.id=h.offer_id
     where h.status in ('awaiting_hr_routing','pending_hr_onboarding') and o.status='accepted'
     order by h.created_at asc limit 100`);
   return q.rows||[];
  },
  async routeHireHandoff({handoffId,departmentId,positionId,routedBy}){
   const q=await centralPool.query("update careers_private.hire_handoffs set department_id=$2::uuid,position_id=$3,status='pending_hr_onboarding',routed_by=$4::uuid,routed_at=now(),updated_at=now() where id=$1::uuid and status='awaiting_hr_routing' returning id as \"handoffId\",department_id as \"departmentId\",position_id as \"positionId\",status,routed_at as \"routedAt\"",[handoffId,departmentId,positionId||"unassigned",routedBy]);
   return q.rows?.[0]||null;
  },
  async markHireHandoffReceived({handoffId}){
   const q=await centralPool.query("update careers_private.hire_handoffs set status='received_by_hr',received_at=coalesce(received_at,now()),updated_at=now() where id=$1::uuid and status='pending_hr_onboarding' returning id,status",[handoffId]);
   return q.rows?.[0]||null;
  },
  async markHireHandoffCompleted({handoffId,actorId}){
   if(typeof actorId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(actorId))throw new TypeError("A verified HR actor UUID is required.");
   const client=await centralPool.connect();
   try{
    await client.query("begin");
    const current=await client.query("select h.id,h.application_id,h.status,o.status as offer_status,a.stage,a.version from careers_private.hire_handoffs h join careers_private.offers o on o.id=h.offer_id join careers_private.applications a on a.id=h.application_id where h.id=$1::uuid for update of h,a",[handoffId]);
    if(!current.rowCount)throw Object.assign(new Error("Accepted hire handoff was not found."),{code:"HIRE_HANDOFF_NOT_FOUND"});
    const row=current.rows[0];
    if(row.status==="completed"&&row.stage==="hired"){await client.query("commit");return {id:row.id,status:"completed",applicationStage:"hired"};}
    if(row.status!=="received_by_hr"||row.offer_status!=="accepted"||row.stage!=="offered")throw Object.assign(new Error("HR receipt and accepted offer are required before completing the hire."),{code:"HIRE_HANDOFF_NOT_READY"});
    const done=await client.query("update careers_private.hire_handoffs set status='completed',completed_at=now(),updated_at=now() where id=$1::uuid and status='received_by_hr' returning id",[handoffId]);
    if(!done.rowCount)throw Object.assign(new Error("Hire handoff changed before completion."),{code:"HIRE_HANDOFF_CONFLICT"});
    const app=await client.query("update careers_private.applications set stage='hired',version=version+1,updated_at=now() where id=$1::uuid and stage='offered' and version=$2 returning id,stage,version",[row.application_id,row.version]);
    if(!app.rowCount)throw Object.assign(new Error("Application stage changed before hire completion."),{code:"HIRE_APPLICATION_CONFLICT"});
    await client.query("insert into careers_private.application_stage_history(application_id,previous_stage,next_stage,actor_id,internal_note) values($1,'offered','hired',$2,'HR onboarding approved; employee record created')",[row.application_id,actorId]);
    await client.query("commit");return {id:row.id,status:"completed",applicationStage:"hired"};
   }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release?.();}
  }
 });
 const identityAdapter=Object.freeze({
  async isVerifiedCandidate({accountId,candidateId}){
   const subject=accountId||candidateId;
   const q=await centralPool.query("select 1 from identity_private.accounts where id=$1::text and status='active' and verified_at is not null limit 1",[subject]);
   return q.rowCount===1;
  },
  async createActivationInvitation({actor,employeeId,candidateId,idempotencyKey}={}){
   if(typeof platform.identityService?.inviteEmployeeRoleFromHr!=="function")throw Object.assign(new Error("HR employee role invitation service is not configured."),{code:"IDENTITY_INVITATION_FAILED"});
   const q=await centralPool.query("select email from identity_private.accounts where id=$1::text and status='active' and verified_at is not null limit 1",[candidateId]);
   const email=q.rows?.[0]?.email;if(typeof email!=="string"||!email.includes("@"))throw Object.assign(new Error("Verified candidate account was not found."),{code:"IDENTITY_VERIFICATION_REQUIRED"});
   const result=await platform.identityService.inviteEmployeeRoleFromHr({actor,email,reason:"Employee onboarding activation "+String(idempotencyKey||employeeId||"")});
   return {invitationId:result.invitation?.id||null,deliveryStatus:result.invitation?.deliveryStatus||"queued"};
  },
  async revokeAllSessions({employeeId,actorId}={}){
   if(!pool||typeof pool.query!=="function"||typeof employeeId!=="string"||typeof actorId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(actorId))throw Object.assign(new Error("The dedicated HR pool, employee and verified HR actor are required."),{code:"IDENTITY_REVOCATION_UNAVAILABLE"});
   const employee=await pool.query("select account_id from hr_private.employees where id=$1::uuid and account_id is not null limit 1",[employeeId]);
   const accountId=employee.rows?.[0]?.account_id;
   if(!accountId)return {revokedSessions:0,accountLinked:false};
   const revoked=await centralPool.query("select identity_private.revoke_account_sessions($1::uuid,$2::uuid,'account_suspended') as revoked_count",[accountId,actorId]);
   return {revokedSessions:Number(revoked.rows?.[0]?.revoked_count||0),accountLinked:true};
  }
 });
 const productAccessAdapter=Object.freeze({
  async revokeEmployeeMemberships({employeeId,actorId}={}){
   if(!pool||typeof pool.query!=="function"||typeof employeeId!=="string"||typeof actorId!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(actorId))throw Object.assign(new Error("The dedicated HR pool, employee and verified HR actor are required."),{code:"PRODUCT_ACCESS_REVOCATION_UNAVAILABLE"});
   const employee=await pool.query("select account_id from hr_private.employees where id=$1::uuid and account_id is not null limit 1",[employeeId]);
   const accountId=employee.rows?.[0]?.account_id;if(!accountId)return {revokedMemberships:0,accountLinked:false};
   const reasonHash=createHash("sha256").update("employment_exit:"+employeeId).digest("hex");
   const result=await centralPool.query("update access_private.role_assignments a set revoked_at=coalesce(a.revoked_at,now()),revoked_by=$2,revoke_reason_hash=$3 from access_private.roles r where r.id=a.role_id and a.account_id=$1::text and a.revoked_at is null and r.role_key='employee' returning a.id",[accountId,actorId,reasonHash]);
   return {revokedMemberships:result.rowCount||0,accountLinked:true};
  }
 });
 const documentAdapter=createPrivateHrDocumentAdapter({env,fetchImpl});
 return Object.freeze({careersAdapter,careersServiceActor:{accountId:"barkalmo-careers-service"},
  identityAdapter,productAccessAdapter,documentAdapter});
}
