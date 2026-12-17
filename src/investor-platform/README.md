# Investor savings and lending domain foundation

This module contains deterministic calculation primitives for a future Investor Platform workflow.

## Safety boundary
- Daily accrual is explicitly classified as a projection; it is not a credit to a customer balance.
- Loan repayment schedules are assessment-only; they do not approve, originate or disburse a loan.
- Earnings allocation accepts only an amount already identified as realized net earnings; it does not generate revenue.
- This module has no payment-provider, custody, withdrawal, deposit, or bank-transfer integration.
- No real funds or customer-facing return promises may be enabled from these calculation helpers.

Before any live-money workflow is considered, the operating entity, product structure, customer-funds safeguarding, lending permissions, disclosures, and any required CBK/CMA or partner approvals must be verified for the actual operating model.

## Investor-only borrowing eligibility

Borrower eligibility is tied to investor participation:
- The applicant must have a verified Barkalmo investor profile.
- The qualifying investment must be active and independently verified.
- The borrowing ceiling is calculated from verified invested principal multiplied by the Super Admin-configured loan-to-investment percentage (basis points).
- Minimum investment and minimum investor-tenure criteria are configurable inputs to the assessment.
- Projected accruals and unrealized earnings are excluded from qualifying invested principal.
- The result is an eligibility assessment only; it does not approve, originate, or disburse a loan.

The verified principal supplied to this calculation must come from an authoritative, reconciled investment record. Do not accept a user-entered amount or a projected balance as evidence of investment.

## Investor account progress and notifications

The read-only account progress model separates:
- Invested principal.
- Projected accrual (illustrative only).
- Realized interest allocated to the investor.
- Outstanding loan principal and repaid principal.
- Interest actually paid through repayments.
- Upcoming and overdue repayment amounts and due dates.
- A chronological investment and repayment timeline.

Projected accrual is never added to realized interest or presented as available cash. Repayment schedules remain schedules until a verified repayment record is received.

Investor notification intents cover investment records, accrual updates, realized interest allocations, loan application decisions, disbursement status, upcoming/received/overdue repayments and withdrawal status. In-app and transactional email are the default channels; SMS and WhatsApp are added only when the user's channel preferences allow them. Every channel receives a deterministic idempotency key to prevent duplicate notices.

These functions create read-only account summaries and notification intents only. They do not create ledger entries, send messages, alter balances, confirm repayments or move funds. Production persistence and dispatch must use the existing shared Barkalmo notification service and an approved private-schema migration; no migration or delivery configuration is included here.

## Loan limits and loan requests

Super Admin plan configuration can publish a versioned `loanLimitFormula` with:
- `type: "investment_percentage"` — the supported, non-executable formula type.
- `percentageBps` — percentage of verified invested principal (10,000 basis points = 100%).
- `minimumLoanMinor` — minimum calculated limit; if the percentage result is below it, the effective limit is zero.
- `maximumLoanMinor` — absolute cap applied after the percentage calculation.

The loan limit is calculated with integer minor-unit arithmetic, then capped. The legacy `loanToInvestmentBps` setting remains supported as a compatibility fallback. Formula text is never evaluated as code.

The investor loan area can show the calculated limit and let an eligible investor prepare a loan request with amount, purpose and requested term. The server must derive the signed-in account, investor verification, active verified investment and qualifying principal from trusted records; it must never trust client-supplied investment totals. The request helper returns a pending-review application intent or explicit eligibility blockers. A submitted request is not an approval, offer, disbursement or promise of funds. Persistence, Super Admin review screens and notifications require the approved private-schema and shared-notification integrations.

## Operational loan limits and requests

The Investor Platform now exposes the next application layer:
- Super Admin can save a versioned loan policy through the central administrator API and page. The policy sets currency, percentage of verified principal, minimum/maximum loan cap, minimum qualifying investment, minimum investor tenure, and draft/active status.
- Investor accounts can view their verified invested principal and calculated borrowing limit. The server sums only verified investment records in the policy currency; client-supplied principal is ignored.
- Investors can submit a requested amount, purpose and term. The server recalculates eligibility at submission and persists a pending-review application.
- Super Admin can review applications and mark them in review, request information, accept for further credit assessment, or decline. "Accepted for credit assessment" is not an approval or disbursement.
- Investor profile verification and reconciled investment evidence appear in the administrator review queue. Verified investment rows must be created only by trusted reconciliation or an approved partner adapter; this feature does not accept customer-entered balances or initiate deposits.

The private schema migration `20261218110000_investor_credit_policy_and_loan_requests.sql` is required and is not applied by this code change. It depends on the previously prepared Investor Platform base migration. Do not enable the UI or endpoints against an unreviewed schema. No customer funds, loan approval, loan contract, disbursement, interest charge or repayment collection is enabled.

## Time-based loan interest and account progress

