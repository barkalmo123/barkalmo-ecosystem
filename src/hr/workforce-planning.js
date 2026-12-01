/** Workforce establishment, staffing analysis and approval-gated Careers handoff. */
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const text=v=>typeof v==="string"&&v.trim().length>0;
const obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const RIGHTS=Object.freeze({read:"hr:workforce:read",manage:"hr:workforce:manage",budgetRead:"hr:workforce:budget:read",requisitionApprove:"hr:workforce:requisition:approve"});
const TYPES=new Set(["full_time","part_time","contract","intern","temporary"]);
const CURRENCIES=new Set(["KES","USD","EUR","GBP"]);
export function createWorkforcePlanning({repository,departmentRepository,employeeRepository,authorization,scopeResolver,audit,careersAdapter,clock=()=>new Date()}={}){
 if(!repository||!departmentRepository||!employeeRepository||typeof authorization!=="function"||typeof scopeResolver!=="function"||typeof audit!=="function")throw new TypeError("Workforce repositories, authorization, scope and audit adapters are required.");
 for(const m of ["createPosition","getPosition","listPositions","updatePosition","createBudget","getBudget","listBudgets","createRequisitionLink","getRequisitionLink"])if(typeof repository[m]!=="function")throw new TypeError("repository."+m+" is required.");
 const permit=async(actor,right)=>{if(!actor||!text(actor.accountId))fail("AUTH_REQUIRED","Verified identity required.");let ok=false;try{ok=await authorization({actor,permission:right});}catch{}if(ok!==true)fail("FORBIDDEN","Permission denied.");};
 const scope=async actor=>{let s;try{s=await scopeResolver({actor});}catch{}if(!s||typeof s.allDepartments!=="boolean"||(!s.allDepartments&&(!Array.isArray(s.departmentIds)||!s.departmentIds.length)))fail("FORBIDDEN","Trusted department scope unavailable.");return s;};
 const log=async(actor,action,id,reason)=>audit({actorId:actor.accountId,action,targetId:id,reason,occurredAt:clock().toISOString()});
 const allowed=async(actor,departmentId)=>{const s=await scope(actor);if(!s.allDepartments&&!s.departmentIds.includes(departmentId))fail("FORBIDDEN","Department is outside your assigned scope.");return s;};
 const clean=s=>s.trim();
 async function validateDepartment(id){if(!text(id))fail("INVALID_DEPARTMENT","Department is required.");const d=await departmentRepository.get({departmentId:id});if(!d)fail("DEPARTMENT_NOT_FOUND","Department does not exist.");if(d.status!=="active")fail("DEPARTMENT_NOT_ACTIVE","Department is archived.");return d;}
 async function checkReportingLine(positionId,managerPositionId){if(managerPositionId===positionId)fail("HIERARCHY_CYCLE","A position cannot report to itself.");let cursor=managerPositionId,seen=new Set();while(cursor){if(cursor===positionId)fail("HIERARCHY_CYCLE","Reporting line would create a hierarchy cycle.");if(seen.has(cursor))fail("HIERARCHY_CYCLE","Existing reporting hierarchy contains a cycle.");seen.add(cursor);const p=await repository.getPosition({positionId:cursor});if(!p)fail("REPORTING_POSITION_NOT_FOUND","Reporting position does not exist.");cursor=p.reportsToPositionId??null;}}
 return Object.freeze({
  permissions:RIGHTS,
  async createPosition({actor,position,reason}){await permit(actor,RIGHTS.manage);if(!obj(position)||!text(position.code)||!text(position.title)||!text(position.departmentId)||!TYPES.has(position.employmentType)||!Number.isSafeInteger(position.approvedHeadcount)||position.approvedHeadcount<1||position.approvedHeadcount>10000||!text(reason))fail("INVALID_POSITION","Position code, title, department, employment type, positive approved headcount and reason are required.");await validateDepartment(position.departmentId);const value={code:clean(position.code).toUpperCase(),title:clean(position.title),departmentId:position.departmentId,employmentType:position.employmentType,approvedHeadcount:position.approvedHeadcount,reportsToPositionId:position.reportsToPositionId??null,status:"active"};if(!/^[A-Z0-9][A-Z0-9_-]{1,29}$/.test(value.code))fail("INVALID_POSITION_CODE","Position code must be 2–30 uppercase letters, digits, hyphens or underscores.");if(value.reportsToPositionId)await checkReportingLine(null,value.reportsToPositionId);const saved=await repository.createPosition({position:{...value,createdBy:actor.accountId,createdAt:clock().toISOString(),version:1}});await log(actor,"hr.workforce.position_created",saved.id,reason);return saved;},
  async listPositions({actor,departmentId=null,includeArchived=false}){await permit(actor,RIGHTS.read);const s=await scope(actor);if(departmentId)await allowed(actor,departmentId);const departmentIds=s.allDepartments?(departmentId?[departmentId]:null):(departmentId?[departmentId]:s.departmentIds);return repository.listPositions({departmentIds,includeArchived});},
  async updatePosition({actor,positionId,patch,expectedVersion,reason}){await permit(actor,RIGHTS.manage);if(!text(positionId)||!obj(patch)||!Object.keys(patch).length||Object.keys(patch).some(k=>!["title","approvedHeadcount","reportsToPositionId","status"].includes(k))||!text(reason)||!Number.isSafeInteger(expectedVersion)||expectedVersion<1)fail("INVALID_POSITION_UPDATE","Valid patch, reason and expectedVersion required.");const current=await repository.getPosition({positionId});if(!current)return null;await allowed(actor,current.departmentId);if(patch.approvedHeadcount!==undefined&&(!Number.isSafeInteger(patch.approvedHeadcount)||patch.approvedHeadcount<1))fail("INVALID_HEADCOUNT","Approved headcount must be a positive integer.");if(patch.reportsToPositionId!==undefined&&patch.reportsToPositionId!==null)await checkReportingLine(positionId,patch.reportsToPositionId);if(patch.status!==undefined&&!["active","archived"].includes(patch.status))fail("INVALID_STATUS","Status must be active or archived.");const saved=await repository.updatePosition({positionId,patch,expectedVersion,updatedBy:actor.accountId,updatedAt:clock().toISOString()});if(saved)await log(actor,"hr.workforce.position_updated",positionId,reason);return saved;},
  async createBudget({actor,budget,reason}){await permit(actor,RIGHTS.manage);if(!obj(budget)||!text(budget.departmentId)||!/^(?:\d{4})-(?:0[1-9]|1[0-2])$/.test(budget.period)||!Number.isSafeInteger(budget.headcountLimit)||budget.headcountLimit<0||!CURRENCIES.has(budget.currency)||!Number.isSafeInteger(budget.compensationEnvelopeMinor)||budget.compensationEnvelopeMinor<0||!text(reason))fail("INVALID_BUDGET","Department, YYYY-MM period, headcount limit, supported currency, non-negative compensation envelope and reason required.");await validateDepartment(budget.departmentId);await allowed(actor,budget.departmentId);const saved=await repository.createBudget({budget:{departmentId:budget.departmentId,period:budget.period,headcountLimit:budget.headcountLimit,currency:budget.currency,compensationEnvelopeMinor:budget.compensationEnvelopeMinor,status:"draft",createdBy:actor.accountId,createdAt:clock().toISOString(),version:1}});await log(actor,"hr.workforce.budget_created",saved.id,reason);return saved;},
  async listBudgets({actor,period,includeAmounts=false}){await permit(actor,RIGHTS.read);const s=await scope(actor);let canAmounts=false;if(includeAmounts){await permit(actor,RIGHTS.budgetRead);canAmounts=true;}const budgets=await repository.listBudgets({period:period??null,departmentIds:s.allDepartments?null:s.departmentIds});return budgets.map(b=>{const {compensationEnvelopeMinor,...safe}=b;return canAmounts?b:safe;});},
  async analyze({actor,departmentId=null}){await permit(actor,RIGHTS.read);const s=await scope(actor);if(departmentId)await allowed(actor,departmentId);const departmentIds=s.allDepartments?(departmentId?[departmentId]:null):(departmentId?[departmentId]:s.departmentIds);const positions=await repository.listPositions({departmentIds,includeArchived:false});const employees=await employeeRepository.listActiveByDepartments({departmentIds});const requisitions=await repository.listOpenRequisitions({departmentIds});return positions.map(p=>{const assigned=employees.filter(e=>e.positionId===p.id&&["onboarding","active","on_leave"].includes(e.status)).length;const open=requisitions.filter(r=>r.positionId===p.id&&["draft","draft_pending_hr_approval","pending_hr_approval","approved","open"].includes(r.status)).length;const vacant=Math.max(0,p.approvedHeadcount-assigned);return {positionId:p.id,code:p.code,title:p.title,departmentId:p.departmentId,approvedHeadcount:p.approvedHeadcount,occupied:assigned,vacant,coveredByOpenRequisitions:Math.min(vacant,open),uncoveredGap:Math.max(0,vacant-open),overCapacity:Math.max(0,assigned-p.approvedHeadcount)};});},
  async suggestRequisition({actor,positionId,reason}){
   await permit(actor,RIGHTS.manage);
   if(!text(positionId)||!text(reason))fail("INVALID_REQUISITION_SUGGESTION","Position and reason required.");
   const p=await repository.getPosition({positionId});
   if(!p)return null;
   await allowed(actor,p.departmentId);
   if(p.status!=="active")fail("POSITION_NOT_ACTIVE","Only active positions can generate a vacancy suggestion.");
   const idempotencyKey="workforce:"+positionId+":"+p.version;
   const existing=await repository.getRequisitionLink({idempotencyKey});
   if(existing&&!["closed","cancelled","rejected"].includes(existing.status))return existing;
   const existingForPosition=await repository.getRequisitionLink({positionId});
   if(existingForPosition&&!["closed","cancelled","rejected"].includes(existingForPosition.status))return existingForPosition;
   const analysis=await this.analyze({actor,departmentId:p.departmentId});
   const gap=analysis.find(x=>x.positionId===positionId);
   if(!gap||gap.uncoveredGap<1)fail("NO_UNCOVERED_VACANCY","No uncovered approved vacancy exists for this position.");
   if(!careersAdapter||typeof careersAdapter.createDraft!=="function")fail("CAREERS_ADAPTER_UNAVAILABLE","Careers draft adapter is not configured.");
   const draft=await careersAdapter.createDraft({idempotencyKey,positionId,departmentId:p.departmentId,title:p.title,employmentType:p.employmentType,approvedHeadcount:p.approvedHeadcount,reason,status:"draft"});
   const link=await repository.createRequisitionLink({idempotencyKey:draft.idempotencyKey||idempotencyKey,positionId,departmentId:p.departmentId,careersRequisitionId:draft.id,status:"draft_pending_hr_approval",createdBy:actor.accountId});
   await log(actor,"hr.workforce.requisition_draft_created",positionId,reason);
   return link;
  },
  async suggestAllRequisitions({actor,reason}){
   await permit(actor,RIGHTS.manage);
   if(!text(reason))fail("INVALID_REQUISITION_SUGGESTION","A reason is required.");
   const s=await scope(actor);
   const positions=await repository.listPositions({departmentIds:s.allDepartments?null:s.departmentIds,includeArchived:false});
   const result={created:[],existing:[],skipped:[]};
   for(const position of positions){
    const idempotencyKey="workforce:"+position.id+":"+position.version;
    const prior=await repository.getRequisitionLink({positionId:position.id});
    if(prior&&!["closed","cancelled","rejected"].includes(prior.status)){result.existing.push({positionId:position.id,requisition:prior});continue;}
    try{const requisition=await this.suggestRequisition({actor,positionId:position.id,reason});result.created.push({positionId:position.id,requisition});}
    catch(error){if(error?.code==="NO_UNCOVERED_VACANCY"){result.skipped.push({positionId:position.id,reason:error.code});continue;}throw error;}
   }
   return {created:result.created,existing:result.existing,skipped:result.skipped,counts:{created:result.created.length,existing:result.existing.length,skipped:result.skipped.length,total:positions.length}};
  },
  async approveRequisition({actor,positionId,reason}){await permit(actor,RIGHTS.requisitionApprove);if(!text(positionId)||!text(reason))fail("INVALID_APPROVAL","Position and approval reason required.");const p=await repository.getPosition({positionId});if(!p)return null;await allowed(actor,p.departmentId);const link=await repository.getRequisitionLink({positionId});if(!link)fail("REQUISITION_NOT_FOUND","No draft requisition exists.");if(link.status!=="draft_pending_hr_approval")fail("REQUISITION_NOT_PENDING","Requisition is not awaiting approval.");const result=await careersAdapter.approveDraft({requisitionId:link.careersRequisitionId,approvedBy:actor.accountId,reason,idempotencyKey:"approve:"+link.idempotencyKey});await repository.updateRequisitionLink({id:link.id,status:"approved",careersStatus:result.status,approvedBy:actor.accountId,approvedAt:clock().toISOString()});await log(actor,"hr.workforce.requisition_approved",positionId,reason);return {...link,status:"approved"};}
 });
}
