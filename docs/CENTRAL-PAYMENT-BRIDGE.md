# Central Barkalmo payment bridge

## Purpose

The Superadministrator's **Shared payment provider settings** workspace is the control point for Barkalmo-owned collection accounts and service deduction rules. Products should not embed a global Paystack secret or assume a merchant's own payment account is a Barkalmo collection account.

Money flows must remain distinguishable:

1. **Customer collection:** the customer pays a published order, service invoice or subscription through the configured central provider account.
2. **Barkalmo commission/platform fee:** a configured percentage of the eligible gross amount is recorded separately.
3. **Merchant/tenant net payable:** the remaining amount is recorded as a liability for the correct merchant or tenant.
4. **Provider fees:** Paystack/Safaricom transaction fees are separate costs and must not be silently included in Barkalmo's commission.
5. **Settlement:** merchant/tenant payout is a separate verified operation, with provider reference and reconciliation. A successful collection is not proof that a payout happened.

## Superadministrator setup

Open **Control Centre → Finance & payments → Shared payment provider settings** at /admin-payment-settings.html.

### Paystack
- Add a unique account ID and display name.
- Choose sandbox or production.
- Enter the account's secret key in the password field.
- Save; the API encrypts it with AES-256-GCM.
- Verify the credentials against Paystack's authenticated balance endpoint.
- Only then enable and make the account the default.

### M-Pesa Till / Paybill
- Add a unique account ID, shortcode and Buy Goods Till or Paybill method.
- Enter Daraja consumer key, consumer secret and Lipa Na M-Pesa passkey.
- Choose sandbox or production.
- Save and verify Daraja OAuth credentials.
- Only then enable and make the account the default.

The customer prompt setting is retained with each collection account. An STK prompt requires a phone number supplied by the payer and a valid Daraja configuration.

## Encryption key

Before saving credentials, configure BARKALMO_PAYMENT_CREDENTIALS_ENCRYPTION_KEY directly in the central ecosystem API Render service. It must be 64 hexadecimal characters (32 random bytes). Never put it in GitHub, browser code, a public environment variable, or this chat.

Back up the key securely. Replacing it without decrypting and re-encrypting stored provider credentials will make those credentials unusable.

## Deduction rules

The workspace supports three separate rules:
- merchant_commission: percentage deducted from eligible merchant sales before merchant settlement.
- tenant_subscription_fee: configurable subscription-related deduction rule.
- service_platform_fee: platform fee for a specific service or product.

Use service key * for the default across services, or an exact service key for an override. Rates are stored as basis points (100 basis points = 1%). Every change requires a reason and creates an audit record.

The database starts with 0%, disabled rules. No percentage is silently activated. A rate becomes operational only after the affected service's checkout and settlement path has been integrated with the central bridge and the applicable customer/merchant/tenant terms have been accepted.

## Important settlement limitation

A M-Pesa Till or Paybill receives funds into the configured collection account; it does not automatically split a single incoming payment between Barkalmo and the merchant/tenant. Paystack split/subaccount capabilities and Safaricom disbursement rails must be enabled and approved for the relevant business model. Until a verified payout rail is connected, amounts payable to merchants/tenants must remain liabilities in the ledger and require controlled settlement; do not advertise automatic split payouts.

## Current implementation boundary

This change adds the central account/fee-rule schema, encrypted credential management, provider verification controls, and Superadministrator UI. It does not yet switch every existing product checkout, academy payment, LMS subscription, or merchant order onto the central payment intent and payout ledger. Those integrations must be completed and acceptance-tested before enabling live collection. Existing merchant-specific Daraja and payment accounts remain separate until migrated through a controlled process.
