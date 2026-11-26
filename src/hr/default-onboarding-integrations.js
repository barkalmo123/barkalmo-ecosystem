/**
 * In-process, server-only Careers -> HR bridge.
 * Careers records stay in the central pool; HR records stay in the dedicated HR pool.
 */
export function createHrOnboardingIntegrations({centralPool,platform}={}){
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
      h.created_at as "acceptedAt"
     from careers_private.hire_handoffs h
     join careers_private.offers o on o.id=h.offer_id
     where h.status='pending_hr_onboarding' and o.status='accepted'
     order by h.created_at asc limit 100`);
   return q.rows||[];
  },
  async markHireHandoffReceived({handoffId}){
   const q=await centralPool.query("update careers_private.hire_handoffs set status='received_by_hr',received_at=coalesce(received_at,now()),updated_at=now() where id=$1::uuid and status='pending_hr_onboarding' returning id,status",[handoffId]);
   return q.rows?.[0]||null;
  }
 });
 const identityAdapter=Object.freeze({
  async isVerifiedCandidate({accountId}){
   const q=await centralPool.query("select 1 from auth.users where id=$1::uuid and email_confirmed_at is not null limit 1",[accountId]);
   return q.rowCount===1;
  },
  async createActivationInvitation(){
   throw Object.assign(new Error("Employee activation invitation integration is not configured."),{code:"IDENTITY_INVITATION_FAILED"});
  },
  async revokeAllSessions(){
   throw Object.assign(new Error("Identity session revocation integration is not configured."),{code:"IDENTITY_REVOCATION_UNAVAILABLE"});
  }
 });
 const documentAdapter=Object.freeze({
  async getPrivateFile(){
   throw Object.assign(new Error("Private HR document storage and malware scanning are not configured."),{code:"DOCUMENT_STORAGE_NOT_CONFIGURED"});
  }
 });
 return Object.freeze({careersAdapter,careersServiceActor:{accountId:"barkalmo-careers-service"},
  identityAdapter,documentAdapter});
}
