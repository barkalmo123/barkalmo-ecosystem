# LMS School invoicing and tenant-owned payments

All school financial records belong to the school tenant in the central Barkalmo Supabase project, under the private `lms_school_private` schema. A school can manage only its own invoices, payment methods, payment records and receipts. Barkalmo subscription billing is separate.

## Central API

- `GET /api/lms/schools/{schoolId}/invoices` — list school invoices
- `POST /api/lms/schools/{schoolId}/invoices` — create an invoice for an active student
- `GET /api/lms/schools/{schoolId}/payments` — list school payment records
- `POST /api/lms/schools/{schoolId}/payments` — record a received manual payment
- `POST /api/lms/schools/{schoolId}/payments/initialize` — initialize Paystack checkout
- `POST /api/lms/schools/{schoolId}/payments/verify` — verify a Paystack payment server-side
- `GET /api/lms/schools/{schoolId}/payments/{paymentId}/receipt` — retrieve a receipt only after verified settlement

Invoice and payment operations require an active school and an active school membership. Invoice/payment writes are restricted to the owner, school administrator and bursar. Read access is restricted to school leadership, bursar and auditor roles.

## Configure a school's Paystack account

1. A Barkalmo administrator activates the school.
2. The school owner or school administrator adds an `online_provider` payment method in the school's own payment settings.
3. Store the school's Paystack secret in the encrypted credentials object:

```json
{
  "provider": "paystack",
  "secret_key": "sk_test_..."
}
```

4. Use the webhook URL returned when checkout is initialized:
   `https://{API-origin}/api/webhooks/lms-schools/paystack/{schoolId}/{paymentMethodId}`
5. Configure that exact URL in the school's Paystack dashboard for `charge.success`.
6. Complete a test-mode transaction and verify the invoice balance and receipt before replacing the test secret with the school's own live secret.

The server decrypts credentials using the existing Render secret `BARKALMO_LMS_SCHOOL_PAYMENT_VAULT_KEY`. Credentials are never returned to the browser. Each encryption envelope is bound to its school and payment-method IDs. The public app and API origins are read from `BARKALMO_PUBLIC_APP_URL` and `VITE_BARKALMO_API_URL`; both must use HTTPS.

## Settlement and duplicate protection

- Checkout initialization creates a pending record; it does not reduce the invoice balance.
- Both the signed Paystack webhook and the authenticated verification endpoint re-verify the transaction with Paystack before settlement.
- Settlement checks the exact school, payment, provider reference, amount and currency.
- The database settlement function locks the payment and invoice, prevents overpayment and is idempotent for repeated callbacks.
- Provider references and school references have unique indexes.
- A receipt is available only after the database confirms the payment.
- Manual M-Pesa Paybill/Till, bank, cash and cheque payments are recorded by an authorized bursar against an invoice and settled atomically with an audit event.

Direct Safaricom Daraja STK Push is not part of this implementation. M-Pesa Paybill/Till is supported as a manual collection and reconciliation method until a school-specific Daraja integration is added and tested.

## Existing school records and migration safety

The central LMS schema was checked before this change. At that check, the central tenant tables contained zero schools, students, staff, invoices and payment records. This does **not** prove that the older standalone LMS database is empty.

Do not delete, disable or overwrite the legacy LMS database or its school-payment service as part of this release. Before moving any existing schools, reconcile source and target school IDs, central account links, students, staff, fee structures, invoices, payment references, paid balances and receipt history. Import in an idempotent, auditable process, preserve source identifiers and take a backup first. Never recreate a paid invoice as unpaid or settle a legacy payment a second time.

## Production activation gates

Live collection is available only for an active school that has configured its own payment method and credentials. Each school must complete a successful test-mode payment and webhook/verification acceptance test before its live secret is enabled. No school's live credentials or transactions are configured by this code change itself.
