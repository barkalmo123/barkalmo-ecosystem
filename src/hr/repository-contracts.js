/**
 * Runtime conformance checks for HR persistence adapters.
 *
 * This module validates adapter shape only. It does not create persistence,
 * guarantee database transactions, or prove tenant/department isolation.
 */
const METHODS=Object.freeze({
 employeeRepository:["create","get","list","updateLifecycle","transferDepartment","getByAccountId"],
 departmentRepository:["create","get","list","update","archive"],
 payrollRepository:["createDraft","get","submitForApproval","recordApprovedPayment"],
 paymentStatusRepository:["listForEmployees"],
 payrollAmountRepository:["listForPeriod"],
 auditRepository:["append"],
 leaveRepository:["create","get","listForEmployee","listForDepartments","review"],
 attendanceRepository:["listForEmployee","report"],
 payslipRepository:["listForEmployee"],
 onboardingRepository:["getChecklist","updateChecklist"]
});
function validate(name,adapter,required){
 if(!adapter||typeof adapter!=="object"||Array.isArray(adapter))throw new TypeError(name+" must be an adapter object.");
 const missing=required.filter(method=>typeof adapter[method]!=="function");
 if(missing.length)throw new TypeError(name+" is missing required methods: "+missing.join(", ")+".");
}
export function assertHrRepositoryBundle(bundle,{selfService=false}={}){
 if(!bundle||typeof bundle!=="object"||Array.isArray(bundle))throw new TypeError("HR repository bundle is required.");
 const keys=["employeeRepository","departmentRepository","payrollRepository","paymentStatusRepository","payrollAmountRepository","auditRepository"];
 if(selfService)keys.push("leaveRepository","attendanceRepository","payslipRepository","onboardingRepository");
 for(const key of keys)validate(key,bundle[key],METHODS[key]);
 return true;
}
export function createHrRepositoryBundle(bundle,options){
 assertHrRepositoryBundle(bundle,options);
 return Object.freeze(Object.fromEntries(Object.entries(bundle).map(([key,value])=>[key,value])));
}
/**
 * Required adapter query guarantees:
 * - employeeRepository.transferDepartment must atomically compare expectedVersion and change departmentId with transfer metadata.
 * - employeeRepository.list({departmentIds}) must apply the department predicate
 *   inside the database query before limit/pagination, not only in service memory.
 * - payrollAmountRepository.listForPeriod({departmentIds}) must do the same.
 * - leaveRepository.listForDepartments must join employees and apply departmentIds/status before limit/pagination.
 * - attendanceRepository.report must apply departmentIds inside the data query, not after returning rows.
 * - leaveRepository.review must atomically compare expectedVersion and confirm the request is pending.
 * - paymentStatusRepository.listForEmployees({employeeIds,payPeriod}) must return
 *   only requested employees and the requested pay period.
 * - transferDepartment/updateLifecycle/review/recordApprovedPayment must use expectedVersion in an
 *   atomic compare-and-swap and return null on stale versions.
 * - auditRepository.append must be durable and append-only; it must reject if it
 *   cannot persist. Compensation reads fail closed when the append fails.
 * - recordApprovedPayment must persist providerReference and paidAt as evidence;
 *   it must never call a payment provider or initiate a transfer.
 */

/** Optional exit repository contract; keep separate until the HR deployment opts in. */
export function assertEmployeeExitRepository(adapter){
 validate("employeeExitRepository",adapter,["create","get","update","listDue"]);
 return true;
}
/**
 * Exit adapter guarantees:
 * - create persists a unique exit case and its initial clearance items.
 * - update atomically compares expectedVersion, applies the patch and increments version;
 *   return null for stale versions.
 * - listDue returns approved cases whose effective date is due, with stable pagination.
 * - identity revocation and product-membership adapters accept the same stable idempotency
 *   key so a retry after a partial cross-product failure is safe.
 */

