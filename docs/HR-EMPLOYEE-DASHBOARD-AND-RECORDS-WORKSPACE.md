# Phase 41 — Employee dashboard and records workspace

## Purpose
Adds a role-aware read model for employee personal records, manager team records and HR employee detail. HR remains authoritative; this workspace composes data through read-only adapters.

## Views
- Employee: own safe employment profile, lifecycle history, assigned company assets and own payment status. Payment amounts are not returned.
- Department manager: employee records only within trusted assigned departments. Salary, bank, national ID and tax details are excluded.
- HR/authorized leadership: employee detail, lifecycle history and asset assignments, with access determined by trusted server permissions. Compensation remains a separate service and separate permission.

## Privacy and scope
The service selects explicit field allowlists. It does not accept employee IDs for the personal view. Department scope is resolved server-side and passed into the employee repository query before pagination. Lifecycle and asset adapters must return only records owned by the requested employee.

## Adapter contracts
Required adapters: employeeRepository.getByAccountId/get/list; lifecycleHistoryRepository.listForEmployee; assetAssignmentRepository.listForEmployee; paymentStatusRepository.listForEmployees; trusted departmentScopeResolver/accessResolver; authorization and audit. The payment adapter receives the employee's own ID for personal view and returns payment status only.

## Limitations
This phase adds service, schema, route declarations, tests and preview. It does not mount routes, connect persistent adapters or render live employee data in the production workspace. Tests are authored but not executed. Payroll amounts remain in the separately permissioned compensation service. Existing static HR workspace remains a sample-only preview until connected to authenticated APIs.