- Super Admin sets the annual loan interest rate in basis points and chooses an actual-days/365 or actual-days/360 convention. A positive rate is required before a borrowing policy can be activated.
- The calculation is simple daily interest on the outstanding principal: principal × annual rate × elapsed calendar days ÷ day-count basis. It is proportional to both the amount borrowed and the time outstanding.
- A repayment that changes principal starts a new accrual period on the reduced balance. Interest is not silently compounded.
- The borrower sees the annual rate captured with the loan request. Any final loan agreement must explicitly confirm the rate, day-count convention, due date and repayment schedule.
- The account-progress API reads verified contributions, active principal holds, loan balances, recorded interest, repayments and installment schedules. It estimates interest accrued since the last ledger accrual without posting it.
- Reserved savings principal remains encumbered until the agreement due date. At the due date it can be applied against the outstanding loan under the agreement; any excess is released to savings. This repository change supplies calculation and data foundations only, not a live automatic debit or settlement worker.

The credit-policy migration `20261218110000_investor_credit_policy_and_loan_requests.sql` and repayment-controls migration `20261218120000_investor_loan_repayment_controls.sql` remain unapplied until separately approved in dependency order. No live loan origination, payment collection, disbursement, repayment posting or scheduled notification delivery is enabled by these changes.

## Shared investor notifications

Investor verification, verified-investment status and loan-request status events
publish idempotent in-app and transactional-email notifications through the
central identity notification outbox. The Investor workspace includes an inbox
with read-state controls. A scheduled reminder pass queues upcoming and overdue
installment notices using the same shared service. Email delivery uses the
existing Resend sender configuration and bounded retries.

The notification migration `20261218130000_shared_notifications.sql` must be
approved and applied before the inbox or outbox is available. SMS, WhatsApp and
push delivery remain disabled for this Investor Platform path until their
consent/preferences and channel adapters are configured. No notification worker
is started until the outbox table exists.


## Repayment evidence and reconciliation

- Borrowers can submit a payment reference and traceable evidence pointer; submissions remain pending until a Super Admin independently reconciles the provider/bank transaction.
- References and idempotency keys are unique; a transaction reference cannot be claimed twice in the same currency.
- Reconciliation allocation pays accrued interest first, then principal. An amount above total debt is rejected unless the investor explicitly consented to crediting the excess to savings.
- A verified evidence decision makes a later, separately controlled ledger posting eligible. It does not itself post the repayment ledger, release principal holds, initiate a payment, or move funds.
- Evidence migration 20261218140000_investor_repayment_evidence.sql is unapplied and must be approved separately after the prior investor and notification migrations.


## Due-date principal settlement monitor

- Super Admin can inspect active/defaulted loans with agreement due dates that have arrived or are within the next 30 days.
- The read-only preview calculates the reserved principal that could be applied against outstanding principal at the agreement due date and any excess that would be released to savings.
- Outstanding interest is shown separately; a principal hold does not silently erase accrued interest or imply the loan is fully settled.
- Endpoint: \`GET /api/admin/investor/due-date-settlements\`.
- This is a preview only. It does not post repayment/savings ledger entries, release holds, change balances, notify investors, or move money. A separately authorized, audited settlement operation remains a later step.


## Verified repayment ledger posting

- Super Admin may submit \`{ action: "post_ledger", id }\` to the existing repayment-evidence review endpoint only after the evidence has been independently verified.
- Posting locks the evidence and loan rows in one database transaction, recalculates allocation from current outstanding interest/principal (not the stale submission preview), writes the repayment ledger, updates loan balances, and records any consented overpayment as a savings-ledger credit.
- Evidence-to-repayment linkage and row locks prevent double posting; duplicate requests are rejected by evidence state and a unique source-evidence constraint.
- Successful posting triggers the shared in-app/email notification publisher after commit.
- This is an internal accounting-ledger operation only. It does not collect, transfer, debit, or verify money with a payment provider. External receipt must already have been independently reconciled.
- Migration \`20261218150000_investor_repayment_ledger_posting.sql\` is unapplied and depends on migrations \`20261218120000\` and \`20261218140000\`.


## Contractual due-date principal settlement

- The Super Admin settlement monitor remains read-only until a separate request is created.
- A settlement request is prepared only on or after the agreement due date. A second, different Super Admin must approve or reject it; the requester cannot approve their own request.
- Approval locks the request, loan and active principal holds in one transaction, accrues simple interest through the approval date using the loan's captured rate/day-count terms, applies held principal only to outstanding principal, releases any excess into the savings ledger, and marks the holds released.
- The settlement request, loan balance change, hold release, savings credit and audit event commit atomically. Duplicate active/settled requests for a loan are blocked.
- Interest remains separately payable; applying principal does not silently clear outstanding interest. The loan is marked settled only when both principal and interest are zero.
- This is an internal ledger settlement only. No external debit, bank transfer, M-Pesa payment, custody action or payment-provider call occurs.
- Migration `20261218160000_investor_due_date_principal_settlement.sql` is unapplied and requires the loan/hold/savings schema from migration `20261218120000`. It must be approved separately before these actions are enabled.
