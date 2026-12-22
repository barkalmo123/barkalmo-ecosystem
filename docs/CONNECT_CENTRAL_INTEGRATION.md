# Barkalmo Connect central service integration

Connect uses Central Ecosystem APIs for verified identity email resolution and creator payments. These are service-to-service routes; browser clients must never receive the service tokens.

## Required Central API environment
- `BARKALMO_CONNECT_ACCOUNT_SERVICE_TOKEN`: high-entropy bearer token shared with Connect's `BARKALMO_ACCOUNT_SERVICE_TOKEN`.
- `BARKALMO_CONNECT_PAYMENT_SERVICE_TOKEN`: high-entropy bearer token shared with Connect's `BARKALMO_PAYMENT_SERVICE_TOKEN`.
- `BARKALMO_PAYMENT_CREDENTIALS_ENCRYPTION_KEY`: existing 32-byte hexadecimal key used by the central Paystack account vault.
- `BARKALMO_CONNECT_PUBLIC_URL`: exact public Connect HTTPS origin, normally `https://barkalmo-connect.onrender.com`.
- `BARKALMO_CONNECT_WORKSPACE_URL`: Connect HTTPS base URL used for payment reconciliation.
- `BARKALMO_CONNECT_CREATOR_WEBHOOK_SECRET`: high-entropy secret shared with Connect's `CONNECT_CREATOR_PAYMENT_WEBHOOK_SECRET`.

## Connect payment behavior
- Subscription checkout creates or reuses a central Paystack plan for the creator, amount, currency and billing interval (yearly is mapped to Paystack's annual interval), then initializes checkout with that plan and the verified Central Account email.
- Paystack `subscription.create` events store the cancellation token encrypted with the central payment-credentials key; Connect cancellation calls Paystack's subscription-disable endpoint through this central service.
- Recurring `charge.success` events are verified against the original central payment account and reconciled idempotently into the Connect creator ledger.
- Paystack success webhooks are signature-checked and independently verified before a signed event is sent to Connect.
- Creator payout requests enter a central review queue. No money is transferred until a verified payout beneficiary and a finance approval/settlement adapter are available. This is an intentional safety gate.
- The Connect creator ledger remains the accounting source for creator-facing balances; the central ledger stores payment-provider references and reconciliation state.

## Other provider gates
Live media requires production TURN credentials and a configured transcoding/SFU provider. Email requires Resend credentials and the account email resolver token. Push requires VAPID keys and an authenticated push gateway. OAuth providers require separately registered client IDs/secrets and reviewed redirect URIs. Native-device acceptance requires the signed-off Android, iOS/iPadOS and desktop test matrix in Connect's `docs/CONNECT_NATIVE_DEVICE_ACCEPTANCE.md`.

Never place service tokens, Paystack secret keys, private federation keys, or device encryption keys in source control or client-side environment variables.
