# Phase 33 — Employee exit and access revocation

## Delivered foundation
- Exit cases support resignation, termination and retirement with reason, requested effective date, notice period, replacement flag, optimistic version and audit.
- HR approval is separate from request creation. An exit cannot be processed while planned, before its effective date, or while required handover/final-payroll/outstanding-leave reviews remain pending.
- Clearance items track responsible role, status, reason, evidence reference and update time. Items can be completed or waived with a recorded reason.
- Final-payroll review is distinct from payment execution. The workflow does not transfer money or withhold legally due wages pending nonessential equipment returns.
- At the effective date, employee lifecycle is updated with compare-and-swap; central session and product-membership revocation are delegated to independent adapters using a stable idempotency key.
- Revocation failure is recorded as retry-required, not success. A protected retry operation is included.
- If replacement is required, the exit case records approval-needed status. A separate HR-authorized action can ask Careers to create a draft requisition; it does not publish a vacancy automatically.

## API contracts
- POST /v1/hr/employee-exits
- POST /v1/hr/employee-exits/{exitCaseId}/decision
- PATCH /v1/hr/employee-exits/{exitCaseId}/clearance
- POST /v1/hr/employee-exits/{exitCaseId}/final-payroll-review
- POST /v1/hr/employee-exits/{exitCaseId}/process
- POST /v1/hr/employee-exits/{exitCaseId}/retry-revocation
- POST /v1/hr/employee-exits/{exitCaseId}/replacement-requisition

## Integration boundaries and production gates
The HR exit repository must implement durable atomic compare-and-swap updates and a due-case worker/list query. The employee repository must atomically update lifecycle by expectedVersion. The identity adapter must revoke every active central session for the employee's verified account binding; the product adapter must revoke employee memberships in each connected product. These integrations must use immutable employee/account bindings, never email-only matching.

No database adapter, worker, gateway mounting, central identity revocation, product revocation, Careers API, notification delivery or legal-policy engine is connected in this phase. Adapters are contracts only. Tests are authored but not executed. Termination and notice rules, final dues, leave encashment, statutory deductions and retention requirements require Kenya employment-law and company-policy review before production use.
