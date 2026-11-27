# Barkalmo Academy consolidated billing

## Learner experience

- Each catalogue card opens its own course learning portal at `/academy-learning.html?course=<course-key>`. Access is controlled by the learner's enrolment and activation state.
- A learner has one consolidated KES billing account across all Academy course enrolments.
- The account includes one learner activation fee and one fee line per course enrolment.
- Learners can pay the full balance or any instalment of at least KSh 1.00, up to the available balance.
- Instalments are allocated first to the learner activation fee, then to course fees in enrolment order.
- A course becomes active after the learner activation fee is paid and the first instalment for that course is allocated. The remaining course balance can continue to be paid in instalments.
- The learner portal displays total fees, paid amount, arrears, each fee item, payment history and the exact allocation split. It provides CSV download and a print/save-as-PDF statement.

## Administrator

Open `/academy-enrolments.html` with an account that has `admin:academy:courses:manage`.

The Consolidated billing settings section controls the one-time activation fee in KES. The fee is snapshotted into a learner billing item and is not multiplied by the number of courses. Changing the fee preserves amounts already paid against existing activation-fee items.

## Paystack configuration

On the Render **Barkalmo Ecosystem API** service, set this server-only environment variable:

- `PAYSTACK_SECRET_KEY` — the Paystack secret key for the correct test or live environment.

Do not put the secret key in frontend code or expose it as a `VITE_*` variable. The server uses it to initialize and verify transactions and validate webhook signatures.

Configure the Paystack webhook URL as:

`https://barkalmo-ecosystem-api.onrender.com/api/webhooks/paystack/academy`

Set `BARKALMO_ACADEMY_PUBLIC_URL` on the API service to the actual public Academy/Ecosystem frontend origin. The callback returns learners to `/academy.html?payment=<reference>`; the callback is followed by server-side verification and is not itself treated as proof of payment.

## Payment integrity

- Transaction amounts are calculated server-side from the current outstanding ledger balance.
- The server initializes Paystack transactions in the currency's smallest unit (KES cents).
- A signed `charge.success` webhook is checked with HMAC SHA-512.
- The server checks successful status, exact reference, amount and currency before allocating funds.
- Payment references are unique; payment settlement is locked and idempotent.
- Pending checkout amounts are reserved against a second concurrent checkout.
- Learner access is never activated by a browser redirect alone.

## Database

The billing ledger is isolated in `academy_private`:
- `billing_settings`
- `learner_billing_accounts`
- `billing_items`
- `billing_payments`
- `billing_allocations`
- `billing_events`

RLS is enabled and forced on all six tables. They have no direct anon/authenticated policies or grants; the API accesses them through the trusted server-side database connection.
