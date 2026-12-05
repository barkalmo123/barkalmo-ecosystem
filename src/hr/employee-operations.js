/**
 * Employee operations domain foundation. Persistence, payroll execution,
 * Careers APIs and collaboration delivery are injected and independently secured.
 */
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const rec=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const nonempty=v=>typeof v==="string"&&v.trim().length>0;
const EMPLOYMENT=new Set(["onboarding","active","on_leave","resigned","terminated","retired"]);
const EMPLOYMENT_TYPES=new Set(["full_time","part_time","contract","intern","temporary"]);
const EMPLOYEE_INPUT_FIELDS=new Set(["displayName","departmentId","jobTitle","employmentType","employeeNumber","positionId","managerEmployeeId","startDate"]);
const TRANSITIONS={onboarding:["active"],active:["on_leave"],on_leave:["active"],resigned:[],terminated:[],retired:[]};
const PERMISSIONS=Object.freeze({
 directory:"hr:employees:read",manage:"hr:employees:manage",transferDepartment:"hr:employees:department:transfer",
 compensation:"hr:compensation:read",payrollDraft:"hr:payroll:draft:create",payrollSubmit:"hr:payroll:submit-for-approval",payrollApprove:"hr:payroll:approve",
 hiring:"hr:vacancies:manage",collaboration:"team:collaboration:use"
});
const safeEmployee=e=>{const {nationalId,bankAccount,taxPin,personalEmail,salary,salaryMinor,baseSalary,compensation,...safe}=e;return Object.freeze(safe);};

