# School-owned payment collection

School fee collection is configured by each institution in its own LMS workspace. It is separate from Barkalmo subscription billing, which remains attached to the central Barkalmo ecosystem account.

## Configure an online Paystack method

1. Sign in as the school's owner or school administrator.
2. Open **Institution setup** and add a payment method.
3. Select `online_provider`, give it a clear name such as `School Paystack`, and set the account reference.
4. Enter the school's own Paystack secret key in the encrypted credentials JSON:

```json
{
  "provider": "paystack",
  "secret_key": "sk_test_..."
}
```

5. Save and enable the method. The portal displays the school-specific webhook URL. Add that URL in the school's Paystack dashboard and subscribe to `charge.success`.
6. Use the school's own Paystack test credentials for acceptance testing before switching to live credentials.

Provider credentials are encrypted by the LMS server with AES-256-GCM. They are never returned to the browser. A school cannot read or use another school's credentials.

## Configure manual collection methods

Schools can add their own:
- M-Pesa Paybill or Till
- Bank transfer
- Cash
- Cheque
- Other locally accepted methods

For these methods, store the account name, Paybill/Till/bank reference and payment instructions. The school's bursar or authorized administrator records the receipt against the correct invoice, including the M-Pesa/bank/receipt reference. The invoice balance is then updated by the same atomic settlement routine.

M-Pesa Paybill/Till is currently supported as a manual reconciliation method. Direct Safaricom Daraja STK Push is not included in this release.

## Payment controls and safety

- Payment methods, invoices and payment records are always filtered by the authenticated school ID.
- Paystack initialization requires the payer email to match the guardian email on the school's student record.
- Verification checks the provider response, amount, currency, school ID and payment ID before settlement.
- The webhook signature is checked against the secret key configured for that specific school.
- Invoice settlement locks the invoice and payment rows, prevents duplicate settlement and rejects overpayments.
- The legacy global `/api/pay/init`, `/api/pay/verify` and `/api/paystack/webhook` endpoints return HTTP 410. They must not be re-enabled.

## Deployment prerequisites

Before deploying this branch, set `SCHOOL_PAYMENT_ENCRYPTION_KEY` directly in the LMS Render service environment to a cryptographically random 32-byte key (64 hexadecimal characters). Do not paste this key into chat or commit it to GitHub. Keep the key stable and backed up securely; changing it without re-encrypting stored credentials will make existing provider credentials unreadable.

Also confirm `APP_URL` points to the deployed LMS origin so Paystack can return to the correct school payment verification page.

This branch is not production-ready until CI, tenant-isolation tests, and an end-to-end Paystack test using a school's own test account have passed.
