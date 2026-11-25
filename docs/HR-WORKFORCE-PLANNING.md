# Phase 35 — Organization-wide workforce planning

This milestone adds a persistence-neutral HR service for approved position establishment, reporting hierarchy, department headcount/compensation budgets, staffing-gap analysis and an approval-gated Careers handoff.

## Boundaries
- A position is an approved seat; it is not an employee and is not itself a published vacancy.
- Department scope is resolved by a trusted server adapter. The service fails closed if scope cannot be established.
- Compensation envelopes are omitted unless the actor separately has `hr:workforce:budget:read`.
- Staffing analysis reports approved seats, occupied seats, open requisition coverage, uncovered gaps and over-capacity.
- A vacancy suggestion creates a Careers draft only. A separate capability and explicit approval are required before calling Careers' approval adapter. It never publishes automatically.
- Careers remains a separate product and database; integration is through an injected adapter and stable idempotency key.
- No payroll amount is changed, no employee is hired, and no database or production route is modified by this contract alone.

## Repository requirements
The workforce repository must implement the methods used by the service and enforce unique position codes, atomic expected-version updates, idempotent requisition links, scoped reads before pagination, and durable audit integration. Employee repository must expose `listActiveByDepartments({departmentIds})`. The Careers adapter must implement `createDraft` and `approveDraft` with idempotency and authorization on its own side.

## Production gates
Concrete repositories, department manager/reporting assignments, route mounting, trusted role/scope resolvers, Careers API credentials and contract tests remain outstanding. Validate currency and payroll-budget policies, headcount governance and Kenya employment policies before production. The authored tests have not been executed in this environment.
