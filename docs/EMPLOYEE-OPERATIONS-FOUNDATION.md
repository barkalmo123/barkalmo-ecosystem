# Phase 23 — Employee Operations Foundation

## Product boundary
Employee Operations is a dedicated internal Barkalmo workspace. Shared identity provides authentication only; HR employment records, compensation, payroll and collaboration data live in their own approved bounded repositories. They are not merchant-commerce records and must not be placed in the merchant ledger.

## Roles and permissions
The service uses trusted server-side authorization for directory access, employee management, compensation visibility, payroll approval, vacancy management and collaboration. UI hiding is not authorization. Salary and personal identifiers are excluded from the default employee projection. National IDs, tax identifiers, bank details and personal contact data require separately authorized field-level access and encryption at rest.

## Employee lifecycle
Supported states: onboarding, active, on_leave, resigned and terminated. Transitions are constrained and require an effective date, reason, optimistic version and append-only audit event. Termination/resignation must trigger a separate access-revocation checklist across connected products; this phase does not automatically revoke external sessions or delete records.

## Payroll controls
Payroll entries use integer minor currency units, explicit currency and non-negative deductions no greater than gross pay. Payroll creation and submission are separated from approval. The approval adapter records a provider-confirmed payment result; it does not initiate a bank or mobile-money transfer. Production needs maker-checker separation, statutory Kenyan PAYE/NSSF/SHIF rules reviewed for the applicable period, payroll lock, payslip generation, provider integration, reconciliation and privacy controls. No salary rates or payment credentials are preconfigured.

## Careers connection
Approved internal requisitions can be synchronized to Careers through an injected adapter. Manual vacancy updates require an authorized hiring permission and a reason. The adapter must be idempotent by requisition ID and preserve Careers' public application workflow. Application-to-employee conversion requires an accepted offer and explicit authorized action; it must not silently promote an applicant.

## Team collaboration
Projects, teams, assignments, files, discussions and meetings remain behind a separate collaboration adapter. Membership and project permissions must be checked for every operation; HR visibility does not imply access to private team spaces and vice versa.

## Outstanding
No database, API routes, UI integration, payroll calculation policy, Kenyan statutory deduction engine, payment execution provider, payslip, leave workflow, vacancy synchronization worker, collaboration backend or cross-product access-revocation automation is connected. Preview is illustrative. Tests are authored but not run.