export function createEmployeeOperations({employeeRepository,payrollRepository,departmentRepository,positionRepository=null,authorization,audit,careersAdapter,collaborationAdapter,directoryScopeResolver,departmentAccessRevocationAdapter=null,accountVerifier=null,lifecycleEventPublisher=null,lifecycleEventActor=null,clock=()=>new Date()}={}) {
 if(!employeeRepository||!payrollRepository||!departmentRepository||typeof departmentRepository.get!=="function"||typeof authorization!=="function"||typeof audit!=="function") throw new TypeError("Employee/payroll repositories, authorization and audit adapters are required.");
 for(const m of ["create","get","list","updateLifecycle","transferDepartment","linkAccount"]) if(typeof employeeRepository[m]!=="function") throw new TypeError("employeeRepository."+m+" is required.");
 for(const m of ["createDraft","get","submitForApproval","recordApprovedPayment"]) if(typeof payrollRepository[m]!=="function") throw new TypeError("payrollRepository."+m+" is required.");
 async function permit(actor,permission){if(!actor||!nonempty(actor.accountId))fail("AUTH_REQUIRED","Verified employee identity required.");let ok=false;try{ok=await authorization({actor,permission});}catch{}if(ok!==true)fail("FORBIDDEN","Permission denied.");}
 async function audited(actor,action,targetId,reason){await audit({actorId:actor.accountId,action,targetId,reason,occurredAt:clock().toISOString()});}
 async function emitLifecycle(employee,eventType,sourceReference){
  if(!lifecycleEventPublisher)return "not_configured";
  if(typeof lifecycleEventPublisher.publish!=="function"||!lifecycleEventActor?.accountId)return "not_configured";
  try{await lifecycleEventPublisher.publish({actor:lifecycleEventActor,event:{employeeId:employee.id,eventType,lifecycleVersion:employee.version,status:employee.status,departmentId:employee.departmentId??null,positionId:employee.positionId??null,managerEmployeeId:employee.managerEmployeeId??null,effectiveAt:employee.effectiveAt??null,sourceReference:sourceReference??null,idempotencyKey:employee.id+":v"+employee.version}});return "recorded";}
  catch(error){try{await audit({actorId:lifecycleEventActor.accountId,action:"employee.lifecycle_event_pending",targetId:employee.id,reason:eventType+":"+(error?.code??"OUTBOX_UNAVAILABLE"),occurredAt:clock().toISOString()});}catch{}return "pending_reconciliation";}
 }
 return Object.freeze({
  permissions:PERMISSIONS,
  async addEmployee({actor,employee,reason}) {
   await permit(actor,PERMISSIONS.manage);
   if(!rec(employee)||Object.keys(employee).some(key=>!EMPLOYEE_INPUT_FIELDS.has(key))||!nonempty(employee.displayName)||employee.displayName.trim().length>160||!nonempty(employee.departmentId)||!nonempty(employee.jobTitle)||employee.jobTitle.trim().length>160||!EMPLOYMENT_TYPES.has(employee.employmentType)||!nonempty(reason))fail("INVALID_EMPLOYEE","Only approved employee fields, valid employment details and an audit reason are accepted.");
   if(employee.employeeNumber!==undefined&&(!nonempty(employee.employeeNumber)||employee.employeeNumber.trim().length>64))fail("INVALID_EMPLOYEE","Employee number must be 1–64 characters.");
   if(employee.startDate!==undefined&&(!/^\d{4}-\d{2}-\d{2}$/.test(employee.startDate)||!Number.isFinite(Date.parse(employee.startDate+"T00:00:00Z"))||new Date(employee.startDate+"T00:00:00Z").toISOString().slice(0,10)!==employee.startDate))fail("INVALID_EMPLOYEE","Start date must be a valid YYYY-MM-DD date.");
   for(const key of ["positionId","managerEmployeeId"])if(employee[key]!==undefined&&!nonempty(employee[key]))fail("INVALID_EMPLOYEE",key+" must be a non-empty identifier.");
   const department=await departmentRepository.get({departmentId:employee.departmentId});if(!department)fail("DEPARTMENT_NOT_FOUND","The selected department does not exist.");if(department.status!=="active")fail("DEPARTMENT_NOT_ACTIVE","Employees can only be assigned to active departments.");
   if(positionRepository){if(!employee.positionId)fail("POSITION_REQUIRED","Choose an approved job title before creating an employee.");const position=await positionRepository.getPosition({positionId:employee.positionId});if(!position||position.status!=="active")fail("POSITION_NOT_FOUND","The selected job title is unavailable or archived.");if(position.departmentId!==employee.departmentId)fail("POSITION_DEPARTMENT_MISMATCH","The selected job title does not belong to the selected department.");if(position.title!==employee.jobTitle)fail("POSITION_TITLE_MISMATCH","Job title must match the approved position catalogue.");}
   if(employee.managerEmployeeId){const manager=await employeeRepository.get({employeeId:employee.managerEmployeeId});if(!manager||manager.status!=="active")fail("INVALID_MANAGER","Reporting manager must be an active employee.");}
   // Account linking and Careers handoff IDs are intentionally excluded here;
   // only a separately verified onboarding handoff may attach an identity.
   const record={displayName:employee.displayName.trim(),departmentId:employee.departmentId,jobTitle:employee.jobTitle.trim(),employmentType:employee.employmentType,...(employee.employeeNumber?{employeeNumber:employee.employeeNumber.trim()}:{}),...(employee.positionId?{positionId:employee.positionId}:{}),...(employee.managerEmployeeId?{managerEmployeeId:employee.managerEmployeeId}:{}),...(employee.startDate?{startDate:employee.startDate}:{}),status:"onboarding",createdAt:clock().toISOString(),createdBy:actor.accountId,version:1};
   const saved=await employeeRepository.create({employee:record});
   await audited(actor,"employee.created",saved.id,reason);
   const lifecycleEventStatus=await emitLifecycle(saved,"employee.created",saved.id);
   return Object.freeze({...safeEmployee(saved),lifecycleEventStatus});
  },
  async linkAccount({actor,employeeId,accountId,reason,expectedVersion}) {
   await permit(actor,PERMISSIONS.manage);
   if(!nonempty(employeeId)||!nonempty(accountId)||!nonempty(reason)||reason.trim().length>500||!Number.isSafeInteger(expectedVersion)||expectedVersion<1)fail("INVALID_ACCOUNT_LINK","Employee, verified account, reason and expectedVersion are required.");
   if(typeof accountVerifier!=="function")fail("ACCOUNT_VERIFICATION_UNAVAILABLE","Central account verification is not configured.");
   const employee=await employeeRepository.get({employeeId});if(!employee)return null;
   if(employee.accountId)fail("EMPLOYEE_ALREADY_LINKED","This employee is already linked to an account.");
   const verified=await accountVerifier({actor,accountId});
   if(verified!==true)fail("ACCOUNT_NOT_ELIGIBLE","Choose an active, verified Ecosystem account that already has the Employee role.");
   const linked=await employeeRepository.linkAccount({employeeId,accountId,actorId:actor.accountId,reason:reason.trim(),expectedVersion});
   return safeEmployee(linked);
  },
  async directory({actor,limit=50,departmentId=null}) {
   await permit(actor,PERMISSIONS.directory);
   if(!Number.isSafeInteger(limit)||limit<1||limit>100)fail("INVALID_LIMIT","Limit must be 1..100.");
   if(typeof directoryScopeResolver!=="function")fail("DIRECTORY_SCOPE_UNAVAILABLE","Trusted department scope is not configured.");
   let scope;try{scope=await directoryScopeResolver({actor});}catch{scope=null;}
   if(!scope||typeof scope.allDepartments!=="boolean"||(!scope.allDepartments&&(!Array.isArray(scope.departmentIds)||scope.departmentIds.length===0)))fail("FORBIDDEN","Employee directory scope could not be established.");
   if(departmentId&&!scope.allDepartments&&!scope.departmentIds.includes(departmentId))fail("FORBIDDEN","You cannot view employees outside your assigned departments.");
   const departmentIds=scope.allDepartments?null:(departmentId?[departmentId]:scope.departmentIds);
   const items=await employeeRepository.list({limit,departmentId:scope.allDepartments?departmentId:null,departmentIds});
   return Object.freeze(items.map(safeEmployee));
  },
  async transferDepartment({actor,employeeId,departmentId,positionId,managerEmployeeId,reason,expectedVersion}) {
   await permit(actor,PERMISSIONS.transferDepartment);
   if(!nonempty(employeeId)||!nonempty(departmentId)||!nonempty(reason)||!Number.isSafeInteger(expectedVersion)||expectedVersion<1)fail("INVALID_DEPARTMENT_TRANSFER","Employee, target department, reason and expectedVersion are required.");
   const current=await employeeRepository.get({employeeId});if(!current)return null;
   if(current.version!==expectedVersion)fail("EMPLOYEE_VERSION_CONFLICT","Employee changed since it was loaded. Refresh and retry.");
   const target=await departmentRepository.get({departmentId});if(!target)fail("DEPARTMENT_NOT_FOUND","The target department does not exist.");if(target.status!=="active")fail("DEPARTMENT_NOT_ACTIVE","Employees can only be transferred to active departments.");
   if(current.departmentId===departmentId&&positionId===current.positionId&&managerEmployeeId===current.managerEmployeeId)fail("NO_TRANSFER_CHANGES","Choose a different department, position or reporting manager.");
   let targetJobTitle=current.jobTitle;
   if(positionRepository){
    if(!nonempty(positionId))fail("POSITION_REQUIRED","Choose an approved position in the target department.");
    const position=await positionRepository.getPosition({positionId});
    if(!position||position.status!=="active")fail("POSITION_NOT_FOUND","The selected position is unavailable or archived.");
    if(position.departmentId!==departmentId)fail("POSITION_DEPARTMENT_MISMATCH","The selected position must belong to the target department.");
    if(!nonempty(position.title))fail("POSITION_NOT_FOUND","The selected position has no approved title.");
    targetJobTitle=position.title;
   }
   if(managerEmployeeId===undefined)fail("MANAGER_SELECTION_REQUIRED","Confirm a reporting manager or explicitly choose no manager.");
   if(managerEmployeeId!==null){
    if(!nonempty(managerEmployeeId)||managerEmployeeId===employeeId)fail("INVALID_MANAGER","Choose another active employee as reporting manager.");
    let manager=await employeeRepository.get({employeeId:managerEmployeeId});
    if(!manager||manager.status!=="active"||manager.departmentId!==departmentId)fail("INVALID_MANAGER","Reporting manager must be active and assigned to the target department.");
    const seen=new Set([employeeId]);let cursor=manager;
    while(cursor?.managerEmployeeId){
     const nextId=cursor.managerEmployeeId;
     if(seen.has(nextId))fail("INVALID_MANAGER","This reporting change would create a management cycle.");
     seen.add(nextId);cursor=await employeeRepository.get({employeeId:nextId});
    }
   }
   if(current.departmentId!==departmentId&&current.accountId){
    if(typeof departmentAccessRevocationAdapter?.revokeForTransfer!=="function")fail("DEPARTMENT_ACCESS_SYNC_UNAVAILABLE","Department access could not be safely synchronized; transfer was not applied.");
    try{await departmentAccessRevocationAdapter.revokeForTransfer({accountId:current.accountId,fromDepartmentId:current.departmentId,actorId:actor.accountId,reason:"Employee transfer: "+reason.trim()});}
    catch{fail("DEPARTMENT_ACCESS_SYNC_FAILED","Former department access could not be revoked; transfer was not applied. Retry after access services recover.");}
   }
   const updated=await employeeRepository.transferDepartment({employeeId,departmentId,positionId:positionId??current.positionId,jobTitle:targetJobTitle,managerEmployeeId,expectedVersion,reason,updatedAt:clock().toISOString(),updatedBy:actor.accountId});
   if(!updated)fail("EMPLOYEE_VERSION_CONFLICT","Employee changed since it was loaded. Refresh and retry.");
   await audited(actor,"employee.transferred",employeeId,reason);await emitLifecycle(updated,"employee.transferred",employeeId);
   return safeEmployee(updated);
  },
  async changeEmploymentStatus({actor,employeeId,status,effectiveAt,reason,expectedVersion}) {
   await permit(actor,PERMISSIONS.manage);
   if(!EMPLOYMENT.has(status)||!nonempty(reason)||!nonempty(effectiveAt)||!Number.isSafeInteger(expectedVersion)||expectedVersion<1)fail("INVALID_CHANGE","Valid status, effective date, reason and expectedVersion are required.");
   const current=await employeeRepository.get({employeeId});
   if(!current) return null;
   if(status==="resigned"||status==="terminated")fail("EXIT_WORKFLOW_REQUIRED","Resignation and termination must be completed through the approved employee exit workflow, including clearance and final payroll review.");
   if(!TRANSITIONS[current.status]?.includes(status))fail("INVALID_TRANSITION","Employment status transition is not permitted.");
   const date=new Date(effectiveAt);if(!Number.isFinite(date.getTime()))fail("INVALID_DATE","Effective date is invalid.");
   const updated=await employeeRepository.updateLifecycle({employeeId,expectedVersion,patch:{status,effectiveAt:date.toISOString(),statusReason:reason,updatedAt:clock().toISOString()}});
   if(!updated)fail("EMPLOYEE_VERSION_CONFLICT","Employee changed since it was loaded. Refresh and retry.");
   await audited(actor,"employee.status_changed",employeeId,reason);const eventType=status==="active"?"employee.activated":status==="terminated"?"employee.terminated":status==="retired"?"employee.retired":"employee.status_changed";await emitLifecycle(updated,eventType,employeeId);
   return safeEmployee(updated);
  },
  async createPayrollDraft({actor,payPeriod,entries,reason}) {
   await permit(actor,PERMISSIONS.payrollDraft);
   if(!nonempty(payPeriod)||!Array.isArray(entries)||entries.length===0||!nonempty(reason))fail("INVALID_PAYROLL","Pay period, entries and reason are required.");
   for(const e of entries)if(!rec(e)||!nonempty(e.employeeId)||!Number.isSafeInteger(e.grossMinor)||e.grossMinor<0||!Number.isSafeInteger(e.deductionsMinor)||e.deductionsMinor<0||e.deductionsMinor>e.grossMinor||!/^[A-Z]{3}$/.test(e.currency))fail("INVALID_PAYROLL_ENTRY","Each payroll entry needs employee, non-negative integer minor-unit amounts and currency.");
   const draft=await payrollRepository.createDraft({payPeriod,entries:entries.map(e=>({...e,netMinor:e.grossMinor-e.deductionsMinor})),createdBy:actor.accountId,reason});
   await audited(actor,"payroll.draft_created",draft.id,reason);
   return draft;
  },
  async submitPayrollForApproval({actor,payrollId,reason}) {
   await permit(actor,PERMISSIONS.payrollSubmit);
   if(!nonempty(reason))fail("AUDIT_REASON_REQUIRED","Reason is required.");
   const result=await payrollRepository.submitForApproval({payrollId,submittedBy:actor.accountId,reason});
   if(result)await audited(actor,"payroll.submitted_for_approval",payrollId,reason);
   return result;
  },
  async approvePayrollPayment({actor,payrollId,approvalReason,providerReference,paidAt,expectedVersion}) {
   await permit(actor,PERMISSIONS.payrollApprove);
   if(!nonempty(payrollId)||!nonempty(approvalReason))fail("AUDIT_REASON_REQUIRED","Payroll ID and approval reason are required.");
   if(!nonempty(providerReference)||!nonempty(paidAt))fail("PAYMENT_EVIDENCE_REQUIRED","A verified provider reference and payment timestamp are required.");
   const paymentDate=new Date(paidAt);
   if(!Number.isFinite(paymentDate.getTime()))fail("INVALID_PAYMENT_DATE","Provider payment timestamp is invalid.");
   // This records provider-confirmed evidence; it never initiates a transfer.
   const result=await payrollRepository.recordApprovedPayment({
    payrollId,approvedBy:actor.accountId,approvalReason,providerReference:providerReference.trim(),
    paidAt:paymentDate.toISOString(),expectedVersion,approvedAt:clock().toISOString()
   });
   if(result)await audited(actor,"payroll.payment_recorded",payrollId,approvalReason);
   return result;
  },
  async publishVacancy({actor,vacancy,mode="automatic",reason}) {
   await permit(actor,PERMISSIONS.hiring);
   if(!careersAdapter||typeof careersAdapter.publishOrUpdate!=="function")fail("CAREERS_UNAVAILABLE","Careers adapter is not configured.");
   if(!rec(vacancy)||!nonempty(vacancy.requisitionId)||!nonempty(vacancy.title)||!nonempty(vacancy.departmentId)||!["automatic","manual"].includes(mode))fail("INVALID_VACANCY","Approved requisition details and a valid mode are required.");
   if(mode==="manual"&&!nonempty(reason))fail("AUDIT_REASON_REQUIRED","Manual vacancy updates require a reason.");
   const result=await careersAdapter.publishOrUpdate({vacancy,mode,actorId:actor.accountId,reason:reason??"Approved requisition sync"});
   await audited(actor,"careers.vacancy_published",vacancy.requisitionId,reason??"Approved requisition sync");
   return result;
  },
  async createTeamWorkItem({actor,workItem}) {
   await permit(actor,PERMISSIONS.collaboration);
   if(!collaborationAdapter||typeof collaborationAdapter.createWorkItem!=="function")fail("COLLABORATION_UNAVAILABLE","Collaboration adapter is not configured.");
   if(!rec(workItem)||!nonempty(workItem.title)||!nonempty(workItem.teamId)||!nonempty(workItem.projectId))fail("INVALID_WORK_ITEM","Title, team and project are required.");
   return collaborationAdapter.createWorkItem({workItem,createdBy:actor.accountId});
  }
 });
}
