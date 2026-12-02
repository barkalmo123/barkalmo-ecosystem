# Company payout provider adapters

Barkalmo supports two distinct company payout rails:

- `mpesa` → `mpesa_b2c` (Safaricom Daraja B2C)
- `bank` → `bank_transfer` (the bank's approved corporate disbursement API)

The ecosystem does not treat merchant STK Push as a payroll payout adapter. It is a separate customer-collection flow.

## Server-only adapter contract

Each provider is supplied as an absolute-path server module configured in Render:

- `BARKALMO_COMPANY_MPESA_B2C_ADAPTER_MODULE`
- `BARKALMO_COMPANY_BANK_TRANSFER_ADAPTER_MODULE`

The module must export `createCompanyPayoutAdapter({env, fetchImpl})`. Its result must contain:

- `providerId`: exactly `mpesa_b2c` or `bank_transfer`
- `healthCheck()`: returns `{configured:true, transfersEnabled:true}` only after its credentials, account/shortcode, environment and callback/reconciliation settings are validated
- `initiate({idempotencyKey, beneficiaryToken, amountMinor, currency, metadata})`: sends an idempotent instruction using a trusted vaulted beneficiary reference and returns `{status, reference, message?}`
- `verifyCallback({rawBody, headers})`: authenticates the provider callback and independently queries provider transaction/settlement status before returning `{verified:true,status:"paid",eventId,reference,amountMinor,currency,paidAt,evidenceReference}`

The adapter registry rejects relative module paths, invalid provider IDs, incomplete contracts and unhealthy providers. It never returns credentials or beneficiary details. Provider callback processing remains available when new transfer initiation is paused, provided the verifier module and provider health check remain available.

## Global activation gate

`BARKALMO_COMPANY_PAYOUTS_LIVE_ENABLED` defaults to off. It must be explicitly set to `true` before the service will call either provider. The adapter's own health check must also return `transfersEnabled:true`. Turning the global flag off pauses new transfers but does not disable callback verification.

Do not set this flag until:
1. The provider account is a company-owned production account with the correct payout product enabled.
2. Provider credentials, signing material/certificates and callback allowlists are stored as protected Render secrets, never in source control or browser settings.
3. The provider module passes sandbox tests for success, rejection, timeout, duplicate idempotency key, callback replay, wrong amount/currency and wrong beneficiary.
4. A low-value controlled live test is reconciled against the provider's transaction-status/settlement API and bank/M-Pesa statement.
5. The company finance owner approves production activation.

## Settlement rule

A callback body alone cannot mark a payment paid. The provider module must authenticate the callback and independently verify the transaction against the provider's own status/settlement API, then return the normalized evidence fields above. The gateway persists the verified event through the existing atomic repository compare-and-set and append-only audit event. Amount and currency must exactly match the authorized instruction. Replays and event collisions are rejected/idempotent.

For Daraja B2C, do not reuse the consumer STK Push integration. The B2C adapter must use the corporate B2C product, the correct production/sandbox credentials, initiator/security credential, shortcode, command ID, result/timeout callbacks, and Daraja transaction-status verification. A B2C result callback without a successful independent status lookup is not settlement evidence.

For bank transfers, a provider-specific bank API is required. There is no safe universal bank-transfer endpoint. The adapter must implement the bank's corporate payment API, signing/authentication, idempotency, status inquiry and callback/statement evidence. Do not emulate a bank API or report a queued transfer as paid.

## Current deployment boundary

The adapter registry, rail-specific readiness cards, payroll rail selection and provider-verified callback gateway are implemented. No provider adapter module, bank API selection, credentials or live activation flag are supplied by this change. Consequently both rails remain unavailable for live initiation until the relevant modules and protected configuration are installed. No migration was applied and no payment was sent.
