# Phase 25 — Payroll payment visibility and role-scoped compensation

## Agreed visibility policy
- All authorized employees/team members can view a status-only payment register: employee name, department, position, pay period, payment status and paid date. No gross, deductions, net, bank or tax fields are returned.
- Department managers may view compensation amounts only for departments assigned to them by trusted server-side access resolution.
- Finance manager, CEO, directors and authorized administrators may view organization-wide compensation amounts.
- Payroll preparation, approval, payment execution and compensation visibility are separate permissions. Read access never authorizes payment or payroll changes.

## Implementation
- `src/hr/payroll-visibility.js` adds two separate methods: `teamPaymentStatus` and `compensationAmounts`.
- The access resolver must derive roles, department IDs and permissions from trusted server-side identity/role records. Never accept these from request body, query parameters or browser storage.
- The status response uses an explicit allowlist projection and never returns amount fields.
- The amount endpoint requires `hr:payroll:amounts:read` plus an eligible role. Department managers are restricted to their assigned departments.
- `test/payroll-visibility.test.js` contains role and field-exposure tests.
- `previews/payroll-visibility-preview.html` demonstrates both views using sample data.

## Integration contract
The service expects employeeRepository.list, paymentStatusRepository.listForEmployees, payrollAmountRepository.listForPeriod and accessResolver. The repositories must enforce company/tenant scope and return only records the trusted actor is allowed to query. For department managers, department IDs must be resolved from authoritative organization membership, not caller input.

## Not connected / not verified
No repository adapters, HR routes, database changes, frontend account session, payroll provider or live employee records were changed. Tests are authored but not run. The preview is illustrative only.

## Security acceptance
1. Status-only endpoint never serializes grossMinor, deductionsMinor, netMinor, salary, bank or tax details.
2. A normal employee cannot call the amount endpoint even by changing request parameters.
3. A department manager cannot query another department, including via export or pagination.
4. Finance manager, CEO, director and authorized administrator amount access is audited and revocable.
5. Status-only list must not disclose a failed payment reason if it contains sensitive provider/bank details.
6. Payroll payment approval and transfer execution remain separately authorized.