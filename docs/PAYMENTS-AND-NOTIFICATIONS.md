# Shared payment and notification contracts

These contracts define message shapes only. They do not connect a payment provider,
send an email/SMS, confirm a transaction, or grant access to a product.

## Payments

A provider webhook must be authenticated and verified server-side before an event
is accepted. Verify provider signatures, amount, currency, merchant/account,
transaction status and reference. Treat webhook delivery as at-least-once:
deduplicate using provider reference and an idempotency key. Never trust a browser
redirect as proof of payment. Store monetary amounts as integer minor units and
retain the currency code. Product entitlements are granted only after verified
server-side confirmation and product-specific checks.

## Notifications

Products publish notification intent using a template identifier and a recipient
reference. A notification service resolves contact details from an authorized
source, applies consent and channel preferences, renders approved templates, and
records delivery outcomes. Avoid putting passwords, access tokens, payment card
data, or unnecessary personal information in event variables.

## Product boundaries

- Each product remains owner of its orders, enrolments, invoices and entitlements.
- The shared layer transports verified events; it does not become a shared ledger
  or a universal customer database.
- Payment callbacks must be idempotent and auditable.
- Notification retries must use bounded backoff and dead-letter handling.
- Secrets and provider credentials belong in server-side secret management only.

## Shared notification implementation status

The central identity notification migration `20261218130000_shared_notifications.sql`
adds an account-scoped in-app inbox and idempotent transactional email outbox. The
Investor Platform publishes verification and loan-request status events to this
shared outbox. A Resend worker delivers queued email when the existing verified
sender configuration is present; the investor workspace reads and marks in-app
notifications as read. A scheduled reminder job queues upcoming and overdue loan
installment notices.

The migration remains unapplied until separately approved. SMS, WhatsApp and push
delivery are not enabled for Investor Platform notifications in this implementation;
they require their own consent/preferences and delivery adapters. No provider
credentials or environment settings are changed by the code change.
