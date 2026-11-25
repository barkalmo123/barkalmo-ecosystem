# HR Repository Integration Contracts — Phase 28

## Delivered
- Added `src/hr/repository-contracts.js` to validate required adapter methods at application composition time.
- Added `test/hr-repository-contracts.test.js` covering core adapters, missing methods, self-service adapters and invalid bundles.
- Hardened `approvePayrollPayment` to require a provider reference and valid payment timestamp, and to pass both values to the payroll repository.
- Extended employee-operations tests to check the persisted payment evidence arguments and invalid timestamps.
- Added `previews/hr-data-integration-preview.html`.

## Adapter contract
Core repositories:
- Employee: `create`, `get`, `list`, `updateLifecycle`, `getByAccountId`.
- Payroll: `createDraft`, `get`, `submitForApproval`, `recordApprovedPayment`.
- Payment status: `listForEmployees`.
- Compensation: `listForPeriod`.
- Audit: `append`.

Optional self-service bundle:
- Leave: `create`, `get`, `listForEmployee`, `review`.
- Attendance: `listForEmployee`, `report`.
- Payslips: `listForEmployee`.
- Onboarding: `getChecklist`, `updateChecklist`.

## Mandatory production guarantees
- Department IDs must be included in database query predicates before pagination for both employee and compensation reads.
- Payment-status queries must be constrained to requested employee IDs and pay period.
- Lifecycle changes, leave reviews and payment recording must use atomic expected-version compare-and-swap.
- Audit append must be durable and append-only. Compensation data must not be returned if audit persistence fails.
- Provider reference and provider timestamp must be stored with the payment record. No payment transfer is initiated by this service.
- The runtime validator verifies adapter shape only; it cannot prove query isolation, transactionality, durability or correct provider verification.

## Not delivered
No concrete database adapter, schema migration application, API route mounting, identity resolver, production employee records, payroll execution, provider verification, statutory payroll calculation, deployment or data migration is included. The separate database project remains a distinct project and has not been assumed to be PostgreSQL or any other engine.

## Verification status
Tests have been authored. They have not been executed in this environment; do not treat this milestone as production-ready.
