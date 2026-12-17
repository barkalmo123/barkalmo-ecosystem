# Barkalmo AI subscriptions and Paystack integration

The existing Barkalmo AI account subscription domain is now connected to authenticated gateway routes and a PostgreSQL persistence boundary. Paystack is used for subscription collection only; this does not alter merchant checkout or M-Pesa merchant flows.

## API

- `GET /api/ai/subscriptions` lists the authenticated account's subscriptions.
- `POST /api/ai/subscriptions` accepts `{ "action":"start", "planId":"...", "interval":"month|year", "idempotencyKey":"..." }` to create a pending subscription and Paystack checkout.
- The same endpoint accepts `{ "action":"verify", "subscriptionId":"...", "reference":"..." }` to verify the transaction server-to-server and activate only after exact reference, account metadata, plan, amount and currency checks.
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
