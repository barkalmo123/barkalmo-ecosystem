# Phase 56 — Workforce planning and Careers handoff workspace

## Reused existing service
The repository already contains `src/hr/workforce-planning.js` and `test/workforce-planning.test.js`. The service owns position establishment, reporting hierarchy, scoped headcount/compensation budgets, vacancy gap analysis and an injected Careers draft/approval adapter. This phase does not duplicate that domain service.

## Changes
- Added `src/admin/workforce-model.js` for privacy-safe summaries and department grouping of workforce analysis output. Compensation and salary fields are excluded.
- Added `admin-workforce.html` and `previews/workforce-planning-admin-preview.html`.
- Linked the workspace from the central administrator dashboard and organization workspace.
- Corrected the budget period validator to accept valid `YYYY-MM` values only (months 01–12).
- Added `test/workforce-model.test.js`.

## Existing vacancy lifecycle
1. Approved position is a seat, not a vacancy publication.
2. Analysis calculates occupied seats, vacancies, requisition coverage, uncovered gaps and over-capacity.
3. `suggestRequisition` creates a Careers draft only when an uncovered approved gap exists, with an idempotency key.
4. Separate `hr:workforce:requisition:approve` permission and reason are required for approval.
5. Careers retains final vacancy publication authority and lifecycle.
6. Employee transfer remains HR lifecycle-owned.

## Production gates
Repositories, department/employee adapters, trusted authorization/scope, audit and Careers adapter remain injected contracts. No authenticated route, persistent dashboard query, employee transfer or vacancy publication was added. Preview metrics are illustrative. Tests are authored but not executed; no build or deployment was run.
