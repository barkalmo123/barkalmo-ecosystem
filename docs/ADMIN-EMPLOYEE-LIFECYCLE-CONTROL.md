# Phase 58 — Employee lifecycle control workspace

## Existing service ownership reused
- `src/hr/employee-onboarding.js` owns Careers accepted-offer verification, HR approval, employee creation, onboarding tasks, private employment documents, equipment allocations and account activation invitation requests.
- `src/hr/employee-exit.js` owns resignation/termination/retirement requests, approvals, clearance, final payroll review, effective exit, identity revocation and optional Careers replacement requisition draft.
- `src/hr/employee-operations.js` owns employee directory, department transfer and employment-status transitions.
- `src/hr/employee-lifecycle-relay.js` owns privacy-minimised lifecycle event publication and delivery to employee dashboard, payroll, Careers, collaboration, equipment and identity consumers.
- Asset custody remains in the existing asset-management domain. Payroll remains a review/approval/evidence workflow; this page does not initiate transfers.

## Added in Phase 58
- `src/admin/employee-lifecycle-model.js`: privacy-safe read-model helpers for onboarding/exit summaries, actionable worklists and lifecycle readiness.
- `admin-employee-lifecycle.html`: responsive administrative lifecycle oversight page using synthetic examples only.
- `previews/employee-lifecycle-control-preview.html`: standalone design preview.
- `test/employee-lifecycle-model.test.js`: tests for private-field removal, task counts, exit clearance, final payroll review, revocation retry and combined readiness.
- Central administrator quick-access link and master scope register update.

## Governance
- Careers is the source of candidate and accepted-offer records; HR verifies the accepted offer before employee creation.
- Mandatory onboarding tasks must be completed or formally waived with reason before requesting an account activation invitation; identity verification is separately required.
- Exit clearance requires required handover, company asset/equipment and access card steps, final payroll review and outstanding leave review. Effective exit does not initiate a salary transfer.
- Access revocation failures remain retryable and must appear as high-priority reconciliation work.
- Replacement hiring is a separate Careers requisition draft and approval; an exit does not automatically publish a vacancy.
- Transfers, promotions and acting appointments use HR-owned services and effective-dated approvals. No duplicate movement service is added.
- Team members see paid/not-paid status only. Compensation amounts remain restricted.

## Production gates
The page uses synthetic examples and is not mounted to authenticated APIs or persistent repositories. No admin aggregate query, approval queue, event consumer, background reconciliation worker or live integration was added. Tests are authored but not executed. No employee onboarding, transfer, exit, payment, identity revocation, database migration or deployment was performed.
