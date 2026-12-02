# Phase 44 — Payroll Preparation and Workforce Cost Control

## Delivered foundation
- Payroll preparation orchestrator using active employees, effective-dated compensation, approved attendance inputs and approved leave reconciliation.
- Injected statutory calculator; no statutory rates or thresholds are hard-coded.
- Draft review and submission gate with expected-version checks.
- Department scope and audit requirements.
- Route declarations, schema, tests and preview.

## Payroll workflow
1. HR/authorized payroll operator selects a pay period and employees.
2. System requires active employment, effective compensation, approved attendance and approved leave impact.
3. A versioned statutory calculator returns gross, deduction lines, total deductions, currency and calculation version.
4. Draft is created; authorized reviewer approves or returns it with reason.
5. Approved draft is submitted to the finance approval workflow.
6. Payment remains a separate finance/provider operation; this service never transfers money.
7. Provider-confirmed evidence is reconciled into payment status; payslips are released only under separate authorization.

## Kenya statutory controls
Do not deploy a live statutory calculator based on this prototype. Configure and independently verify effective-dated rules for PAYE, NSSF, Social Health Insurance Fund (SHIF), Affordable Housing Levy and any applicable reliefs, exemptions, caps, thresholds and employer contributions against current Kenya Revenue Authority, NSSF, SHA and other official requirements. Rules require effective dates, source references, test vectors, versioning and professional review. Payroll calculations must distinguish employee deductions from employer costs. Confirm treatment for casual/contract/part-time staff, benefits in kind, taxable allowances and retroactive adjustments.

## Workforce cost reporting
Aggregate gross payroll, employer statutory costs, overtime, allowances and headcount by department and period. Apply finance/CEO/director authorization, suppress small groups where disclosure risk exists, and never expose individual amounts in employee/team views.

## Persistence and security requirements
- Compensation records are encrypted and access-audited; effective dates cannot overlap without explicit supersession.
- Attendance and leave inputs must be approved and immutable references retained in payroll.
- Payroll draft creation, review, submission and payment evidence use atomic expectedVersion checks and append-only audit.
- Separate preparer, reviewer and finance approver where company policy requires segregation of duties.
- No employee salary, bank details, tax identifiers or deduction lines are sent to Careers, collaboration or general employee directory consumers.
- All list queries enforce tenant and department scope in the database before pagination.

## Not yet production-connected
Database adapters, statutory calculator implementation and verification, UI wiring, route mounting, payslip generation, payment provider, finance reconciliation, statutory filing, notifications and payroll tests/build execution remain outstanding. The preview uses illustrative sample values only.


## Department-scope enforcement hardening

Payroll draft listing now passes the trusted department scope into the repository query before pagination, then applies a defensive response filter. Finance submission re-checks every draft entry against the submitter scope; an approved draft containing out-of-scope employees is rejected before handoff. Empty or malformed draft entry sets are not treated as in-scope for restricted users. These controls are covered by the payroll preparation tests and still require production database-adapter acceptance.
