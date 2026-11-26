/** HR onboarding receiver. Careers remains the source of candidate/offer records. */
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const text=v=>typeof v==="string"&&v.trim().length>0;
const obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const RIGHTS=Object.freeze({receive:"hr:onboarding:receive",manage:"hr:onboarding:manage",documents:"hr:onboarding:documents:manage",equipment:"hr:onboarding:equipment:manage",activate:"hr:onboarding:account:activate",read:"hr:onboarding:read"});
const EMPLOYMENT_TYPES=new Set(["full_time","part_time","contract","intern","temporary"]);
const EMPLOYMENT_FIELDS=new Set(["displayName","employeeNumber","jobTitle","employmentType","startDate","managerEmployeeId","departmentId"]);
const validDateOnly=value=>typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+"T00:00:00Z"))&&new Date(value+"T00:00:00Z").toISOString().slice(0,10)===value;
const TASKS=["personal_details","employment_contract","tax_and_payroll_details","equipment_handover","security_and_access_training","role_training","policy_acknowledgements","manager_induction","department_induction"];
export function createEmployeeOnboardingService({repository,employeeRepository,departmentRepository,careersAdapter,careersServiceActor,identityAdapter,documentAdapter,authorization,audit,departmentScopeResolver,lifecycleEventPublisher=null,lifecycleEventActor=null,clock=()=>new Date()}={}){
 if(!repository||!employeeRepository||!departmentRepository||!careersAdapter||!careersServiceActor||!text(careersServiceActor.accountId)||!identityAdapter||!documentAdapter||typeof authorization!=="function"||typeof audit!=="function")throw new TypeError("Onboarding, employee, department, Careers, identity, document, authorization and audit adapters are required.");
 for(const m of ["getByHandoffId","createCase","getCase","updateCase","listCases","createTask","updateTask","listTasks","createDocumentRecord","listDocuments","createEquipmentAllocation","listEquipment","updateEquipment"])if(typeof repository[m]!=="function")throw new TypeError("repository."+m+" is required.");
 for(const m of ["create","get"])if(typeof employeeRepository[m]!=="function")throw new TypeError("employeeRepository."+m+" is required.");
 const permit=async(actor,right)=>{if(!actor||!text(actor.accountId))fail("AUTH_REQUIRED","Verified account required.");let ok=false;try{ok=await authorization({actor,permission:right});}catch{}if(ok!==true)fail("FORBIDDEN","Permission denied.");};
 const log=async(actor,action,targetId,reason)=>audit({actorId:actor.accountId,action,targetId,reason,occurredAt:clock().toISOString()});
 const caseOf=async id=>{const c=await repository.getCase({onboardingId:id});if(!c)fail("ONBOARDING_NOT_FOUND","Onboarding record not found.");return c;};
 const departmentScope=async actor=>{if(typeof departmentScopeResolver!=="function")fail("FORBIDDEN","Trusted department scope is not configured.");let s;try{s=await departmentScopeResolver({actor});}catch{}if(!s||typeof s.allDepartments!=="boolean"||(!s.allDepartments&&(!Array.isArray(s.departmentIds)||s.departmentIds.length===0)))fail("FORBIDDEN","Onboarding department scope could not be established.");return s;};
 const permitDepartment=async(actor,departmentId)=>{const s=await departmentScope(actor);if(!s.allDepartments&&!s.departmentIds.includes(departmentId))fail("FORBIDDEN","Onboarding record is outside your assigned departments.");return s;};
 const validVersion=v=>Number.isSafeInteger(v)&&v>0;
 const emitLifecycle=async(employee,eventType,sourceReference)=>{if(!lifecycleEventPublisher||typeof lifecycleEventPublisher.publish!=="function"||!lifecycleEventActor?.accountId)return "not_configured";try{await lifecycleEventPublisher.publish({actor:lifecycleEventActor,event:{employeeId:employee.id,eventType,lifecycleVersion:employee.version,status:employee.status,departmentId:employee.departmentId??null,positionId:employee.positionId??null,managerEmployeeId:employee.managerEmployeeId??null,effectiveAt:employee.effectiveAt??null,sourceReference:sourceReference??null,idempotencyKey:employee.id+":v"+employee.version}});return "recorded";}catch(error){try{await audit({actorId:lifecycleEventActor.accountId,action:"employee.lifecycle_event_pending",targetId:employee.id,reason:eventType+":"+(error?.code??"OUTBOX_UNAVAILABLE"),occurredAt:clock().toISOString()});}catch{}return "pending_reconciliation";}};
 return Object.freeze({permissions:RIGHTS,requiredTasks:TASKS,
  async listAcceptedHireHandoffs({actor}){
   await permit(actor,RIGHTS.receive);
   if(typeof careersAdapter.listPendingHireHandoffs!=="function")fail("CAREERS_VERIFICATION_UNAVAILABLE","Careers handoff queue is not configured.");
   const scope=await departmentScope(actor);
   const items=await careersAdapter.listPendingHireHandoffs();
   return Object.freeze((items||[]).filter(item=>item.status==="awaiting_hr_routing"?scope.allDepartments===true:(scope.allDepartments||scope.departmentIds.includes(item.departmentId))));
  },
  async listActiveDepartments({actor}){
   await permit(actor,RIGHTS.receive);
   const scope=await departmentScope(actor);
   const items=await departmentRepository.list({includeArchived:false});
   return Object.freeze((items||[]).filter(item=>item.status==="active"&&(scope.allDepartments||scope.departmentIds.includes(item.id))));
  },
  async routeAcceptedHireHandoff({actor,handoffId,departmentId,positionId=null,reason}){
   await permit(actor,RIGHTS.receive);
   if(!text(handoffId)||!text(reason)||! /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(departmentId||"")||(positionId!==null&&(!text(positionId)||positionId.length>120)))fail("INVALID_HANDOFF_ROUTING","A handoff, active HR department UUID and reason are required.");
   const department=await departmentRepository.get({departmentId});
   if(!department||department.status!=="active")fail("DEPARTMENT_NOT_ACTIVE","Choose an active HR department.");
   await permitDepartment(actor,departmentId);
   if(typeof careersAdapter.routeHireHandoff!=="function")fail("CAREERS_VERIFICATION_UNAVAILABLE","Careers routing endpoint is not configured.");
   const routed=await careersAdapter.routeHireHandoff({handoffId,departmentId,positionId,routedBy:actor.accountId});
   if(!routed)fail("HANDOFF_NOT_ROUTABLE","Only an accepted offer awaiting HR routing can be routed.");
   await log(actor,"hr.careers_handoff_routed",handoffId,reason);
   return routed;
  },
  async receiveAcceptedHire({actor,handoffId,reason}){
   await permit(actor,RIGHTS.receive);if(!text(handoffId)||!text(reason))fail("INVALID_HANDOFF","Hire handoff and reason are required.");
   const existing=await repository.getByHandoffId({handoffId});if(existing){try{await careersAdapter.markHireHandoffReceived?.({handoffId,onboardingId:existing.id});}catch{}return existing;}
   if(typeof careersAdapter.getVerifiedAcceptedHireHandoff!=="function")fail("CAREERS_VERIFICATION_UNAVAILABLE","Careers must provide an authenticated accepted-offer verification endpoint.");
   const handoff=await careersAdapter.getVerifiedAcceptedHireHandoff({handoffId,serviceActor:careersServiceActor});
   if(!handoff||handoff.status!=="pending_hr_onboarding"||!text(handoff.applicationId)||!text(handoff.offerId)||!text(handoff.applicantId)||!text(handoff.positionId)||!text(handoff.departmentId)||!obj(handoff.acceptedOffer)||handoff.acceptedOffer.status!=="accepted")fail("ACCEPTED_OFFER_REQUIRED","Only a verified accepted offer with a pending HR handoff can be received.");
   const department=await departmentRepository.get({departmentId:handoff.departmentId});if(!department||department.status!=="active")fail("DEPARTMENT_NOT_ACTIVE","Handoff department must exist and be active.");await permitDepartment(actor,handoff.departmentId);
   const duplicate=await employeeRepository.getByHireHandoff?.({handoffId});if(duplicate)fail("EMPLOYEE_ALREADY_CREATED","This hire handoff already has an employee record.");
   const record=await repository.createCase({case:{handoffId,applicationId:handoff.applicationId,offerId:handoff.offerId,candidateId:handoff.applicantId,positionId:handoff.positionId,departmentId:handoff.departmentId,status:"awaiting_hr_approval",employeeId:null,tasks:TASKS.map(key=>({key,status:"pending",ownerRole:key==="equipment_handover"?"it_asset_manager":key==="role_training"||key==="manager_induction"||key==="department_induction"?"line_manager":"hr",dueAt:null,completedAt:null,evidenceReference:null})),documents:[],equipment:[],accountProvisioning:{status:"not_requested"},version:1,createdAt:clock().toISOString()}});
   try{await careersAdapter.markHireHandoffReceived?.({handoffId,onboardingId:record.id});}catch(error){try{await audit({actorId:careersServiceActor.accountId,action:"careers.hire_handoff_receipt_pending",targetId:handoffId,reason:error?.code??"HANDOFF_STATUS_UPDATE_FAILED",occurredAt:clock().toISOString()});}catch{}}
   await log(actor,"hr.onboarding_handoff_received",record.id,reason);return record;
  },
  async approveAndCreateEmployee({actor,onboardingId,employment,reason,expectedVersion}){
   await permit(actor,RIGHTS.manage);if(!obj(employment)||Object.keys(employment).some(key=>!EMPLOYMENT_FIELDS.has(key))||!text(reason)||!validVersion(expectedVersion)||!text(employment.displayName)||employment.displayName.trim().length>160||!text(employment.jobTitle)||employment.jobTitle.trim().length>160||!EMPLOYMENT_TYPES.has(employment.employmentType)||!validDateOnly(employment.startDate)||!text(employment.employeeNumber)||employment.employeeNumber.trim().length>64||(employment.managerEmployeeId!==undefined&&!text(employment.managerEmployeeId))||(employment.departmentId!==undefined&&!text(employment.departmentId)))fail("INVALID_EMPLOYMENT_DETAILS","Only approved employment fields, valid employment type/date, employee number and reason are accepted.");
   const current=await caseOf(onboardingId);await permitDepartment(actor,current.departmentId);if(current.status!=="awaiting_hr_approval"||current.version!==expectedVersion)fail("ONBOARDING_NOT_APPROVABLE","Only the current pending HR handoff can be approved.");
   if(current.employeeId)fail("EMPLOYEE_ALREADY_CREATED","An employee record already exists.");
   const department=await departmentRepository.get({departmentId:current.departmentId});if(!department||department.status!=="active")fail("DEPARTMENT_NOT_ACTIVE","Assigned department must be active.");
   if(employment.departmentId&&employment.departmentId!==current.departmentId)fail("DEPARTMENT_MISMATCH","Use an approved department transfer after onboarding.");
   if(employment.managerEmployeeId){const manager=await employeeRepository.get({employeeId:employment.managerEmployeeId});if(!manager||manager.status!=="active")fail("INVALID_MANAGER","Reporting manager must be an active employee.");}
   if(!/^\d{4}-\d{2}-\d{2}$/.test(employment.startDate)||!Number.isFinite(Date.parse(employment.startDate+"T00:00:00Z")))fail("INVALID_START_DATE","Use a valid YYYY-MM-DD start date.");
   const existing=await employeeRepository.getByHireHandoff?.({handoffId:current.handoffId});if(existing)fail("EMPLOYEE_ALREADY_CREATED","An employee already exists for this hire handoff.");
   const employee=await employeeRepository.create({employee:{displayName:employment.displayName.trim(),employeeNumber:employment.employeeNumber.trim(),departmentId:current.departmentId,positionId:current.positionId==="unassigned"?null:current.positionId,jobTitle:employment.jobTitle.trim(),managerEmployeeId:employment.managerEmployeeId||null,employmentType:employment.employmentType,startDate:employment.startDate,status:"onboarding",hireHandoffId:current.handoffId,createdAt:clock().toISOString(),version:1}});
   const saved=await repository.updateCase({onboardingId,expectedVersion,patch:{status:"onboarding",employeeId:employee.id,approvedBy:actor.accountId,approvedAt:clock().toISOString()}});
   if(!saved)fail("ONBOARDING_VERSION_CONFLICT","Employee created but onboarding case update failed; reconcile by hireHandoffId before retrying.");
   await log(actor,"hr.onboarding_employee_created",employee.id,reason);
   let careersSyncStatus="not_configured";
   if(typeof careersAdapter.markHireHandoffCompleted==="function"){
    try{await careersAdapter.markHireHandoffCompleted({handoffId:current.handoffId,actorId:actor.accountId});careersSyncStatus="recorded";}
    catch(error){careersSyncStatus="pending_reconciliation";try{await audit({actorId:actor.accountId,action:"hr.careers_hire_completion_pending",targetId:current.handoffId,reason:error?.code??"CAREERS_SYNC_FAILED",occurredAt:clock().toISOString()});}catch{}}
   }
   const lifecycleEventStatus=await emitLifecycle(employee,"employee.onboarding_started",current.handoffId);
   return {onboarding:saved,employee,lifecycleEventStatus,careersSyncStatus};
  },
  async assignTask({actor,onboardingId,taskKey,ownerAccountId,dueAt,expectedVersion,reason}){
   await permit(actor,RIGHTS.manage);if(!text(taskKey)||!TASKS.includes(taskKey)||!text(ownerAccountId)||!text(reason)||!validVersion(expectedVersion))fail("INVALID_TASK","Valid task, owner, reason and version required.");
   const current=await caseOf(onboardingId);await permitDepartment(actor,current.departmentId);if(current.status!=="onboarding")fail("ONBOARDING_NOT_ACTIVE","Approve the hire before assigning tasks.");
   const task=current.tasks.find(t=>t.key===taskKey);if(!task)fail("TASK_NOT_FOUND","Onboarding task not found.");
   const saved=await repository.updateTask({onboardingId,taskKey,patch:{ownerAccountId,dueAt:dueAt||null,assignedBy:actor.accountId,reason},expectedVersion});if(!saved)fail("ONBOARDING_VERSION_CONFLICT","Reload onboarding tasks and retry.");await log(actor,"hr.onboarding_task_assigned",onboardingId,reason);return saved;
  },
  async completeTask({actor,onboardingId,taskKey,status="complete",evidenceReference=null,reason,expectedVersion}){
   await permit(actor,RIGHTS.manage);if(!TASKS.includes(taskKey)||!["complete","waived"].includes(status)||!text(reason)||!validVersion(expectedVersion)||(evidenceReference!==null&&!text(evidenceReference)))fail("INVALID_TASK_COMPLETION","Task, completion status, reason and version required.");
   const current=await caseOf(onboardingId);await permitDepartment(actor,current.departmentId);if(current.status!=="onboarding")fail("ONBOARDING_NOT_ACTIVE","Onboarding is not active.");
   if(status==="waived"&&!text(reason))fail("WAIVER_REASON_REQUIRED","A waiver requires a reason.");
   const saved=await repository.updateTask({onboardingId,taskKey,patch:{status,evidenceReference,completedAt:clock().toISOString(),completedBy:actor.accountId,reason},expectedVersion});if(!saved)fail("ONBOARDING_VERSION_CONFLICT","Reload onboarding tasks and retry.");await log(actor,"hr.onboarding_task_completed",onboardingId,reason);return saved;
  },
  async createEmploymentDocumentUpload({actor,onboardingId,filename,contentType,sizeBytes,reason}){
   await permit(actor,RIGHTS.documents);
   if(!text(onboardingId)||!text(filename)||!text(contentType)||!Number.isSafeInteger(sizeBytes)||!text(reason))fail("INVALID_DOCUMENT_UPLOAD","Onboarding, filename, content type, file size and reason are required.");
   const current=await caseOf(onboardingId);await permitDepartment(actor,current.departmentId);
   if(current.status!=="onboarding")fail("ONBOARDING_NOT_ACTIVE","Documents can be uploaded after HR approval.");
   if(typeof documentAdapter.createUploadTicket!=="function")fail("DOCUMENT_STORAGE_NOT_CONFIGURED","Private HR upload tickets are not configured.");
   const ticket=await documentAdapter.createUploadTicket({ownerId:current.candidateId,onboardingId,filename,contentType,sizeBytes});
   await log(actor,"hr.onboarding_document_upload_prepared",onboardingId,reason);
   return ticket;
  },
  async addEmploymentDocument({actor,onboardingId,document,reason}){
   await permit(actor,RIGHTS.documents);if(!obj(document)||!text(document.fileId)||!text(document.type)||!text(reason))fail("INVALID_DOCUMENT","Private file reference, document type and reason required.");
   const current=await caseOf(onboardingId);await permitDepartment(actor,current.departmentId);if(current.status!=="onboarding")fail("ONBOARDING_NOT_ACTIVE","Documents can be attached after HR approval.");
   const file=await documentAdapter.getPrivateFile({fileId:document.fileId,ownerId:current.candidateId,onboardingId,employeeId:current.employeeId});if(!file||file.status!=="scanned_clean"||file.visibility!=="private")fail("DOCUMENT_NOT_SECURE","Employment documents must be privately stored and malware-scanned.");
   const saved=await repository.createDocumentRecord({onboardingId,document:{fileId:document.fileId,type:document.type,visibility:"restricted_hr",uploadedBy:actor.accountId,uploadedAt:clock().toISOString(),expiresAt:document.expiresAt||null}});await log(actor,"hr.onboarding_document_added",saved.id,reason);return saved;
  },
  async listEmploymentDocuments({actor,onboardingId}){
   await permit(actor,RIGHTS.documents);
   const current=await caseOf(onboardingId);await permitDepartment(actor,current.departmentId);
   const items=await repository.listDocuments({onboardingId});
   return Object.freeze((items||[]).map(item=>Object.freeze({id:item.id,type:item.type,visibility:item.visibility,uploadedAt:item.uploadedAt,expiresAt:item.expiresAt})));
  },
  async createEmploymentDocumentDownload({actor,onboardingId,documentId,reason}){
   await permit(actor,RIGHTS.documents);
   if(!text(documentId)||!text(reason))fail("INVALID_DOCUMENT","Document ID and download reason are required.");
   const current=await caseOf(onboardingId);await permitDepartment(actor,current.departmentId);
   const items=await repository.listDocuments({onboardingId});
   const item=(items||[]).find(entry=>entry.id===documentId);
   if(!item||item.visibility!=="restricted_hr")fail("DOCUMENT_NOT_FOUND","The requested HR document was not found.");
   if(typeof documentAdapter.createDownloadTicket!=="function")fail("DOCUMENT_STORAGE_NOT_CONFIGURED","Private HR downloads are not configured.");
   const ticket=await documentAdapter.createDownloadTicket({fileId:item.fileId,ownerId:current.candidateId,onboardingId});
   await log(actor,"hr.onboarding_document_download_prepared",documentId,reason);
   return ticket;
  },
  async allocateEquipment({actor,onboardingId,asset,reason}){
   await permit(actor,RIGHTS.equipment);if(!obj(asset)||!text(asset.assetId)||!text(asset.condition)||!text(reason))fail("INVALID_ASSET","Asset ID, condition and reason required.");
   const current=await caseOf(onboardingId);if(current.status!=="onboarding")fail("ONBOARDING_NOT_ACTIVE","Equipment can be allocated only to an approved onboarding employee.");
   const saved=await repository.createEquipmentAllocation({onboardingId,employeeId:current.employeeId,allocation:{assetId:asset.assetId,conditionAtHandover:asset.condition,serialNumber:asset.serialNumber||null,handedOverBy:actor.accountId,handedOverAt:clock().toISOString(),employeeAcknowledgementReference:asset.employeeAcknowledgementReference||null,status:"allocated"}});await log(actor,"hr.onboarding_equipment_allocated",saved.id,reason);return saved;
  },
  async returnEquipment({actor,onboardingId,allocationId,condition,reason}){
   await permit(actor,RIGHTS.equipment);if(!text(allocationId)||!text(condition)||!text(reason))fail("INVALID_ASSET_RETURN","Allocation, return condition and reason required.");const current=await caseOf(onboardingId);await permitDepartment(actor,current.departmentId);
   const saved=await repository.updateEquipment({onboardingId,allocationId,patch:{status:"returned",conditionAtReturn:condition,returnedBy:actor.accountId,returnedAt:clock().toISOString(),returnReason:reason}});if(!saved)fail("ASSET_ALLOCATION_NOT_FOUND","Equipment allocation not found.");await log(actor,"hr.onboarding_equipment_returned",allocationId,reason);return saved;
  },
  async requestAccountActivation({actor,onboardingId,reason}){
   await permit(actor,RIGHTS.activate);if(!text(reason))fail("INVALID_ACTIVATION_REQUEST","Reason required.");
   const current=await caseOf(onboardingId);await permitDepartment(actor,current.departmentId);if(current.status!=="onboarding"||!current.employeeId)fail("ONBOARDING_NOT_ACTIVE","HR-approved employee onboarding is required.");
   const tasks=await repository.listTasks({onboardingId});const incomplete=tasks.filter(t=>t.status!=="complete"&&t.status!=="waived");if(incomplete.length)fail("ONBOARDING_INCOMPLETE","All mandatory onboarding tasks must be completed or formally waived.");
   const verified=await identityAdapter.isVerifiedCandidate({candidateId:current.candidateId,employeeId:current.employeeId});if(verified!==true)fail("IDENTITY_VERIFICATION_REQUIRED","Candidate identity must be verified by the identity service.");
   const result=await identityAdapter.createActivationInvitation({actor,employeeId:current.employeeId,candidateId:current.candidateId,departmentId:current.departmentId,idempotencyKey:"employee-onboarding:"+current.handoffId,reason});if(!result||!text(result.invitationId))fail("IDENTITY_INVITATION_FAILED","Identity service did not confirm an activation invitation.");
   const saved=await repository.updateCase({onboardingId,expectedVersion:current.version,patch:{accountProvisioning:{status:"invitation_created",invitationId:result.invitationId,requestedBy:actor.accountId,requestedAt:clock().toISOString()}}});if(!saved)fail("ONBOARDING_VERSION_CONFLICT","Invitation created; reconcile idempotently before retrying.");await log(actor,"hr.onboarding_account_invitation_created",current.employeeId,reason);return saved;
  },
  async listOnboarding({actor,limit=50}){await permit(actor,RIGHTS.read);if(!Number.isSafeInteger(limit)||limit<1||limit>100)fail("INVALID_LIMIT","Limit must be 1..100.");const s=await departmentScope(actor);return repository.listCases({limit,departmentIds:s.allDepartments?null:s.departmentIds,excludePrivateDocuments:true,excludeCompensation:true});},
  async getOnboarding({actor,onboardingId}){await permit(actor,RIGHTS.read);const c=await caseOf(onboardingId);await permitDepartment(actor,c.departmentId);return {...c,documents:undefined};}
 });
}
