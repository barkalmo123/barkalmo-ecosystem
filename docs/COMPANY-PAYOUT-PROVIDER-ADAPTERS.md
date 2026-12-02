# Barkalmo company disbursements — Paystack

Paystack is the sole provider for company payment inflows and outflows. Employee M-Pesa payouts and Kenyan bank-account payouts both use the Paystack Transfers API and draw from the Barkalmo Paystack balance. There is no direct Safaricom Daraja B2C integration and no direct Equity Jenga transfer adapter in this payout flow.

## Kenyan payout rails

- **M-Pesa:** Paystack transfer recipient type `mobile_money`, currency `KES`, bank code `MPESA`, employee's verified Kenyan mobile number.
- **Bank:** Paystack transfer recipient type `kepss`, currency `KES`, employee's verified Kenyan bank account and Paystack bank code.
- Both initiate `POST /transfer` with `source: "balance"`, integer KES minor-unit amount, stable idempotent reference and a trusted recipient code.
- HR vault resolution supplies only verified beneficiary details. It must securely persist the Paystack `recipient_code` using `storeProviderRecipient({token,provider:"paystack",rail,recipientCode,recipientType,bankCode})`; no recipient details or API keys are accepted from dashboards.
- Paystack's `transfer.success` webhook must pass HMAC-SHA512 verification using `x-paystack-signature`. The adapter then independently calls `GET /transfer/verify/{reference}` and requires exact reference, `success` status, positive amount and KES currency before the finance ledger can mark a payout paid.
- Pending, OTP, failed, reversed, invalid-signature, and mismatched transfers never become paid.

## Server configuration

Required secrets and controls:

- `BARKALMO_PAYSTACK_SECRET_KEY` — Paystack secret key; keep server-side only.
- `BARKALMO_PAYSTACK_TRANSFERS_LIVE_ACK=I_UNDERSTAND_REAL_MONEY` — explicit acknowledgement before live transfer readiness.
- `BARKALMO_COMPANY_PAYOUTS_LIVE_ENABLED=true` — separate global company disbursement gate.
- `BARKALMO_COMPANY_BENEFICIARY_RESOLVER_MODULE` — trusted absolute-path HR vault adapter implementing `resolve({token})` and secure recipient-code persistence.
- Optional `BARKALMO_COMPANY_PAYSTACK_ADAPTER_MODULE` — absolute-path replacement adapter implementing the same contract.

A test secret key does not enable live transfers. Paystack must enable transfers for Barkalmo's registered business and the Paystack balance must cover the amount plus fees. If Paystack requires an OTP or transfer approval step, the payout remains pending until the provider reports final success.

## Webhook routing and ledger

Configure Paystack's transfer webhook to the Barkalmo public endpoint:

- `POST /v1/finance/payout-provider-callback/mpesa`
- `POST /v1/finance/payout-provider-callback/bank`

Both paths use the same Paystack provider credentials and verifier. They remain separate only to retain the selected destination rail. The handler verifies the signed webhook and then performs Paystack's transfer verification lookup. Only independently verified successful transfers are passed to the immutable company disbursement ledger. Replays are handled idempotently by the existing provider event/reference constraints.

## Inflows

Existing Paystack checkout and payment verification integrations remain the payment collection path. Any remaining direct Daraja STK Push merchant checkout path is legacy and must be migrated to Paystack before it is used; do not configure or enable Daraja credentials. M-Pesa remains a payment method/channel delivered through Paystack, not a separate processor.

## Safety status

This change replaces the former Daraja B2C and direct Equity Jenga payout adapters. Live transfers remain disabled until the Paystack secret key, approved Paystack transfer capability, trusted HR recipient vault persistence, database migrations, callback URL and superadmin approval flow are configured and tested. No migration was applied and no money was moved by this code change.

Official Paystack references:
- Kenya recipient types: https://paystack.com/docs/v2/ke/disbursements/transfers/recipients
- Kenya transfers: https://paystack.com/docs/v2/ke/disbursements/get-started
- Transfer API: https://paystack.com/docs/api/transfer/
- Transfer lifecycle: https://paystack.com/docs/v2/ke/disbursements/transfers/how-transfers-work
