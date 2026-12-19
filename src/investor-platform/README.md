# Barkalmo Investor Platform

The Investor Platform is a first-party module in the Barkalmo ecosystem. It uses central Barkalmo identity, the shared notification outbox, the ecosystem PostgreSQL database and Super Admin authorization.

## Implemented workflows

- Investor profiles and Super Admin verification.
- Incremental contribution evidence submissions. Each additional contribution is a separate record; a contribution increases qualifying invested principal only after an administrator independently reconciles the exact transaction reference.
- Super Admin-configured loan eligibility, percentage formula, caps, minimum qualifying principal and investor tenure.
- Loan requests and review states. Acceptance for credit assessment is not a loan approval, contract or disbursement.
- Captured annual interest rate and 360/365 day-count terms, with simple daily interest and no compounding.
- Investor account progress showing verified principal, projected interest separately from realized allocations, principal holds, loan balances, repayments and due dates.
- Repayment evidence submissions, independent reconciliation, interest-first ledger posting, and consented overpayment credits to savings.
- Contractual due-date principal settlement with a separate requesting and approving Super Admin.
- In-app notifications and transactional email through the shared Barkalmo notification outbox, including upcoming and overdue repayment reminders.

## Contribution reconciliation

Investors can submit a reference and evidence pointer for a contribution already sent through a separately configured payment channel. This endpoint does not initiate a payment or collect funds. Super Admin must independently verify the exact transaction reference. Only then does the system create a new investor_investments record with verified status. Additional verified records accumulate; they are not treated as one-time locked deposits.

## Repayment accounting

Repayment evidence is not a ledger posting. Super Admin first reconciles the external reference, then separately posts verified evidence. Posting locks the evidence and loan, accrues simple interest through the posting date using the captured loan terms, allocates interest first and principal second, updates balances and audit records atomically, and credits excess to savings only with explicit investor consent.

## Due-date principal settlement

Reserved principal is not applied early. On or after the contractual due date, one Super Admin may request settlement and a different Super Admin must approve or reject. Approval accrues interest to the approval date, applies held principal only to principal, releases excess to savings, and preserves any outstanding interest. This is an internal ledger operation, not an external debit or transfer.

## Earnings and projections

Daily accrual estimates are projections, not cash or guaranteed returns. The principal-days allocation helper can apportion only already-realized net earnings. The live Investor Platform does not automatically distribute borrower interest to investors until a separately configured and approved earnings policy, realized-interest source reconciliation, and allocation ledger workflow are implemented. No return is promised by this module.

## Security and operational boundaries

- Investor records live in the investor_platform_private schema; notification records live in identity_private.
- Private tables use forced RLS and the barkalmo_backend role.
- Private API routes require central Barkalmo authentication; Super Admin workflows require both the central product-management capability and the super-admin role.
- No provider calls, deposits, withdrawals, loan disbursements, custody operations, or external money movements are initiated by the current workflows.
- Payment evidence must be independently reconciled against the actual payment/bank record before principal or repayment ledger entries are created.
- SMS, WhatsApp and push are not enabled for this Investor Platform path.
- Before live-money operation, confirm product-specific regulatory permissions, safeguarding, partner arrangements, customer disclosures, tax/accounting treatment and all required approvals for the actual operating model.

## Database migrations

The base Investor Platform, credit policy, loan repayment controls, shared notifications, repayment evidence, repayment ledger posting, due-date principal settlement, and incremental contribution evidence migrations must be applied in dependency order. The migration history in the Barkalmo ecosystem Supabase project is the authoritative deployment record.

## Realized-earnings allocation foundation

The earnings allocation foundation records a Super Admin policy that is inactive by default, a period-based earnings batch, unique verified repayment sources, and per-investor allocation records. Its pure allocation calculator uses only posted borrower repayments' applied-to-interest amounts and verified investor principal-days within the batch period. Distribution share is policy-capped in basis points and allocated with exact minor-unit conservation. Pending or rejected contributions are excluded. The current foundation is calculation/schema only: it does not yet expose the Super Admin policy/batch APIs, post allocation rows to the savings ledger, send investor earnings notifications, or initiate payouts. Those operational steps remain disabled until separately implemented, reviewed, and approved. No projected or merely accrued loan interest is eligible.

## Super Admin realized-earnings workflow

The `/api/admin/investor/earnings` endpoint is restricted to Super Admins with the investor administration capability. It supports reading the policy and batch queue, editing the currency/distribution share/minimum with optimistic version checks, creating draft batches from selected verified repayments that have already been posted to the repayment ledger, submitting drafts, independent approval/rejection, and posting approved allocations as internal `realized_interest` savings-ledger credits. Batch creation rejects repayment sources outside the period, mismatched currency, unverified/unposted evidence, duplicate sources, and missing verified principal-days. The creator cannot approve their own batch; the approver cannot post it. Investor notifications are emitted after a successful ledger commit. These entries are internal savings-ledger credits only; there is no bank, M-Pesa, Paystack, withdrawal or payout call.

\n## Formal loan offers\n\n- Super Admins can issue a versioned formal offer only after a loan application reaches `accepted_for_credit_review`. The amount cannot exceed either the requested amount or the recorded loan limit.\n- Each offer snapshots amount, currency, simple-interest rate, 360/365 day-count basis, term, fee, total interest, total repayable amount, expiry, contractual due date and a reconciled installment schedule.\n- Investors can view, accept or decline only their own pending, unexpired offer. Offer decisions and administrative withdrawals are append-only event records. Economic terms are immutable; a replacement offer requires a new version.\n- A different Super Admin must withdraw a pending offer than the Super Admin who created it.\n- Acceptance only marks the offer eligible for a separate agreement process. It does not create a loan, enable disbursement, move money, or authorize custody.\n- Notifications are sent through the shared Barkalmo notification outbox.\n

## Formal offer and agreement workspace UI

The first-party Investor Platform page at `/digital/investor-platform/` now exposes the complete user journey:
- Super Admin reviews an application and accepts it for credit review, then issues a versioned formal offer with amount, simple-interest rate, day-count basis, term, fee and response expiry.
- Investor reviews the offer terms and installment schedule, then accepts or declines the exact offer version.
- Super Admin prepares a versioned agreement only from an accepted offer. The page generates a terms snapshot draft, but blocks issue while legal-review placeholders remain. Admin must provide the complete reviewed agreement text and disclosure JSON and explicitly confirm review.
- Investor opens the full agreement and each disclosure, enters their full legal name, checks each required acknowledgement, and consents to sign the exact document hash.
- A different authorized Super Admin countersigns. Overdue agreements can be marked expired.
- Investor and admin workspaces show agreement status, offer version, expiry, and the document SHA-256. These actions do not create loans or disburse funds.
