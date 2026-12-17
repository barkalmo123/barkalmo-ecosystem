# Investor savings and lending domain foundation

This module contains deterministic calculation primitives for a future Investor Platform workflow.

## Safety boundary
- Daily accrual is explicitly classified as a projection; it is not a credit to a customer balance.
- Loan repayment schedules are assessment-only; they do not approve, originate or disburse a loan.
- Earnings allocation accepts only an amount already identified as realized net earnings; it does not generate revenue.
- This module has no payment-provider, custody, withdrawal, deposit, or bank-transfer integration.
- No real funds or customer-facing return promises may be enabled from these calculation helpers.

Before any live-money workflow is considered, the operating entity, product structure, customer-funds safeguarding, lending permissions, disclosures, and any required CBK/CMA or partner approvals must be verified for the actual operating model.
