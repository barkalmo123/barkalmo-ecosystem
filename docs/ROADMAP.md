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


## Phase 36 — Careers recruitment and applicant management
- [x] Add approved-workforce-requisition-gated vacancy publication.
- [x] Add verified applicant submission, duplicate prevention, applicant-owned withdrawal and controlled stage transitions.
- [x] Add interview scheduling, structured assessment records and confidential offer draft/approval/acceptance.
- [x] Add accepted-offer hire handoff to pending HR onboarding; do not auto-create employee or payroll records.
- [x] Add route declarations, vacancy/application/offer schemas, repository conformance contract, authored tests, docs and HTML preview.
- [ ] Implement durable Careers repositories, applicant ownership and optimistic version guarantees.
- [ ] Connect private CV/document storage, scanning, consent, retention, email/SMS notifications and candidate portal.
- [ ] Connect approved workforce requisition API and HR onboarding receiver with idempotent retries.
- [ ] Mount routes behind trusted identity/capability checks, abuse controls and audit logging.
- [ ] Complete Kenya employment, data protection, equal opportunity and retention review; run tests and staging acceptance.


## Phase 37 — Living candidate profiles and AI-assisted recruitment
- [x] Add candidate-owned editable profiles and reusable profile snapshots on applications.
- [x] Add private CV extraction contract with consent, malware scan and candidate confirmation gates.
- [x] Add transparent job-related vacancy match scoring, evidence and missing-criteria output.
- [x] Add AI-assisted vacancy drafts with specifications, description, responsibilities, qualifications, skills and how-to-apply.
- [x] Require administrator review and approved requisition before vacancy publication.
- [x] Add schemas, route declarations, authored tests, docs and HTML preview.
- [ ] Connect durable candidate profile repositories, CV parser/storage and approved AI provider.
- [ ] Validate scoring taxonomy, accuracy, bias, correction and appeal workflows before production use.
- [ ] Mount candidate/admin routes and complete privacy/security review.

## Phase 38 — Employee onboarding and induction
- [x] Add HR receiver for verified accepted Careers offer handoffs; duplicate handoffs resolve to existing onboarding case.
- [x] Require HR approval before creating an employee record; new records begin in onboarding status.
- [x] Add employment details, reporting manager validation and approved department inheritance.
- [x] Add induction tasks, ownership/deadline assignment, evidence and reasoned completion/waiver.
- [x] Add restricted employment document references and equipment allocation/return records.
- [x] Add identity-verified, checklist-gated activation invitation request with idempotency key.
- [x] Add schemas, route declarations, repository contract, authored tests, docs and HTML preview.
- [ ] Implement durable HR onboarding and employee repositories with unique hire-handoff/employee-number constraints and atomic versions.
- [ ] Connect authenticated Careers accepted-handoff verification, private document storage, asset inventory and identity provisioning.
- [ ] Mount routes, enforce department-scoped reads, execute tests and complete Kenya employment/privacy review.