/** Optional performance repository conformance contract. */
export function assertPerformanceRepository(adapter){
 validate("performanceRepository",adapter,[
  "createObjective","listObjectives","getObjective","updateObjective",
  "createReview","getReview","listReviews","updateReview",
  "createProbation","getProbation","updateProbation",
  "createDevelopmentPlan","listDevelopmentPlans",
  "createPromotionRecommendation","listPromotionRecommendations"
 ]);
 return true;
}
/**
 * Performance adapter guarantees:
 * - Every employee-scoped list query applies department/tenant scope before pagination.
 * - All updateObjective/updateReview/updateProbation operations compare expectedVersion atomically.
 * - Review acknowledgement verifies the requesting account is bound to the employee record.
 * - Review content and compensation data are separately permissioned and audit logged.
 * - Promotion recommendations never mutate employee jobTitle, salary or payroll.
 */


/** Optional workforce planning repository conformance contract. */
export function assertWorkforcePlanningRepository(adapter){
 validate("workforceRepository",adapter,[
  "createPosition","getPosition","listPositions","updatePosition",
  "createBudget","getBudget","listBudgets","createRequisitionLink",
  "getRequisitionLink","listOpenRequisitions"
 ]);
 return true;
}
/**
 * Workforce adapter guarantees:
 * - Position codes are unique within the organization and updates use atomic expectedVersion.
 * - listPositions/listBudgets/listOpenRequisitions apply departmentIds in the database query before pagination.
 * - listActiveByDepartments returns only current employee assignments and includes positionId.
 * - Requisition links enforce a unique idempotencyKey and are safely retryable.
 * - Budget compensation fields are returned only after a separately authorized service request.
 * - Careers draft creation/approval is idempotent; approval is not publication unless Careers explicitly does so.
 */


/** Optional Careers recruitment repository conformance contract. */
export function assertRecruitmentRepository(adapter){
 validate("recruitmentRepository",adapter,[
  "createVacancy","getVacancy","listVacancies","updateVacancy",
  "createApplication","getApplication","getApplicationByApplicantAndVacancy","listApplications","updateApplication",
  "createInterview","listInterviews","recordAssessment","createOffer","getOffer","updateOffer",
  "createHireHandoff","getHireHandoff"
 ]);
 return true;
}
/**
 * Recruitment adapter guarantees:
 * - Unique vacancy/requisition association and unique applicantId + vacancyId application.
 * - Applicant ownership checks and recruiter role filters occur in the query, before pagination.
 * - Application and offer updates atomically compare expectedVersion.
 * - CVs and candidate documents are private objects with malware scanning and time-limited access.
 * - Offer amounts are not returned to unauthorized readers; audit reads and decisions.
 * - Hire handoffs are idempotent and cannot create/activate an employee without HR acceptance.
 * - Careers retains its own applicant database; HR receives only the approved hire handoff contract.
 */


/** Optional employee onboarding repository conformance contract. */
export function assertEmployeeOnboardingRepository(adapter){
 validate("employeeOnboardingRepository",adapter,[
  "getByHandoffId","createCase","getCase","updateCase","listCases",
  "createTask","updateTask","listTasks","createDocumentRecord","listDocuments",
  "createEquipmentAllocation","listEquipment","updateEquipment"
 ]);
 return true;
}
/**
 * Onboarding adapter guarantees:
 * - Unique handoffId and unique employeeNumber/hireHandoffId prevent duplicate hires.
 * - updateCase/updateTask use atomic expectedVersion checks and increment versions.
 * - getByHandoffId is idempotent and returns the existing onboarding case on retries.
 * - listCases applies trusted department/tenant scope before pagination and excludes restricted document/compensation fields.
 * - Document records contain private object references only; no file bytes or public URLs.
 * - Equipment allocation/return operations are auditable and preserve custody history.
 * - Identity invitation requests use an idempotency key and never persist passwords or credentials.
 */

/** Optional outbox contract for cross-product employee lifecycle delivery. */
export function assertEmployeeLifecycleOutboxRepository(adapter){
 validate("employeeLifecycleOutboxRepository",adapter,["createIfAbsent","listDue","markDelivered","markFailed","getByIdempotencyKey"]);
 return true;
}
/**
 * Outbox adapter guarantees:
 * - createIfAbsent is durable and uniquely constrained by idempotencyKey.
 * - listDue claims/leases events atomically so concurrent workers do not race.
 * - markDelivered and markFailed compare expectedVersion atomically.
 * - failed deliveries remain retryable; consumer acknowledgements are retained.
 * - consumer adapters are idempotent and reject stale lifecycleVersion values.
 * - no consumer adapter receives salary, bank, national ID, tax PIN or credentials.
 */
