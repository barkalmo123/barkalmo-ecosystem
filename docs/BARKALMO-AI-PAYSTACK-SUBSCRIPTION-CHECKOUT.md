# Barkalmo AI subscriptions and Paystack integration

The existing Barkalmo AI account subscription domain is now connected to authenticated gateway routes and a PostgreSQL persistence boundary. Paystack is used for subscription collection only; this does not alter merchant checkout or M-Pesa merchant flows.

## API

- `GET /api/ai/subscriptions` lists the authenticated account's subscriptions.
- `POST /api/ai/subscriptions` accepts `{ "action":"start", "planId":"...", "interval":"month|year", "idempotencyKey":"..." }` to create a pending subscription and Paystack checkout.
- The same endpoint accepts `{ "action":"verify", "subscriptionId":"...", "reference":"..." }` to verify the transaction server-to-server and activate only after exact reference, account metadata, plan, amount and currency checks.
- The same endpoint accepts `{ "action":"verify_reference", "reference":"..." }` for an authenticated Paystack return. The server resolves the subscription only from the account-owned checkout reservation, verifies the reference with Paystack, checks the reserved plan/interval/amount/currency, and activates only after successful server-side verification. A browser redirect or query parameter alone never activates a subscription.
- The same endpoint accepts `{ "action":"cancel", "subscriptionId":"...", "atPeriodEnd":true|false }` and `{ "action":"change_plan", ... }`.
- Paystack signed events are accepted at `POST /webhooks/paystack/barkalmo-ai-subscriptions`. The raw request bytes are verified with HMAC-SHA512 before the durable webhook inbox accepts an event. A webhook is not trusted as proof of payment by itself; the handler verifies the transaction against Paystack before activating the subscription.

## Trust and configuration

- The server-side `BARKALMO_PAYSTACK_SECRET_KEY` and public HTTPS `BARKALMO_AI_SUBSCRIPTION_CALLBACK_URL` are required. Never expose the secret key to the browser.
- The authenticated account's confirmed email is read from `auth.users`; browser-provided email is not accepted.
- The trusted quote is read from `BARKALMO_AI_PLAN_CATALOGUE_JSON`. Each paid plan must define a price at either `plan.prices.month/year` or `plan.products["barkalmo-ai"].prices.month/year`, each containing positive integer `amountMinor` and uppercase ISO `currency`. No plan prices are invented or defaulted.
- The `free` plan must exist in the catalogue. Paid plans must include a `barkalmo-ai` product and the features and quotas used by the entitlement resolver.
- Optional `BARKALMO_AI_SUBSCRIPTION_GRACE_DAYS` must be an integer from 1 to 30 before failed-charge webhooks can move an active subscription to past-due. Without it, the failure is retained for operator reconciliation and does not silently suspend or extend access.
- Browser idempotency keys identify the subscription-start request only; they are never used as Paystack transaction references. The server generates a fresh `bai-` reference for each provider attempt and atomically stores the current reference on the account subscription before contacting Paystack. A repeated start request reuses the existing active checkout rather than starting another transaction.\n- If initialization is interrupted, the reservation is retained. After five minutes, a retry verifies the original reference directly with Paystack. A confirmed success is surfaced for normal server-side verification/activation; an in-progress transaction is not duplicated; only a confirmed failed, abandoned, or not-found transaction is retired before a fresh server-generated reference is reserved. Paystack requires unique references and rejects duplicate transaction references.
- The database migration adds private subscription checkout and webhook inbox tables and is service-role only. Apply it only through the approved deployment/migration process after review.

## Implemented lifecycle

- Pending subscription creation with idempotency.
- Trusted quote and confirmed customer email resolution.
- Paystack checkout initialization and server-to-server verification.
- Subscription activation only after verified payment.
- Account-scoped listing, plan-change scheduling and immediate or period-end cancellation flags.
- Signed Paystack charge-success and charge-failure event handling with durable idempotent inbox records.
- Failed-charge transition to past-due only when an explicit grace-period configuration is present.

## Still required before production billing

- Configure real plan prices, feature entitlements and quotas in the operator-owned catalogue; no prices or limits are supplied by this code.
- Apply and verify the new migration in the approved environment.
- A standalone scheduled lifecycle worker is now implemented for period-end cancellation, active-period expiry, and grace-period suspension. It must still be explicitly configured as a background process. The current checkout creates a one-time transaction; automatic recurring collection/tokenization is not implemented.
- Add webhook retry/replay and reconciliation worker for inbox rows in failed/received states, plus operational alerting.\n- Add a periodic checkout reconciler for stale pending reservations and alert on provider states that remain ongoing/pending beyond the operator-defined timeout.
- Complete authenticated end-to-end tests using Paystack test mode and a non-production database, including duplicate webhook delivery, concurrent checkout attempts, failures and refunds.
- Configure the confirmed account email and HTTPS callback URL, then verify the deployed webhook URL in Paystack.
- Decide and configure the grace-period policy. The worker enforces the configured grace deadline and period-end cancellation once deployed; it does not choose the grace period or charge recurring renewals.
- No production secrets, live Paystack calls, database migrations, plan prices, deployments or paid media calls were changed by this implementation.


