# Phase 32 — Department manager scope and reporting

## Delivered
- Added a dedicated department manager operations service with trusted scope resolution.
- Team directory filters by assigned departments and strips salary, bank, tax and personal identity fields.
- Leave queues are filtered by department; individual leave decisions verify the employee's department before review and audit the decision.
- Attendance reports receive department predicates from trusted scope, not browser-selected authority.
- Organization-wide HR users can receive an explicit `allDepartments` scope from the trusted resolver.
- Added protected route declarations, framework-neutral HTTP dispatch, concrete dedicated-HR runtime wiring, authored tests, and an HTML preview.
- Added a department-scoped daily service-payment view for HODs, with a separate self-service view for employees and all-day historical access.
- Added the daily-payment read route to the central gateway dispatcher and dedicated HR adapter.

## Required repository guarantees
- `employeeRepository.list` must apply `departmentIds` inside the database query before pagination.
- `leaveRepository.listForDepartments` must join/filter the employee department in the query before pagination; never fetch global leave rows and filter in application memory.
- `attendanceRepository.report` must enforce department predicates inside the query.
- `leaveRepository.review` must atomically compare `expectedVersion` and ensure the target request remains pending.
- Manager scope resolution must derive department membership from trusted assignments. A browser-supplied department ID may narrow a request, never widen it.

## Routes
- GET `/v1/hr/manager/team`
- GET `/v1/hr/manager/leave-queue`
- POST `/v1/hr/manager/leave-queue/{requestId}/decision`
- GET `/v1/hr/manager/attendance`

## Not production-connected
No concrete HR repositories, trusted role/department resolver, gateway mounting, real attendance source, leave policy engine or deployed manager UI is connected. Tests are authored but not executed. This is an API and UI foundation, not a live HR system.

- GET `/v1/hr/manager/daily-payments` — verified customer-service receipts and currency-separated totals for the manager's trusted department scope.

## Payment configuration dependency
The payment service and PostgreSQL repository are now composed by the dedicated HR adapter. The migration creates an append-only ledger and grants only the dedicated `barkalmo_hr_app` role. It is intentionally not applied automatically. Until the migration is applied and Super Admin configures verified provider attribution, the payment endpoints fail closed with a configuration-unavailable response. No payment data is fabricated.


## Employee assigned-work inbox
- The employee workspace now loads `GET /v1/hr/team/my-work-items` alongside attendance, leave, payslips and daily payments.
- The API resolves the employee record from the authenticated account; it does not accept an employee ID from the browser.
- The repository filters by the resolved employee assignment, and the response projects only approved work-item fields.
- Work inbox access remains governed by `team:collaboration:use`. If no employee record is linked, the endpoint fails closed.


## Employee workplace request centre
- Employees can submit equipment, expense reimbursement, profile correction, IT support and workplace support requests from their self-service workspace.
- Requests are tied to the employee and department resolved from the verified session. Browser-supplied employee or department IDs are not accepted.
- Employee request history is private to the requesting employee.
- HOD / authorized HR reviewers use `GET /v1/hr/manager/workplace-requests` and `POST /v1/hr/manager/workplace-requests/:id/decision`.
- The reviewer queue is filtered by trusted department scope; review requires `hr:workplace-requests:review`, a reason and optimistic record version.
- Decisions are approved, declined or returned for more information. Every submission and review is audited.
- Expense claims store a bounded amount in minor currency units and currency code. This workflow does not initiate a reimbursement or payment; finance settlement remains a separate approval process.

## Finance handoff for approved employee expenses
- The HR API exposes only approved expense claims to accounts authorized with `finance:company:manage` at `GET /v1/hr/finance/approved-expense-claims`.
- The feed is filtered by the trusted Finance department scope and contains only expense-category requests with HR status `approved`.
- The Finance workspace can create a separate `expense_claim` approval using the HR request ID as its reference, preserving the employee claim's department, amount and currency.
- The Finance approval repository uses a deterministic idempotency key derived from the HR claim ID and version. Finance approval decisions remain a separate permission-checked, audited action.
- Neither HR approval nor Finance approval initiates a bank transfer. Reimbursement execution and settlement evidence remain separate controls.
