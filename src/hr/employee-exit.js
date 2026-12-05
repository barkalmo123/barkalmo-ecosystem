/**
 * Employee exit domain workflow. Repositories and cross-product adapters are injected.
 * This module records decisions; it does not terminate accounts or move money itself.
 */
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const text=v=>typeof v==="string"&&v.trim().length>0;
const TYPES=new Set(["resignation","termination","retirement"]);
const CASE_STATES=new Set(["planned","approved","effective","cancelled"]);
const ITEM_STATES=new Set(["pending","complete","waived"]);
const DEFAULT_ITEMS=["handover","company_assets","access_cards","equipment","final_payroll_review","outstanding_leave_review"];
const date=v=>{const d=new Date(v);return Number.isFinite(d.getTime())?d:null;};
const isoNow=clock=>clock().toISOString();
export const EMPLOYEE_EXIT_PERMISSIONS=Object.freeze({
 request:"hr:employee-exit:request",approve:"hr:employee-exit:approve",
 clearance:"hr:employee-exit:clearance",process:"hr:employee-exit:process"
});
export function createEmployeeExitService({exitRepository,employeeRepository,authorization,audit,identityRevocationAdapter,productAccessAdapter,careersAdapter,lifecycleEventPublisher=null,lifecycleEventActor=null,clock=()=>new Date(),requiredClearanceItems=DEFAULT_ITEMS}={}){
 if(!exitRepository||!employeeRepository||typeof authorization!=="function"||typeof audit!=="function")throw new TypeError("Exit and employee repositories, authorization and audit are required.");
 for(const m of ["create","get","update","listDue"])if(typeof exitRepository[m]!=="function")throw new TypeError("exitRepository."+m+" is required.");
 for(const m of ["get","updateLifecycle"])if(typeof employeeRepository[m]!=="function")throw new TypeError("employeeRepository."+m+" is required.");
 async function permit(actor,permission){if(!actor||!text(actor.accountId))fail("AUTH_REQUIRED","Verified account identity required.");let ok=false;try{ok=await authorization({actor,permission});}catch{}if(ok!==true)fail("FORBIDDEN","Permission denied.");}
 async function record(actor,action,id,reason){await audit({actorId:actor.accountId,action,targetId:id,reason,occurredAt:isoNow(clock)});}
 async function emitLifecycle(employee,eventType,sourceReference,idempotencyKey){if(!lifecycleEventPublisher||typeof lifecycleEventPublisher.publish!=="function"||!lifecycleEventActor?.accountId)return "not_configured";try{await lifecycleEventPublisher.publish({actor:lifecycleEventActor,event:{employeeId:employee.id,eventType,lifecycleVersion:employee.version,status:employee.status,departmentId:employee.departmentId??null,positionId:employee.positionId??null,managerEmployeeId:employee.managerEmployeeId??null,effectiveAt:employee.effectiveAt??null,sourceReference:sourceReference??null,idempotencyKey:idempotencyKey??employee.id+":v"+employee.version}});return "recorded";}catch(error){try{await audit({actorId:lifecycleEventActor.accountId,action:"employee.lifecycle_event_pending",targetId:employee.id,reason:eventType+":"+(error?.code??"OUTBOX_UNAVAILABLE"),occurredAt:isoNow(clock)});}catch{}return "pending_reconciliation";}}
 function checkVersion(v){if(!Number.isSafeInteger(v)||v<1)fail("INVALID_VERSION","A positive expectedVersion is required.");}
 function safeCase(c){return c?Object.freeze({...c}):null;}
 return Object.freeze({
  permissions:EMPLOYEE_EXIT_PERMISSIONS,
  async listExitCases({actor,limit=50}={}){
   await permit(actor,"hr:employee-exit:read");
   if(!Number.isSafeInteger(limit)||limit<1||limit>100)fail("INVALID_LIMIT","Limit must be between 1 and 100.");
   return Object.freeze(await exitRepository.list({limit}));
  },
  async requestExit({actor,employeeId,type,requestedEffectiveAt,noticePeriodDays=0,reason,replacementRequired=false,expectedVersion}){
   await permit(actor,EMPLOYEE_EXIT_PERMISSIONS.request);
   checkVersion(expectedVersion);
   if(!text(employeeId)||!TYPES.has(type)||!text(reason)||typeof replacementRequired!=="boolean"||!Number.isSafeInteger(noticePeriodDays)||noticePeriodDays<0||noticePeriodDays>365)fail("INVALID_EXIT_REQUEST","Employee, exit type, reason, notice period and replacement choice are required.");
   const employee=await employeeRepository.get({employeeId});if(!employee)return null;
   if(employee.version!==expectedVersion)fail("STALE_EMPLOYEE_VERSION","Employee record changed; reload before requesting exit.");
   if(!["active","on_leave"].includes(employee.status))fail("EMPLOYEE_NOT_ACTIVE","Only active or on-leave employees can enter an exit process.");
   const effective=date(requestedEffectiveAt);if(!effective)fail("INVALID_DATE","A valid requested effective date is required.");
   if(effective.getTime()<clock().getTime())fail("PAST_EFFECTIVE_DATE","The requested effective date cannot be in the past.");
   const minimum=new Date(clock().getTime()+noticePeriodDays*86400000);
   if(effective<minimum)fail("NOTICE_PERIOD_NOT_MET","Requested effective date is earlier than the stated notice period.");
   const items=requiredClearanceItems.map(key=>({key,status:"pending",ownerRole:key==="final_payroll_review"||key==="outstanding_leave_review"?"finance_hr":"department_manager",updatedAt:null,reason:null,evidenceReference:null}));
   const saved=await exitRepository.create({exitCase:{employeeId,departmentId:employee.departmentId??null,jobTitle:employee.jobTitle??null,type,status:"planned",requestedEffectiveAt:effective.toISOString(),noticePeriodDays,reason,replacementRequired,clearanceItems:items,finalPayrollReview:{status:"pending"},revocation:{status:"not_started"},careers:{status:"not_requested"},createdBy:actor.accountId,createdAt:isoNow(clock),version:1}});
   await record(actor,"employee.exit_requested",saved.id,reason);const lifecycleEventStatus=await emitLifecycle(employee,"employee.exit_started",saved.id,employee.id+":exit:"+saved.id);return Object.freeze({...safeCase(saved),lifecycleEventStatus});
  },
  async approveExit({actor,exitCaseId,decision,reason,expectedVersion}){
   await permit(actor,EMPLOYEE_EXIT_PERMISSIONS.approve);checkVersion(expectedVersion);
   if(!text(exitCaseId)||!["approve","reject","cancel"].includes(decision)||!text(reason))fail("INVALID_EXIT_DECISION","Exit case, decision and reason are required.");
   const current=await exitRepository.get({exitCaseId});if(!current)return null;
   if(current.status!=="planned")fail("EXIT_NOT_PLANNED","Only planned exit cases can be decided.");
   const status=decision==="approve"?"approved":"cancelled";
   const updated=await exitRepository.update({exitCaseId,expectedVersion,patch:{status,decision,decisionReason:reason,decidedBy:actor.accountId,decidedAt:isoNow(clock)}});
   if(updated)await record(actor,"employee.exit_"+status,exitCaseId,reason);return safeCase(updated);
  },
  async updateClearance({actor,exitCaseId,itemKey,status,reason,evidenceReference=null,expectedVersion}){
   await permit(actor,EMPLOYEE_EXIT_PERMISSIONS.clearance);checkVersion(expectedVersion);
   if(!text(exitCaseId)||!text(itemKey)||!ITEM_STATES.has(status)||!text(reason)||(evidenceReference!==null&&!text(evidenceReference)))fail("INVALID_CLEARANCE","Clearance item, status and reason are required.");
   const current=await exitRepository.get({exitCaseId});if(!current)return null;
   if(!["approved","effective"].includes(current.status))fail("EXIT_NOT_APPROVED","Clearance is available only after exit approval.");
   if(!current.clearanceItems.some(x=>x.key===itemKey))fail("CLEARANCE_ITEM_NOT_FOUND","The clearance item does not exist.");
   const items=current.clearanceItems.map(x=>x.key===itemKey?{...x,status,reason,evidenceReference,updatedAt:isoNow(clock),updatedBy:actor.accountId}:x);
   const updated=await exitRepository.update({exitCaseId,expectedVersion,patch:{clearanceItems:items}});
   if(updated)await record(actor,"employee.exit_clearance_updated",exitCaseId,reason);return safeCase(updated);
  },
  async recordFinalPayrollReview({actor,exitCaseId,status,reason,reference=null,expectedVersion}){
   await permit(actor,EMPLOYEE_EXIT_PERMISSIONS.clearance);checkVersion(expectedVersion);
   if(!["reviewed","not_due"].includes(status)||!text(reason)||(reference!==null&&!text(reference)))fail("INVALID_FINAL_PAYROLL_REVIEW","Use reviewed or not_due with a reason.");
   const current=await exitRepository.get({exitCaseId});if(!current)return null;
   if(!["approved","effective"].includes(current.status))fail("EXIT_NOT_APPROVED","Final-payroll review requires an approved exit.");
   const updated=await exitRepository.update({exitCaseId,expectedVersion,patch:{finalPayrollReview:{status,reason,reference,reviewedBy:actor.accountId,reviewedAt:isoNow(clock)}}});
   if(updated)await record(actor,"employee.final_payroll_reviewed",exitCaseId,reason);return safeCase(updated);
  },
  async processEffectiveExit({actor,exitCaseId,expectedVersion}){
   await permit(actor,EMPLOYEE_EXIT_PERMISSIONS.process);checkVersion(expectedVersion);
   if(!text(exitCaseId))fail("INVALID_EXIT_CASE","Exit case ID is required.");
   const current=await exitRepository.get({exitCaseId});if(!current)return null;
   if(current.status==="effective")return safeCase(current);
   if(current.status!=="approved")fail("EXIT_NOT_APPROVED","Only approved exits can be processed.");
   if(date(current.requestedEffectiveAt)?.getTime()>clock().getTime())fail("EXIT_NOT_DUE","The approved effective date has not arrived.");
   if(current.clearanceItems.some(x=>x.status==="pending"&&["handover","final_payroll_review","outstanding_leave_review"].includes(x.key)))fail("CLEARANCE_INCOMPLETE","Handover, final-payroll and outstanding-leave reviews must be completed or waived with reasons.");
   if(!["reviewed","not_due"].includes(current.finalPayrollReview?.status))fail("FINAL_PAYROLL_REVIEW_REQUIRED","Finance must review final payroll; this does not mean payment has been executed.");
   if(typeof identityRevocationAdapter?.assertExitEligible==="function")await identityRevocationAdapter.assertExitEligible({employeeId:current.employeeId});
   const employee=await employeeRepository.get({employeeId:current.employeeId});if(!employee)return null;
   // Mark the employment exit effective first with optimistic concurrency. Integrations are idempotent/retryable.
   let updatedEmployee=employee;
   const targetStatus=current.type==="resignation"?"resigned":current.type==="retirement"?"retired":"terminated";
   // If a prior attempt changed the employee but failed before recording the exit case,
   // recognize that exact exitCaseId and continue the idempotent integration saga.
   if(employee.exitCaseId===current.id&&employee.status===targetStatus) {
    updatedEmployee=employee;
   } else {
    if(!["active","on_leave"].includes(employee.status))fail("EMPLOYEE_NOT_ACTIVE","Employee lifecycle is no longer eligible for exit processing.");
    updatedEmployee=await employeeRepository.updateLifecycle({employeeId:current.employeeId,expectedVersion:employee.version,patch:{status:targetStatus,effectiveAt:current.requestedEffectiveAt,statusReason:current.reason,exitCaseId:current.id,updatedAt:isoNow(clock)}});
    if(!updatedEmployee)fail("STALE_EMPLOYEE_VERSION","Employee record changed; reload before processing.");
   }
   let revocation={status:"pending"};
   try{
    if(!identityRevocationAdapter||typeof identityRevocationAdapter.revokeAllSessions!=="function")throw new Error("Identity revocation adapter unavailable.");
    await identityRevocationAdapter.revokeAllSessions({employeeId:current.employeeId,actorId:actor.accountId,idempotencyKey:"employee-exit:"+current.id,reason:"employment_exit"});
    if(!productAccessAdapter||typeof productAccessAdapter.revokeEmployeeMemberships!=="function")throw Object.assign(new Error("Product membership revocation adapter unavailable."),{code:"PRODUCT_ACCESS_REVOCATION_UNAVAILABLE"});await productAccessAdapter.revokeEmployeeMemberships({employeeId:current.employeeId,actorId:actor.accountId,idempotencyKey:"employee-exit:"+current.id});
    revocation={status:"completed",completedAt:isoNow(clock)};
   }catch(error){revocation={status:"retry_required",lastErrorCode:text(error?.code)?error.code:"INTEGRATION_UNAVAILABLE",attemptedAt:isoNow(clock)};}
   let careers={status:"not_requested"};
   if(current.replacementRequired){
    careers={status:"approval_required"};
    // No vacancy is created or published here. HR must approve a separate requisition.
   }
   const result=await exitRepository.update({exitCaseId,expectedVersion,patch:{status:"effective",effectiveAt:current.requestedEffectiveAt,revocation,careers,processedAt:isoNow(clock)}});
   if(!result)fail("STALE_EXIT_VERSION","Exit case changed while processing; reconcile employee lifecycle before retrying.");
   await record(actor,"employee.exit_effective",exitCaseId,"Approved exit reached its effective date.");
   const eventType=targetStatus==="terminated"?"employee.terminated":targetStatus==="retired"?"employee.retired":"employee.status_changed";const lifecycleEventStatus=await emitLifecycle(updatedEmployee,eventType,current.id,updatedEmployee.id+":v"+updatedEmployee.version);
   return Object.freeze({...safeCase(result),lifecycleEventStatus});
  },
  async retryAccessRevocation({actor,exitCaseId,expectedVersion}){
   await permit(actor,EMPLOYEE_EXIT_PERMISSIONS.process);checkVersion(expectedVersion);
   const current=await exitRepository.get({exitCaseId});if(!current)return null;
   if(current.status!=="effective"||!["retry_required","pending"].includes(current.revocation?.status))fail("REVOCATION_NOT_RETRYABLE","Only an effective exit with pending revocation can be retried.");
   if(!identityRevocationAdapter||typeof identityRevocationAdapter.revokeAllSessions!=="function")fail("IDENTITY_REVOCATION_UNAVAILABLE","Identity revocation adapter is unavailable.");
   await identityRevocationAdapter.revokeAllSessions({employeeId:current.employeeId,idempotencyKey:"employee-exit:"+current.id,reason:"employment_exit"});
   if(!productAccessAdapter||typeof productAccessAdapter.revokeEmployeeMemberships!=="function")fail("PRODUCT_ACCESS_REVOCATION_UNAVAILABLE","Product membership revocation adapter is unavailable.");await productAccessAdapter.revokeEmployeeMemberships({employeeId:current.employeeId,idempotencyKey:"employee-exit:"+current.id});
   const updated=await exitRepository.update({exitCaseId,expectedVersion,patch:{revocation:{status:"completed",completedAt:isoNow(clock)}}});
   if(!updated)fail("STALE_EXIT_VERSION","Exit case changed during access-revocation retry.");await record(actor,"employee.exit_access_revocation_retried",exitCaseId,"Access revocation retry completed.");return safeCase(updated);
  },
  async requestReplacementRequisition({actor,exitCaseId,reason}){
   await permit(actor,EMPLOYEE_EXIT_PERMISSIONS.approve);
   if(!text(reason)||!careersAdapter||typeof careersAdapter.createDraftRequisition!=="function")fail("CAREERS_UNAVAILABLE","Careers draft-requisition adapter and reason are required.");
   const current=await exitRepository.get({exitCaseId});if(!current)return null;
   if(current.status!=="effective"||current.replacementRequired!==true)fail("REPLACEMENT_NOT_APPROVED","This effective exit was not marked for replacement.");
   const result=await careersAdapter.createDraftRequisition({employeeId:current.employeeId,exitCaseId:current.id,departmentId:current.departmentId??null,jobTitle:current.jobTitle??null,reason,createdBy:actor.accountId});
   await record(actor,"careers.replacement_requisition_drafted",exitCaseId,reason);return result;
  }
 });
}
