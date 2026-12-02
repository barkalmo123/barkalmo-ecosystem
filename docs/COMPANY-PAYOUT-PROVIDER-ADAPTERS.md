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


## Separate initiation and callback-verification runtimes

Payroll instructions are initiated by the HR service, which has access to the verified HR beneficiary vault. Provider callbacks are received by the central platform service. These are separate processes and intentionally do not share beneficiary data.

Adapters may therefore expose two health methods:
- `healthCheck()`: full initiation readiness, including the HR beneficiary resolver, source account, credentials and live-mode gate.
- `verificationHealthCheck()`: callback/settlement-verification readiness only. It must require the provider's server-side authentication and independent transaction lookup credentials, but must not require a beneficiary resolver, employee account details, or permission to initiate a new payout.

The central platform registry uses `verificationHealthCheck()` for callback processing and continues to use `healthCheck()` for new transfers. This lets the callback service verify an already-issued transfer even when initiation is disabled or the HR vault is unavailable. It does not enable new payouts. Keep verification credentials in the central API service's protected Render environment as well as the HR API's environment where required; do not copy secrets into the browser or repository.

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

The adapter registry, built-in M-Pesa B2C and Equity Jenga adapters, rail-specific readiness cards, payroll rail selection and provider-verified callback gateway are implemented. Neither rail is ready for live initiation until its protected provider credentials, approved company source account and trusted beneficiary resolution are configured. M-Pesa additionally requires the independent settlement-verifier module described below. No migration was applied and no payment was sent.


## Safaricom Daraja M-Pesa B2C rail

The built-in adapter is `src/finance/mpesa-b2c-payout-adapter.js`. It submits the corporate B2C `/mpesa/b2c/v3/paymentrequest` request using the configured shortcode, initiator and encrypted security credential. It derives a stable under-20-character `OriginatorConversationID` from the disbursement idempotency key and returns `pending` after the immediate acknowledgement; acknowledgement is not settlement.

### Required protected Render configuration

- `BARKALMO_MPESA_MODE=sandbox` for UAT; set to `live` only after Safaricom production enablement.
- `BARKALMO_MPESA_CONSUMER_KEY` and `BARKALMO_MPESA_CONSUMER_SECRET`.
- `BARKALMO_MPESA_INITIATOR_NAME` and `BARKALMO_MPESA_SECURITY_CREDENTIAL` (the Safaricom-encrypted initiator password; never store the plaintext password).
- `BARKALMO_MPESA_B2C_SHORTCODE`: the approved corporate B2C/Bulk Disbursement shortcode.
- `BARKALMO_MPESA_B2C_RESULT_URL` and `BARKALMO_MPESA_B2C_TIMEOUT_URL`: public HTTPS callback URLs.
- `BARKALMO_MPESA_SETTLEMENT_VERIFIER_MODULE`: absolute server-side module path exporting `createMpesaSettlementVerifier({env,fetchImpl})`, returning `verifySettlement({originatorConversationId,conversationId,transactionId})`. It must independently reconcile the transaction using Safaricom's Transaction Status/approved reporting channel and return `{verified:true,status:"paid",reference,transactionId,amountMinor,currency:"KES",paidAt,evidenceReference}` only when the exact transaction is confirmed. A callback payload or callback ResultCode alone is never sufficient.
- The shared trusted HR beneficiary resolver must return `phoneNumber`, `countryCode:"KE"`, and `currency:"KES"` for the opaque verified employee token.
- `BARKALMO_MPESA_LIVE_ACK=I_UNDERSTAND_REAL_MONEY` plus the separate global `BARKALMO_COMPANY_PAYOUTS_LIVE_ENABLED=true` are required for production initiation.


### Built-in asynchronous Transaction Status query client

`src/finance/mpesa-transaction-status-client.js` now implements the Daraja `POST /mpesa/transactionstatus/v1/query` request. It authenticates with the configured Daraja consumer key/secret, sends the initiator and Safaricom-encrypted security credential, and requires the corporate shortcode plus HTTPS result and timeout callback URLs.

Additional protected Render settings:
- `BARKALMO_MPESA_STATUS_RESULT_URL`: dedicated HTTPS endpoint for TransactionStatusQuery results. It must be distinct from the B2C payment ResultURL.
- `BARKALMO_MPESA_STATUS_TIMEOUT_URL`: dedicated HTTPS timeout endpoint.

The client returns `pending` after Safaricom acknowledges the status query. It deliberately does not parse that acknowledgement as a payment result or mark a disbursement paid. Daraja's TransactionStatusQuery itself is asynchronous: the next integration step must durably correlate the query's OriginatorConversationID/ConversationID with the result callback, authenticate the callback through a one-time opaque callback path, validate the exact B2C receipt, amount, currency and success status against the approved disbursement, and only then invoke the provider-evidence repository. Do not point the result URL at the ordinary B2C ResultURL route or enable live payouts until that durable result callback path is installed and the required migration is approved and applied.

The adapter normalizes Kenyan mobile numbers and accepts whole-KES payments only, from KES 10 to KES 250,000 per request. It uses the corporate B2C product and `SalaryPayment` command; it does not use STK Push. The Daraja request is asynchronous: an immediate response only acknowledges receipt, while the final result arrives later. The callback's correlation identifiers are passed to the independent verifier; the callback itself is not treated as cryptographic proof. If the independent verifier is absent, mismatched or unable to confirm the transaction, the callback is rejected and the payout ledger is not marked paid.

Safaricom requires an approved Bulk Disbursement Account/B2C shortcode and the appropriate API initiator role for production. Obtain production credentials and confirm limits, settlement account configuration and transaction-status access directly with Safaricom before enabling live mode. The verifier module is deliberately a separate dependency because Daraja's result callback is asynchronous and does not itself provide a signed settlement attestation.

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


## Daraja status-query persistence proposal

The transaction-status client accepts a per-attempt HTTPS ResultURL and QueueTimeOutURL, so each query can use a unique one-time callback path. Migration proposal `034_mpesa_status_query_reconciliation.sql` stores only the SHA-256 hash of that callback token, the disbursement/receipt/amount/currency binding, Daraja query conversation IDs, and the asynchronous result state. The repository checks the locked disbursement is an active `provider_pending` M-Pesa payout with the same provider reference, amount and KES currency before creating an attempt. Query acknowledgements can move an attempt to pending; non-settlement timeout/rejection closures cannot mark a disbursement paid.

**Not yet complete:** the public ResultURL/QueueTimeOutURL HTTP handlers, one-time token generation and hashing at query dispatch, callback correlation parsing, and the callback HTTP handlers, one-time token generation and hashing at query dispatch, plus callback parsing and routing. The repository now provides an atomic transaction that locks the attempt and payout, checks the exact B2C receipt, transaction amount, KES currency, successful result and query conversation IDs, then updates the attempt, payout ledger and immutable event together. This method must only be called after the callback handler has authenticated the one-time URL token and extracted provider result fields. Until that handler and transaction are implemented and migration 034 is reviewed/applied, the M-Pesa payout path must remain disabled. No migration was applied and no funds were moved.
