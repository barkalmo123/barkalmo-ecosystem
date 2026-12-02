# Company disbursement control

## Purpose
This is the central payment authorization foundation for company money leaving Barkalmo. It is designed to cover employee payroll, reimbursements, allowances and expenses, department operational payments, and supplier payments. It is separate from merchant/customer money and merchant settlement flows.

## Required workflow
1. HR, a department manager, or Finance prepares a request from an already-approved source record. The browser supplies only the source type and source ID; a trusted server-side source resolver supplies the approved amount, currency, department, employee and vaulted beneficiary token.
2. The request enters `pending_superadmin`. A department/Finance approval is not the final payment authorization.
3. A different account with the dedicated `finance:disbursements:authorize` capability (reserved for Super Admin) must approve or reject with a reason and current version.
4. On approval, the server calls the configured company payout provider with an idempotency key. No staff member is asked to manually send funds or type a beneficiary/payment reference.
5. Provider acceptance becomes `provider_pending`, never `verified_paid`. Only a separately authenticated provider callback/reconciliation verifier may record verified payment.
6. If no provider is configured, the request stays `approved_waiting_provider`; it is not paid and no manual-send fallback is offered.

## Security boundaries
- No client-supplied amount, currency, bank account, phone number, or beneficiary token is accepted.
- Request and final authorization are separate capabilities and separate actors.
- Idempotency keys prevent duplicate source requests; provider initiation uses a stable disbursement idempotency key.
- Source and beneficiary details are immutable after request creation.
- Provider credentials and beneficiary data belong in protected server-side settings/vaults, not browser code or ordinary HR profile responses.
- A Super Admin approval authorizes a provider instruction; it does not prove money moved.
- Merchant/customer funds remain outside the company disbursement ledger.

## Activation blockers
The new schema is a proposal and has not been applied. The domain service, tests and capability catalog entries are committed, but the PostgreSQL repository, trusted HR/payroll source resolver, provider payout adapter, signed callback verifier, route wiring and dashboard panels still need integration and live acceptance. Do not assign the final authorization capability until those controls are reviewed. Do not report any employee as paid based on this foundation alone.

## Migration order
Review `database/migrations/032_company_disbursement_control.sql` and `supabase/migrations/20261202160000_company_disbursement_capabilities.sql` with the database/security owner before applying. No migration is applied by this change.

## Provider callback verification foundation
A provider-neutral HMAC-SHA256 callback verifier and PostgreSQL repository have been added. The verifier accepts raw request bytes, checks the configured provider signature using a server-held secret, validates normalized event ID/reference/amount/currency/status/time, and delegates the final compare-and-set to a database transaction. The repository matches the exact provider/reference, checks amount and currency, rejects cross-disbursement event-ID reuse, treats a replay of the same verified event as idempotent, and records an immutable evidence event before marking verified paid.

The callback verifier is not exposed as a browser route. It must be called only by a provider-specific webhook adapter that preserves raw request bytes and maps the provider's actual signature scheme into this interface. Provider credentials and secrets remain server-side. The verifier and schema extension are not yet connected to a live provider or enabled in production.

## Remaining activation work
- Wire the repository and service into the platform runtime after migrations 032 and 033 are reviewed and applied.
- Connect trusted HR payroll, allowance and approved expense source resolvers without copying beneficiary bank/mobile details into dashboards.
- Add the Super Admin queue and employee/HR request panels, all under the main Barkalmo digital directory.
- Configure provider payout adapters and signed callback ingress in Super Admin; perform a controlled test payment before enabling production.
- Build bank-statement reconciliation and exception queue. Imported statement rows remain evidence/candidates and must not independently mark a payment paid.

## Dashboard and gateway integration update
- Added authenticated gateway routes for the company disbursement register, request preparation, and Super Admin decision endpoint.
- Added the register and final-authorization panel to the Finance dashboard. The queue itself requires `finance:disbursements:read`; decisions require the separate `finance:disbursements:authorize` capability.
- Finance can route an already approved employee expense claim to the Super Admin queue. The source resolver reads the approved Finance approval record and derives amount, currency and department from it; browser-supplied amount or beneficiary details are rejected.
- Department filtering is enforced again by the disbursement service and repository.
- The final authorization capability can only be delegated by a root administrator to a global role.
- Runtime registration is independent of the earlier Finance API schema gate: the central Finance API remains available if the new disbursement migrations are not installed.

## Still not live / payment safeguards
- The HR payroll database is separate from the central Finance database. Payroll draft-to-disbursement source linking remains to be added; a payroll draft is not yet automatically payable through this route.
- The employee claim beneficiary reference is an opaque internal reference only. A protected HR beneficiary vault lookup and a real provider adapter are still required before money can be sent.
- The current runtime deliberately has no payout provider configured. Super Admin approval therefore queues the request; it does not manually ask a staff member to send money and does not mark an employee paid.
- Provider callback ingress and bank-statement reconciliation still need deployment configuration and end-to-end acceptance.


## HR payroll handoff
- HR can prepare and review a payroll draft, then submit the approved draft for finance processing. The new HR payroll workspace action sends a submitted `pending_approval` batch into the central Super Admin disbursement queue.
- The batch is split into one immutable company disbursement per employee. Each amount is taken from that employee's approved payroll `netMinor`, with department and employee identifiers from the HR payroll record.
- Before creating any requests, the bridge validates every payroll entry, current department scope and the presence of a verified protected destination for every employee. Missing destination or an out-of-scope entry prevents the batch from creating partial payment requests.
- Destination lookup is server-side only from the dedicated HR database's `hr_private.domain_records` record family `employee_payment_destination`, requiring `payload.status = verified` and an opaque `payload.beneficiaryToken`. No bank account or destination value is exposed in dashboard responses.
- HR can submit the batch but cannot authorize it. The central disbursement service still requires the separately delegated global Super Admin authorization capability. Provider configuration is deliberately absent, so authorization queues the transfer until a payout adapter is configured.
- The verified-destination enrollment and encryption/vault lifecycle is not yet exposed as a user workflow; until a protected destination record exists, the batch fails closed.

## Beneficiary token storage

Beneficiary vault references are encrypted with AES-256-GCM before they enter the central Finance disbursement register. The proposed migration stores only `beneficiary_token_ciphertext`; the service decrypts the value only in memory immediately before calling a configured payout provider. If `BARKALMO_HR_BENEFICIARY_TOKEN_KEY` is missing or invalid, request creation and provider execution fail closed. Do not apply an older schema proposal that contains a plaintext `beneficiary_token` column.
