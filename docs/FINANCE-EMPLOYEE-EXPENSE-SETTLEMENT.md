# Finance employee expense-claim settlement controls

## Purpose
A Finance-approved HR expense claim is an authorization to reimburse, not evidence that money moved. The existing generic company settlement-evidence register is not linked to a specific expense-claim approval, so it must not be used to mark an employee claim paid.

## Proposed persistence
`database/migrations/031_company_expense_claim_settlement.sql` adds a claim-specific settlement register linked to `finance.approval_requests`. It snapshots the approved claim reference, department, amount and currency. Those identity and amount fields are immutable. Duplicate provider references, provider event IDs and idempotency keys are rejected by unique constraints.

Statuses:
- `awaiting_payment`: Finance approval exists, but no payment evidence has been submitted.
- `awaiting_verification`: Finance has submitted a provider reference; it is not proof of payment.
- `verified_settled`: reserved for an authenticated provider callback or equivalent trusted verification path.
- `rejected`: provider verification rejected the submitted evidence.

Every transition is intended to have an append-only event. Verified settlement rows cannot be edited or deleted; corrections require a separate reversal process.

## Important activation boundary
This is a migration proposal only. Do not apply it until the finance owner and database owner review it. Provider settings remain unconfigured until the Super Admin configures them. No browser form may set `verified_settled`; the callback verifier must authenticate the provider message and compare approval ID, claim reference, amount and currency before changing the state. A manually typed reference must remain pending.

## Still required before live use
1. Apply the reviewed migration and grant least-privilege access to the dedicated finance runtime role.
2. Add the claim settlement repository to the Finance PostgreSQL facade and wire it into the Finance dispatch.
3. Add finance settlement capability assignment and the Super Admin provider callback settings.
4. Implement authenticated callback verification, duplicate callback handling and bank statement reconciliation.
5. Test the complete end-to-end path against the configured provider and bank statement feed.

No transfer is initiated by this design. Finance approval, provider payment, verification and bank reconciliation remain separate controls.

## Runtime integration added
The Finance adapter now checks for the required Finance schema before registering the dispatcher. When the required tables exist, it composes the company-finance PostgreSQL facade, the reimbursement repository and the reimbursement service into the authenticated central API. If the tables are absent, the Finance dispatcher is not registered; the platform logs that Finance migrations are still required rather than accepting unpersisted reimbursement requests.

Authenticated endpoints:
- `GET /v1/finance/reimbursements?status=awaiting_payment&limit=100` — requires `finance:reimbursements:read`.
- `POST /v1/finance/reimbursements` with `approvalId`, `idempotencyKey` and `reason` — requires `finance:reimbursements:manage`; only an approved Finance expense claim can be prepared.
- `POST /v1/finance/reimbursements/payment-reference` with `settlementId`, provider, provider reference, payment date, expected version and reason — requires `finance:reimbursements:manage`; result remains `awaiting_verification`.

The Finance dashboard now shows the reimbursement register, offers preparation from approved expense claims, and lets Finance submit payment references. It explicitly reports that references are not verified payments.

Apply the reviewed company finance schema migration 007 and claim settlement migration 031 only after database-owner review, then apply `supabase/migrations/20261202150000_finance_reimbursement_capabilities.sql` to register the two role capabilities. Assign both read and manage capabilities to the authorized Finance role through Super Admin. The runtime automatically enables the Finance dispatcher once the required tables exist.

No payment provider callback verifier is implemented in this step. A payment reference cannot set `verified_settled`, and the UI has no paid/settled action. A trusted callback verifier and bank reconciliation are still required before real settlement status can be asserted.