## Operational note

The webhook inbox is durable and duplicate-safe, but this branch does not yet include a background replay worker. Do not treat failed inbox rows as automatically retried; reconcile them through the approved operator process until that worker is deployed.


## Scheduled lifecycle enforcement worker

A separate, idempotent worker is now available at `src/workers/ai-subscription-lifecycle-worker.js`. Run it as a dedicated background worker process using the same private `BARKALMO_DATABASE_URL` and TLS CA configuration as the API. It polls every 60 seconds by default; `BARKALMO_AI_SUBSCRIPTION_LIFECYCLE_INTERVAL_MS` may be set from 10,000 to 3,600,000 ms. Each tick also retries eligible webhook inbox events and reconciles up to 25 stale subscription checkouts by verifying existing Paystack references only. The worker uses row-level `FOR UPDATE SKIP LOCKED` batching so multiple instances do not process the same subscription simultaneously. It cancels active subscriptions whose period ended with `cancel_at_period_end`, expires other active subscriptions at period end, and suspends past-due/grace subscriptions after `grace_ends_at`. It never charges a payment method, changes plan prices, or performs a refund. Pending plan changes and recurring charge collection remain unimplemented. The worker must be explicitly deployed/enabled as a background process; adding the code does not start it in production.


## Opt-in recurring card authorization

Barkalmo AI can capture a reusable Paystack card authorization only when the customer explicitly opts in on the initial subscription-start request:

- `autoRenewConsent: true`
- `renewalConsentVersion: "barkalmo-ai-recurring-v1"`

The consent applies only to a Paystack card authorization returned by a verified successful transaction with `authorization.reusable === true` and `authorization.channel === "card"`. Mobile money is not reusable and does not enable automatic renewal. The exact original Paystack transaction email is encrypted with the authorization code; both are stored in the dedicated card authorization vault using AES-256-GCM with account/card-bound additional authenticated data. Only a SHA-256 hash of Paystack's card signature is used for deduplication. The authorization code, original email and signature are never returned to the browser.

Configure `BARKALMO_AI_CARD_AUTHORIZATION_KEY` as a base64-encoded 32-byte key and optionally `BARKALMO_AI_CARD_AUTHORIZATION_KEY_VERSION` (default `1`). Without the key, checkout and one-time subscription activation remain available, but reusable card details are not retained and automatic renewal is not enabled.

The authenticated subscription route supports `action: "list_payment_methods"` to return masked saved-card metadata and consent status, and `action: "disable_auto_renew"` with a subscription ID to revoke consent. Cancellation and plan changes also revoke automatic-renewal consent. A new explicit opt-in is required afterward.

**Important:** This stage stores card authorizations and auditable consent only. It does not charge cards automatically. The recurring charge scheduler, idempotent charge ledger, Paystack 2FA challenge handling and verified renewal-period extension must be implemented and reviewed separately before automatic charges can be enabled. The migration is additive and has not been applied.


## Scheduled card renewals and recovery

The lifecycle worker can process opted-in reusable card renewals using a durable per-subscription/per-period attempt ledger. It reserves a unique server-generated reference before contacting Paystack, records that submission was initiated before the network call, and verifies the exact reference, amount, currency, account, subscription, attempt ID and period end with Paystack before extending the subscription period.

The worker:
- is disabled unless `BARKALMO_AI_RECURRING_CHARGES_ENABLED=true`;
- requires `BARKALMO_AI_CARD_AUTHORIZATION_KEY` and a configured 1–30 day `BARKALMO_AI_SUBSCRIPTION_GRACE_DAYS` before it can be enabled;
- uses the original encrypted customer email and reusable card authorization;
- uses the same durable reference when recovering an ambiguous submission, and creates a new attempt/reference only after a provider-verified failure and backoff;
- handles Paystack's paused/2FA response by retaining the hosted `authorization_url` for the customer and checking the same transaction until it is verified;
- starts the configured grace period while renewal is pending so lifecycle enforcement does not expire a subscription prematurely;
- stops after five attempts and never processes M-Pesa authorizations.

The authenticated `action: "list_renewal_attempts"` returns customer-safe attempt status and any hosted challenge URL. The recurring webhook path is signature-verified and then server-to-server verified against the renewal ledger before activation. All renewal attempts are retained for audit.

**Production remains off by default.** Setting the enable flag is an explicit operational decision and should happen only after the new migration has been applied, encryption key securely configured, customer-facing consent/challenge UI verified, plan catalogue prices checked, and test-mode end-to-end payments completed. This implementation does not alter production environment variables or apply migrations.
