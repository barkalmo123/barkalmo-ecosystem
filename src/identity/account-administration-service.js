import {createHash,randomBytes} from "node:crypto";
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const text=v=>typeof v==="string"&&v.trim().length>0;
const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{2,99}$/;
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const safeAccount=({id,email,displayName,status,createdAt,lastSeenAt,verifiedAt,updatedAt})=>({id,email,displayName,status,createdAt,lastSeenAt,verifiedAt,updatedAt});
export function createAccountAdministrationService({repository,resolveAccess,verifyProviderAssertion,idFactory,sealInvitationToken,tokenFactory=()=>randomBytes(32).toString("base64url"),clock=()=>new Date().toISOString(),invitationTtlHours=72}={}){
 if(!repository||typeof repository.transaction!=="function"||typeof resolveAccess!=="function"|| typeof verifyProviderAssertion!=="function"||typeof idFactory!=="function"||typeof sealInvitationToken!=="function"||typeof tokenFactory!=="function")throw new TypeError("Identity repository, trusted access resolver, ID factory and invitation-token sealer are required.");
 async function actorContext(actor,capability){
  if(!actor||!text(actor.accountId))fail("AUTH_REQUIRED","Verified account identity is required.");
  const access=await resolveAccess({accountId:actor.accountId});
  if(!access||!Array.isArray(access.capabilities)||!access.capabilities.includes(capability))fail("FORBIDDEN","You do not have permission for this account operation.");
  return actor.accountId;
 }
 async function audit(tx,event){if(typeof tx.appendAudit!=="function")fail("AUDIT_UNAVAILABLE","Identity audit storage is required.");await tx.appendAudit({...event,occurredAt:clock()});}
 function reason(value){if(!text(value)||value.trim().length>500)fail("INVALID_REASON","A reason of up to 500 characters is required.");return value.trim();}
 return Object.freeze({
  async acceptInvitation({actor,token}={}){
   if(!actor||!text(actor.accountId)||!text(actor.verifiedIdentity?.email)||actor.verifiedIdentity?.emailVerified!==true)fail("VERIFIED_EMAIL_REQUIRED","Sign in with a verified email address before accepting this invitation.");
   if(!text(token)||token.length<32||token.length>256)fail("INVALID_INVITATION_TOKEN","Invitation token is invalid or expired.");
   const tokenHash=createHash("sha256").update(token,"utf8").digest("hex");
   return repository.transaction(async tx=>{
    if(typeof tx.acceptInvitation!=="function")fail("IDENTITY_ADAPTER_UNAVAILABLE","Invitation acceptance is not configured.");
    const accepted=await tx.acceptInvitation({tokenHash,subject:actor.accountId,email:actor.verifiedIdentity.email.trim().toLowerCase(),identityId:idFactory(),acceptedAt:clock()});
    if(!accepted)fail("INVITATION_INVALID_OR_EXPIRED","Invitation is invalid, expired, already used, or does not match your verified email.");
    await audit(tx,{actorId:actor.accountId,action:"identity.invitation.accepted",targetId:accepted.id,reason:"Verified Supabase Auth invitation acceptance",metadata:{provider:"supabase-auth"}});
    return {account:safeAccount(accepted),accepted:true};
   });
  },
  async listAccounts({actor,query="",status=null,limit=50,cursor=null}={}){
   await actorContext(actor,"admin:accounts:read");
   if(typeof query!=="string"||query.length>120||cursor!==null&&(!text(cursor)||cursor.length>1000)||status!==null&&!["invited","active","suspended","closed"].includes(status)||!Number.isInteger(limit)||limit<1||limit>100)fail("INVALID_QUERY","Account search filters are invalid.");
   return repository.transaction(async tx=>{const result=await tx.searchAccounts({query:query.trim(),status,limit,cursor});return {accounts:(result.items||[]).map(safeAccount),nextCursor:result.nextCursor??null};});
  },
  async inviteExistingAccountRole({actor,email,roleKey,departmentId=null,reason:why}={}){
   const actorId=await actorContext(actor,"admin:accounts:manage");if(!text(email)||!EMAIL.test(email.trim())||email.length>254||!text(roleKey)||!/^[a-z][a-z0-9-]{2,39}$/.test(roleKey))fail("INVALID_INVITATION","A valid existing-account email and role key are required.");why=reason(why);
   return repository.transaction(async tx=>{
    if(typeof tx.findAccountByEmail!=="function"||typeof tx.getAssignableRole!=="function"||typeof tx.createInvitation!=="function"||typeof tx.enqueueInvitationDelivery!=="function")fail("IDENTITY_ADAPTER_UNAVAILABLE","Role invitation adapter is unavailable.");
    const found=await tx.findAccountByEmail(email.trim().toLowerCase());if(!found)fail("ACCOUNT_NOT_FOUND","No existing Barkalmo account matches this email. Ask the person to register first.");
    const account=await tx.getAccount(found.id);if(!account||account.status!=="active")fail("ACCOUNT_NOT_ACTIVE","The existing account must be active and email-verified before a role can be invited.");
    const role=await tx.getAssignableRole({roleKey,departmentId});if(!role)fail("ROLE_NOT_ASSIGNABLE","The requested role does not exist, is system-managed, or has an invalid scope.");
    const invitationId=idFactory(),createdAt=clock(),expiresAt=new Date(Date.parse(createdAt)+invitationTtlHours*3600000).toISOString(),token=tokenFactory();
    if(!text(token)||token.length<32||token.length>256)fail("INVITATION_TOKEN_UNAVAILABLE","A cryptographically strong invitation token could not be generated.");
    const tokenHash=createHash("sha256").update(token,"utf8").digest("hex");
    const invitation=await tx.createInvitation({id:invitationId,accountId:account.id,tokenHash,expiresAt,createdBy:actorId,createdAt,roleId:role.id,departmentId:role.departmentId});
    const deliveryEnvelope=await sealInvitationToken({token,accountId:account.id,invitationId:invitation.id,expiresAt});
    if(!deliveryEnvelope||typeof deliveryEnvelope!=="object"||Array.isArray(deliveryEnvelope))fail("INVITATION_DELIVERY_UNAVAILABLE","Encrypted invitation delivery is not configured.");
    await tx.enqueueInvitationDelivery({accountId:account.id,invitationId:invitation.id,deliveryEnvelope,expiresAt});
    await audit(tx,{actorId,action:"identity.account.role_invited",targetId:account.id,reason:why,metadata:{invitationId:invitation.id,roleKey:role.roleKey,departmentId:role.departmentId}});
    return {account:safeAccount(account),invitation:{id:invitation.id,expiresAt,roleKey:role.roleKey,deliveryStatus:"queued"}};
   });
  },
  async inviteEmployeeRoleFromHr({actor,email,reason:why}={}){
   const actorId=await actorContext(actor,"hr:onboarding:account:activate");
   if(!text(email)||!EMAIL.test(email.trim())||email.length>254)fail("INVALID_INVITATION","A valid existing-account email is required.");
   why=reason(why);
   return repository.transaction(async tx=>{
    if(typeof tx.findAccountByEmail!=="function"||typeof tx.getAssignableRole!=="function"||typeof tx.createInvitation!=="function"||typeof tx.enqueueInvitationDelivery!=="function")fail("IDENTITY_ADAPTER_UNAVAILABLE","HR employee role invitation adapter is unavailable.");
    const found=await tx.findAccountByEmail(email.trim().toLowerCase());if(!found)fail("ACCOUNT_NOT_FOUND","No existing Barkalmo account matches this candidate.");
    const account=await tx.getAccount(found.id);if(!account||account.status!=="active"||!account.verifiedAt)fail("ACCOUNT_NOT_ACTIVE","The candidate account must be active and verified.");
    const role=await tx.getAssignableRole({roleKey:"employee",departmentId:null});if(!role)fail("ROLE_NOT_ASSIGNABLE","The Employee role is not available for assignment.");
    const existing=typeof tx.findActiveRoleInvitation==="function"?await tx.findActiveRoleInvitation({accountId:account.id,roleId:role.id}):null;
    if(existing)return {account:safeAccount(account),invitation:{id:existing.id,expiresAt:existing.expiresAt,roleKey:"employee",deliveryStatus:"already_queued"}};
    const invitationId=idFactory(),createdAt=clock(),expiresAt=new Date(Date.parse(createdAt)+invitationTtlHours*3600000).toISOString(),token=tokenFactory();
    if(!text(token)||token.length<32||token.length>256)fail("INVITATION_TOKEN_UNAVAILABLE","A cryptographically strong invitation token could not be generated.");
    const tokenHash=createHash("sha256").update(token,"utf8").digest("hex");
    const invitation=await tx.createInvitation({id:invitationId,accountId:account.id,tokenHash,expiresAt,createdBy:actorId,createdAt,roleId:role.id,departmentId:null});
    const deliveryEnvelope=await sealInvitationToken({token,accountId:account.id,invitationId:invitation.id,expiresAt});
    if(!deliveryEnvelope||typeof deliveryEnvelope!=="object"||Array.isArray(deliveryEnvelope))fail("INVITATION_DELIVERY_UNAVAILABLE","Encrypted invitation delivery is not configured.");
    await tx.enqueueInvitationDelivery({accountId:account.id,invitationId:invitation.id,deliveryEnvelope,expiresAt});
    await audit(tx,{actorId,action:"identity.hr_employee_role_invited",targetId:account.id,reason:why,metadata:{invitationId:invitation.id,roleKey:"employee"}});
    return {account:safeAccount(account),invitation:{id:invitation.id,expiresAt,roleKey:"employee",deliveryStatus:"queued"}};
   });
  },
  async inviteAccount({actor,email,displayName,reason:why}={}){
   const actorId=await actorContext(actor,"admin:accounts:manage");if(!text(email)||!EMAIL.test(email.trim())||email.length>254||!text(displayName)||displayName.trim().length>100)fail("INVALID_INVITATION","A valid email and display name are required.");why=reason(why);
   return repository.transaction(async tx=>{
    if(typeof tx.findAccountByEmail!=="function"||typeof tx.createPendingAccount!=="function"||typeof tx.createInvitation!=="function"||typeof tx.enqueueInvitationDelivery!=="function")fail("IDENTITY_ADAPTER_UNAVAILABLE","Invitation adapter is unavailable.");
    if(await tx.findAccountByEmail(email.trim().toLowerCase()))fail("ACCOUNT_EXISTS","An account already exists for this email. Use the existing account workflow.");
    const account=await tx.createPendingAccount({id:idFactory(),email:email.trim().toLowerCase(),displayName:displayName.trim(),status:"invited",createdAt:clock(),createdBy:actorId});
    const invitationId=idFactory();
    const createdAt=clock();
    const expiresAt=new Date(Date.parse(createdAt)+invitationTtlHours*3600000).toISOString();
    const token=tokenFactory();
    if(!text(token)||token.length<32||token.length>256)fail("INVITATION_TOKEN_UNAVAILABLE","A cryptographically strong invitation token could not be generated.");
    const tokenHash=createHash("sha256").update(token,"utf8").digest("hex");
    const invitation=await tx.createInvitation({id:invitationId,accountId:account.id,tokenHash,expiresAt,createdBy:actorId,createdAt});
    const deliveryEnvelope=await sealInvitationToken({token,accountId:account.id,invitationId:invitation.id,expiresAt});
    if(!deliveryEnvelope||typeof deliveryEnvelope!=="object"||Array.isArray(deliveryEnvelope))fail("INVITATION_DELIVERY_UNAVAILABLE","Encrypted invitation delivery is not configured.");
    await tx.enqueueInvitationDelivery({accountId:account.id,invitationId:invitation.id,deliveryEnvelope,expiresAt});
    await audit(tx,{actorId,action:"identity.account.invited",targetId:account.id,reason:why,metadata:{invitationId:invitation.id}});
    return {account:safeAccount(account),invitation:{id:invitation.id,expiresAt:invitation.expiresAt,deliveryStatus:"queued"}};
   });
  },
  async setAccountStatus({actor,accountId,status,reason:why}={}){
   const actorId=await actorContext(actor,"admin:accounts:manage");if(!ID.test(accountId)||!["active","suspended","closed"].includes(status))fail("INVALID_STATUS","Account and target status are invalid.");why=reason(why);if(accountId===actorId&&status!=="active")fail("SELF_LOCKOUT_BLOCKED","Administrators cannot suspend or close their own account.");
   return repository.transaction(async tx=>{
    const account=await tx.getAccount(accountId);if(!account)fail("ACCOUNT_NOT_FOUND","Account was not found.");
    if(account.status==="closed")fail("ACCOUNT_CLOSED","Closed accounts cannot be reactivated through this endpoint.");
    if(account.status===status)return safeAccount(account);
    if(typeof tx.assertStatusChangeAllowed!=="function"||typeof tx.updateAccountStatus!=="function")fail("IDENTITY_ADAPTER_UNAVAILABLE","Account status policy is unavailable.");
    await tx.assertStatusChangeAllowed({actorId,account,targetStatus:status});
    const updated=await tx.updateAccountStatus({accountId,status,changedBy:actorId,changedAt:clock(),reason:why});
    if(typeof tx.revokeSessions!=="function")fail("IDENTITY_ADAPTER_UNAVAILABLE","Session revocation adapter is unavailable.");
    if(status==="suspended"||status==="closed")await tx.revokeSessions({accountId,revokedBy:actorId,reason:status==="closed"?"account_closed":"account_suspended"});
    await audit(tx,{actorId,action:"identity.account.status_changed",targetId:accountId,reason:why,before:{status:account.status},after:{status}});
    return safeAccount(updated);
   });
  },
  async linkExternalIdentity({actor,accountId,provider,providerAssertion,reason:why}={}){
   const actorId=await actorContext(actor,"admin:accounts:manage");if(!ID.test(accountId)||!["google","facebook","microsoft","github","apple"].includes(provider)||!text(providerAssertion)||providerAssertion.length>4096)fail("INVALID_IDENTITY_LINK","Account, supported provider and one-time provider assertion are required.");why=reason(why);
   return repository.transaction(async tx=>{
    const account=await tx.getAccount(accountId);if(!account)fail("ACCOUNT_NOT_FOUND","Account was not found.");
    const verified=await verifyProviderAssertion({provider,providerAssertion,accountId,actorId,expectedAudience:"barkalmo-account-link"});const providerSubject=verified?.subject;
    if(!verified||verified.verified!==true||!text(providerSubject)||providerSubject.length>255||verified.accountId!==accountId||!text(verified.assertionId))fail("PROVIDER_SUBJECT_UNVERIFIED","A valid, one-time provider assertion bound to this account is required.");
    if(typeof tx.findExternalIdentity!=="function"||await tx.findExternalIdentity({provider,providerSubject}))fail("IDENTITY_ALREADY_LINKED","This external identity is already linked.");
    if(typeof tx.consumeProviderAssertion!=="function"||!await tx.consumeProviderAssertion({assertionId:verified.assertionId,consumedBy:actorId,consumedAt:clock()}))fail("PROVIDER_SUBJECT_UNVERIFIED","Provider assertion is expired or already used.");
    if(typeof tx.linkExternalIdentity!=="function")fail("IDENTITY_ADAPTER_UNAVAILABLE","External identity linking is unavailable.");
    const link=await tx.linkExternalIdentity({id:idFactory(),accountId,provider,providerSubject,linkedBy:actorId,linkedAt:clock()});
    await audit(tx,{actorId,action:"identity.external_identity.linked",targetId:accountId,reason:why,metadata:{provider,linkId:link.id}});
    return {id:link.id,accountId,provider,linkedAt:link.linkedAt};
   });
  },
  async unlinkExternalIdentity({actor,accountId,linkId,reason:why}={}){
   const actorId=await actorContext(actor,"admin:accounts:manage");if(!ID.test(accountId)||!ID.test(linkId))fail("INVALID_IDENTITY_LINK","Account and identity link IDs are invalid.");why=reason(why);
   return repository.transaction(async tx=>{
    if(typeof tx.getExternalIdentity!=="function"||typeof tx.unlinkExternalIdentity!=="function")fail("IDENTITY_ADAPTER_UNAVAILABLE","External identity unlinking is unavailable.");
    const link=await tx.getExternalIdentity({accountId,linkId});if(!link||!link.active)fail("IDENTITY_LINK_NOT_FOUND","Active external identity link was not found.");
    if(typeof tx.assertUnlinkAllowed!=="function")fail("IDENTITY_ADAPTER_UNAVAILABLE","Identity recovery policy is unavailable.");
    await tx.assertUnlinkAllowed({accountId,link});
    await tx.unlinkExternalIdentity({accountId,linkId,unlinkedBy:actorId,unlinkedAt:clock()});
    await audit(tx,{actorId,action:"identity.external_identity.unlinked",targetId:accountId,reason:why,metadata:{provider:link.provider,linkId}});
    return {id:linkId,accountId,unlinked:true};
   });
  },
  async listAccountRoles({actor,accountId}={}){
   await actorContext(actor,"admin:accounts:read");if(!ID.test(accountId))fail("ACCOUNT_NOT_FOUND","Account ID is invalid.");
   return repository.transaction(async tx=>{
    if(typeof tx.getAccountRoles!=="function")fail("IDENTITY_ADAPTER_UNAVAILABLE","Role assignment lookup is unavailable.");
    const account=await tx.getAccount(accountId);if(!account)fail("ACCOUNT_NOT_FOUND","Account was not found.");
    const access=await resolveAccess({accountId:actor.accountId});\n    const canRevoke=Array.isArray(access?.capabilities)&&access.capabilities.includes("admin:permissions:manage");\n    return (await tx.getAccountRoles({accountId})).map(role=>({...role,canRevoke}));
   });
  },
  async revokeAccountRole({actor,accountId,assignmentId,reason:why}={}){
   const actorId=await actorContext(actor,"admin:permissions:manage");
   const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
   if(!ID.test(accountId)||!UUID.test(assignmentId||""))fail("INVALID_ROLE_ASSIGNMENT","Account and role assignment IDs are invalid.");
   why=reason(why);
   return repository.transaction(async tx=>{
    if(typeof tx.revokeRoleAssignment!=="function")fail("IDENTITY_ADAPTER_UNAVAILABLE","Role revocation is unavailable.");
    const account=await tx.getAccount(accountId);if(!account)fail("ACCOUNT_NOT_FOUND","Account was not found.");
    const revoked=await tx.revokeRoleAssignment({accountId,assignmentId,actorId,reason:why});
    if(!revoked)fail("ROLE_ASSIGNMENT_NOT_FOUND","Active role assignment was not found for this account.");
    return revoked;
   });
  },
  async getAccountSecurityHistory({actor,accountId,limit=50}={}){
   await actorContext(actor,"admin:accounts:read");if(!ID.test(accountId)||!Number.isInteger(limit)||limit<1||limit>100)fail("INVALID_QUERY","Account and history limit are invalid.");
   return repository.transaction(async tx=>{if(typeof tx.getSecurityHistory!=="function")fail("IDENTITY_ADAPTER_UNAVAILABLE","Security history is unavailable.");const events=await tx.getSecurityHistory({accountId,limit});return events.map(({id,action,occurredAt,actorId,ipRiskLabel})=>({id,action,occurredAt,actorId,ipRiskLabel}));});
  }
 });
}
