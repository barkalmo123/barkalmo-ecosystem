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
