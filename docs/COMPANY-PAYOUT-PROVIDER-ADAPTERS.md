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

## Equity Bank corporate bank-transfer rail

The selected bank is **Equity Bank Kenya**. The built-in server adapter is `src/finance/equity-jenga-payout-adapter.js`, which uses the Equity Group/Finserve Jenga Banking APIs. It supports three destination routes based on the verified beneficiary record returned by the server-side beneficiary resolver:

- `within_equity`: Equity-to-Equity EFT using `/v3-apis/transaction-api/v3.0/remittance/internalBankTransfer`
- `pesalink`: Kenyan participating-bank account using `/v3-apis/transaction-api/v3.0/remittance/pesalinkacc`
- `rtgs`: Kenyan interbank RTGS using `/v3-apis/transaction-api/v3.0/remittance/rtgs`

The adapter signs each transfer request with RSA-SHA256 using the exact field concatenation prescribed by Jenga. It obtains a short-lived Bearer token using the Jenga merchant authentication endpoint. For settlement, it queries Jenga's transaction-details endpoint by the unique transfer reference; a callback body or initial API acknowledgement is never treated as proof of payment.

### Required protected Render configuration

- `BARKALMO_COMPANY_BANK_TRANSFER_ADAPTER_MODULE`: absolute runtime path to the built-in Equity adapter module.
- `BARKALMO_COMPANY_BENEFICIARY_RESOLVER_MODULE`: absolute runtime path to a trusted resolver module exporting `createCompanyBeneficiaryResolver({env})`, returning `resolve({token})`. The existing HR vault adapter may provide this resolver by implementing `resolveBeneficiary({token})`; alternatively configure a separate server-side resolver module. The HR adapter passes the opaque token only to this trusted server-side resolver. The resolver must map the opaque, verified HR-vault token to a beneficiary record containing `accountNumber`, `accountName`, `countryCode:"KE"`, `currency:"KES"`, and `transferRail` (`within_equity`, `pesalink`, or `rtgs`). For PesaLink/RTGS it must also return `bankCode`. It must never accept browser-supplied bank details.
- `BARKALMO_EQUITY_JENGA_MODE`: `uat` until UAT is approved; `live` only after Equity/Finserve production enablement.
- `BARKALMO_EQUITY_JENGA_API_KEY`, `BARKALMO_EQUITY_JENGA_MERCHANT_CODE`, `BARKALMO_EQUITY_JENGA_CONSUMER_SECRET`.
- `BARKALMO_EQUITY_JENGA_PRIVATE_KEY`: RSA private key PEM; store as a protected secret, never in GitHub or browser settings.
- `BARKALMO_EQUITY_SOURCE_ACCOUNT` and `BARKALMO_EQUITY_SOURCE_ACCOUNT_NAME`.
- `BARKALMO_EQUITY_JENGA_LIVE_ACK=I_UNDERSTAND_REAL_MONEY` is an additional explicit live-mode acknowledgement.
- `BARKALMO_COMPANY_PAYOUTS_LIVE_ENABLED=true` is the separate global switch. Leave it off until UAT, reconciliation, signatory mandate and controlled live tests are approved.
- Optional `BARKALMO_EQUITY_RTGS_PURPOSE_CODE`; defaults to `OTHR` and must be confirmed with Equity for Barkalmo's use case.

Jenga's API keys and RSA public-key registration must be provisioned through the official Jenga/Equity onboarding process. Equity documents UAT and production base URLs, signed requests, and transaction detail lookups. Corporate customers must separately obtain the relevant product/API permissions and confirm transaction limits, charges, settlement windows, supported bank codes and reconciliation arrangements with Equity.

### Important deployment boundary

The adapter source is present and is loaded by default for the bank rail; it is not a live bank connection. The resolver, Jenga merchant credentials, registered public key, company source account, approved transfer products and production mandate have not been configured. The adapter deliberately reports itself not ready until those server-side dependencies exist. No credentials were requested in chat, no database migration was applied, and no money has been transferred.
