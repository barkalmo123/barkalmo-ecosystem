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
