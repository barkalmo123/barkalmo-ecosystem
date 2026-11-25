/**
 * Employee performance and development domain service.
 * All storage, authorization, department scope and notifications are injected.
 * This module never grants a promotion or changes compensation automatically.
 */
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const text=v=>typeof v==="string"&&v.trim().length>0;
const date=v=>{const d=new Date(v);return Number.isFinite(d.getTime())?d:null;};
const RIGHTS=Object.freeze({
 objectiveWrite:"hr:performance:objectives:manage",reviewWrite:"hr:performance:reviews:manage",
 reviewRead:"hr:performance:reviews:read",probationManage:"hr:probation:manage",
 developmentManage:"hr:development:manage",promotionRecommend:"hr:promotion:recommend"
});
const REVIEW_STATES=new Set(["draft","submitted","acknowledged","closed"]);
const SCORE=v=>Number.isFinite(v)&&v>=1&&v<=5;
export function createPerformanceDevelopment({repository,employeeRepository,authorization,scopeResolver,audit,clock=()=>new Date()}={}){
 if(!repository||!employeeRepository||typeof authorization!=="function"||typeof scopeResolver!=="function"||typeof audit!=="function")throw new TypeError("Performance repository, employee repository, authorization, scope and audit adapters are required.");
 for(const m of ["createObjective","listObjectives","getObjective","updateObjective","createReview","getReview","listReviews","updateReview","createProbation","getProbation","updateProbation","createDevelopmentPlan","listDevelopmentPlans","createPromotionRecommendation","listPromotionRecommendations"])if(typeof repository[m]!=="function")throw new TypeError("repository."+m+" is required.");
 async function permit(actor,right){if(!actor||!text(actor.accountId))fail("AUTH_REQUIRED","Verified account identity required.");let ok=false;try{ok=await authorization({actor,permission:right});}catch{}if(ok!==true)fail("FORBIDDEN","Permission denied.");}
 async function scope(actor){let s;try{s=await scopeResolver({actor});}catch{}if(!s||typeof s.allDepartments!=="boolean"||(!s.allDepartments&&(!Array.isArray(s.departmentIds)||!s.departmentIds.length)))fail("FORBIDDEN","Trusted department scope unavailable.");return s;}
 async function employee(actor,employeeId,{own=false}={}){const e=await employeeRepository.get({employeeId});if(!e)return null;if(own&&e.accountId!==actor.accountId)fail("FORBIDDEN","You can access only your own employee record.");return e;}
 async function inScope(actor,e){const s=await scope(actor);if(!s.allDepartments&&!s.departmentIds.includes(e.departmentId))fail("FORBIDDEN","Employee is outside your assigned departments.");return e;}
 async function log(actor,action,targetId,reason){await audit({actorId:actor.accountId,action,targetId,reason,occurredAt:clock().toISOString()});}
 function version(v){if(!Number.isSafeInteger(v)||v<1)fail("INVALID_VERSION","Positive expectedVersion required.");}
 return Object.freeze({
  permissions:RIGHTS,
  async createObjective({actor,employeeId,title,description,measure,target,dueAt,weight=1,expectedVersion}){
   await permit(actor,RIGHTS.objectiveWrite);version(expectedVersion);
   if(!text(employeeId)||!text(title)||!text(measure)||!text(target)||!date(dueAt)||!Number.isFinite(weight)||weight<=0||weight>100)fail("INVALID_OBJECTIVE","Employee, title, measure, target, due date and valid weight are required.");
   const e=await employee(actor,employeeId);if(!e)return null;await inScope(actor,e);
   const saved=await repository.createObjective({objective:{employeeId,departmentId:e.departmentId,title,description: text(description)?description.trim():null,measure,target,dueAt:new Date(dueAt).toISOString(),weight,status:"active",createdBy:actor.accountId,createdAt:clock().toISOString(),version:1}});
   await log(actor,"hr.performance.objective_created",saved.id,title);return saved;
  },
  async listObjectives({actor,employeeId,limit=100}){
   await permit(actor,RIGHTS.reviewRead);if(!Number.isSafeInteger(limit)||limit<1||limit>200)fail("INVALID_LIMIT","Limit must be 1..200.");
   const e=await employee(actor,employeeId);if(!e)return [];await inScope(actor,e);
   return repository.listObjectives({employeeId,limit});
  },
  async updateObjective({actor,objectiveId,status,progress,notes,expectedVersion}){
   await permit(actor,RIGHTS.objectiveWrite);version(expectedVersion);
   if(!text(objectiveId)||!["active","completed","cancelled"].includes(status)||!Number.isFinite(progress)||progress<0||progress>100)fail("INVALID_OBJECTIVE_UPDATE","Objective, status and progress from 0 to 100 are required.");
   const current=await repository.getObjective?.({objectiveId});if(!current)fail("OBJECTIVE_NOT_FOUND","Objective not found.");
   const e=await employee(actor,current.employeeId);if(!e)return null;await inScope(actor,e);
   const updated=await repository.updateObjective({objectiveId,expectedVersion,patch:{status,progress,notes:text(notes)?notes.trim():null,updatedAt:clock().toISOString(),updatedBy:actor.accountId}});
   if(updated)await log(actor,"hr.performance.objective_updated",objectiveId,status);return updated;
  },
  async createReview({actor,employeeId,periodStart,periodEnd,reviewerEmployeeId,expectedVersion}){
   await permit(actor,RIGHTS.reviewWrite);version(expectedVersion);
   const start=date(periodStart),end=date(periodEnd);if(!text(employeeId)||!start||!end||start>=end||!text(reviewerEmployeeId))fail("INVALID_REVIEW","Employee, reviewer and valid review period are required.");
   const e=await employee(actor,employeeId);if(!e)return null;await inScope(actor,e);
   const reviewer=await employee(actor,reviewerEmployeeId);if(!reviewer)fail("REVIEWER_NOT_FOUND","Reviewer employee does not exist.");
   const saved=await repository.createReview({review:{employeeId,departmentId:e.departmentId,reviewerEmployeeId,periodStart:start.toISOString(),periodEnd:end.toISOString(),status:"draft",ratings:{},strengths:null,improvements:null,employeeComments:null,createdBy:actor.accountId,createdAt:clock().toISOString(),version:1}});
   await log(actor,"hr.performance.review_created",saved.id,"Review cycle created");return saved;
  },
  async submitReview({actor,reviewId,ratings,strengths,improvements,expectedVersion}){
   await permit(actor,RIGHTS.reviewWrite);version(expectedVersion);
   if(!text(reviewId)||!ratings||typeof ratings!=="object"||Array.isArray(ratings)||!Object.keys(ratings).length||Object.values(ratings).some(v=>!SCORE(v))||!text(strengths)||!text(improvements))fail("INVALID_REVIEW","Ratings from 1–5, strengths and improvement areas are required.");
   const current=await repository.getReview({reviewId});if(!current)return null;if(current.status!=="draft")fail("REVIEW_NOT_DRAFT","Only draft reviews can be submitted.");
   const e=await employee(actor,current.employeeId);if(!e)return null;await inScope(actor,e);
   const updated=await repository.updateReview({reviewId,expectedVersion,patch:{ratings:{...ratings},strengths:strengths.trim(),improvements:improvements.trim(),status:"submitted",submittedBy:actor.accountId,submittedAt:clock().toISOString()}});
   if(updated)await log(actor,"hr.performance.review_submitted",reviewId,"Performance review submitted");return updated;
  },
  async acknowledgeReview({actor,reviewId,comments,expectedVersion}){
   await permit(actor,RIGHTS.reviewRead);version(expectedVersion);
   const current=await repository.getReview({reviewId});if(!current)return null;
   const e=await employee(actor,current.employeeId,{own:true});if(!e)fail("EMPLOYEE_NOT_FOUND","Employee not found.");
   if(current.status!=="submitted")fail("REVIEW_NOT_SUBMITTED","Only submitted reviews can be acknowledged.");
   const updated=await repository.updateReview({reviewId,expectedVersion,patch:{status:"acknowledged",employeeComments:text(comments)?comments.trim():null,acknowledgedAt:clock().toISOString()}});
   if(updated)await log(actor,"hr.performance.review_acknowledged",reviewId,"Employee acknowledged review");return updated;
  },
  async recordProbation({actor,employeeId,startAt,endAt,decision="pending",notes,expectedVersion}){
   await permit(actor,RIGHTS.probationManage);version(expectedVersion);
   const start=date(startAt),end=date(endAt);if(!text(employeeId)||!start||!end||start>=end||!["pending","confirm","extend","end_employment"].includes(decision))fail("INVALID_PROBATION","Employee, valid probation dates and decision are required.");
   const e=await employee(actor,employeeId);if(!e)return null;await inScope(actor,e);
   const saved=await repository.createProbation({probation:{employeeId,departmentId:e.departmentId,startAt:start.toISOString(),endAt:end.toISOString(),decision,notes:text(notes)?notes.trim():null,recordedBy:actor.accountId,recordedAt:clock().toISOString(),version:1}});
   await log(actor,"hr.probation.recorded",saved.id,decision);return saved;
  },
  async createDevelopmentPlan({actor,employeeId,skills,trainingActions,reviewAt,expectedVersion}){
   await permit(actor,RIGHTS.developmentManage);version(expectedVersion);
   if(!text(employeeId)||!Array.isArray(skills)||!skills.length||skills.some(s=>!text(s))||!Array.isArray(trainingActions)||!trainingActions.length||trainingActions.some(s=>!text(s))||!date(reviewAt))fail("INVALID_DEVELOPMENT_PLAN","Employee, skills, training actions and review date are required.");
   const e=await employee(actor,employeeId);if(!e)return null;await inScope(actor,e);
   const saved=await repository.createDevelopmentPlan({plan:{employeeId,departmentId:e.departmentId,skills:skills.map(s=>s.trim()),trainingActions:trainingActions.map(s=>s.trim()),reviewAt:new Date(reviewAt).toISOString(),status:"active",createdBy:actor.accountId,createdAt:clock().toISOString(),version:1}});
   await log(actor,"hr.development.plan_created",saved.id,"Development plan created");return saved;
  },
  async recommendPromotion({actor,employeeId,proposedTitle,reason,evidenceReferences=[],expectedVersion}){
   await permit(actor,RIGHTS.promotionRecommend);version(expectedVersion);
   if(!text(employeeId)||!text(proposedTitle)||!text(reason)||!Array.isArray(evidenceReferences)||evidenceReferences.some(x=>!text(x)))fail("INVALID_PROMOTION_RECOMMENDATION","Employee, proposed title, reason and valid evidence references are required.");
   const e=await employee(actor,employeeId);if(!e)return null;await inScope(actor,e);
   const saved=await repository.createPromotionRecommendation({recommendation:{employeeId,departmentId:e.departmentId,currentTitle:e.jobTitle,proposedTitle:proposedTitle.trim(),reason:reason.trim(),evidenceReferences:[...evidenceReferences],status:"pending_authorized_review",createdBy:actor.accountId,createdAt:clock().toISOString(),version:1}});
   await log(actor,"hr.promotion.recommended",saved.id,reason);return saved;
  }
 });
}
