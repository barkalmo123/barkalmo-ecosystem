# Phase 57 — Employee administration and reporting relationships

## Scope
Added a privacy-safe employee directory workspace and reporting-line model helpers. This phase connects the organization and workforce-planning concepts at the administration layer without creating a duplicate HR employee repository or bypassing the existing HR service.

## Reuse and ownership
- src/hr/employee-operations.js remains the HR service owner for employee creation, scoped directory reads, department transfer and employment-status lifecycle changes.
- Directory access must use its trusted directoryScopeResolver; browser role selectors are not authorization.
- Department transfer remains the existing HR operation with expected-version checks, active-department validation and audit.
- Workforce planning owns positions and staffing gaps; Careers owns requisitions and vacancy publication.
- Organization administration owns department hierarchy proposals. This phase does not add a second employee or department database.

## Added
- src/admin/employee-directory-model.js: private-field stripping, scoped directory filtering, reporting-line integrity checks, effective-dated manager-change validation and privacy-safe summary.
- admin-employees.html: responsive directory, filters, reporting relationship map and governance checks using anonymized illustrative records.
- previews/employee-administration-preview.html: standalone design preview.
- test/employee-directory-model.test.js: directory privacy, filtering, reporting cycles, manager eligibility, authorization and summary tests.
- Links from the central admin dashboard and organization administration page.

## Reporting and assignment rules
- A person cannot report to themselves.
- A manager must exist and be active; reporting cycles are rejected.
- Manager changes require trusted permission, a reason, valid effective date and expected employee version.
- Acting appointments and cross-department reporting require explicit scope/authority policy and an end date; they are not inferred from a title.
- Department transfers continue through the existing HR transfer operation, not this read-only admin page.
- Employee status changes continue through the existing HR lifecycle operation.
- Team members may see paid/not-paid status but never salary amounts. This directory contains no compensation or bank/tax/national-ID fields.

## Production gates
No persistent query, authenticated route, approval queue, reporting-line mutation endpoint, live identity provider or collaboration/organization event consumer was added. The HTML page is a sample-data preview only. Tests are authored but not executed. No build, migration, deployment, employee update, transfer, acting appointment or access change was performed.
