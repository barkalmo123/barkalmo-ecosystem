# Merchant Workspace — Business Management

Status: **interactive browser prototype and architecture specification only**. This milestone does not create a live merchant account, apply migrations, connect a payment provider, or persist business operations.

## Included workspace areas

- **Overview:** sample sales activity, order count, customer count, low-stock alerts and attention items. All metrics are fictional.
- **Storefront:** editable-looking business profile and publication checklist. Save/preview controls are demo-only; the shop remains a draft.
- **Products & stock:** sample catalogue, search, add-product dialog and local stock adjustment interaction.
- **Orders:** sample order list, search and simulated fulfilment progression.
- **Customers:** tenant-private sample customer list with consent illustration.
- **Team & roles:** owner, administrator, store manager, orders manager, catalogue manager, finance viewer and support agent role descriptions.
- **Payments:** provider connection intentionally disabled; no provider or credentials are configured.
- **Finance:** fabricated transaction/fee/refund/settlement examples; no wallet or withdrawable funds exist.

## Data and security boundaries

The workspace is a merchant-facing UI over the proposed backend-only `commerce` schema. It must not connect directly from the browser to database tables. Every request must carry a verified user session and be authorized against an active merchant membership and tenant.

Recommended access matrix:

| Capability | Owner | Administrator | Store manager | Orders manager | Catalogue manager | Finance viewer | Support agent |
|---|---:|---:|---:|---:|---:|---:|---:|
| Business profile | Manage | Manage | Read | No | No | No | No |
| Storefront publication | Manage | Manage | Manage | No | No | No | No |
| Products and categories | Manage | Manage | Manage | Read | Manage | No | Read |
| Inventory movements | Manage | Manage | Manage | Read | Manage | Read | No |
| Orders and fulfilment | Manage | Manage | Manage | Manage | Read | Read | Limited |
| Customer support data | Manage | Manage | Manage | Limited | No | No | Limited |
| Team membership | Manage | Manage if delegated | No | No | No | No | No |
| Provider connection | Manage | Delegated only | No | No | No | Read status | No |
| Ledger and statements | Manage | Delegated read | No | No | No | Read | No |
| Payout initiation | Policy-controlled | Policy-controlled | No | No | No | No | No |

This is a proposed policy matrix, not implemented authorization. Enforce every action server-side, including object-level tenant checks. Never trust a tenant ID, role, amount, payment state or fulfilment state supplied by the browser.

## Production API surface

Suggested authenticated endpoints, all tenant-scoped:
- `GET/PATCH /v1/merchant/workspace`
- `GET/POST /v1/merchant/products`, `GET/PATCH/ARCHIVE /v1/merchant/products/:id`
- `POST /v1/merchant/inventory/movements` (append-only; no direct balance overwrite)
- `GET /v1/merchant/orders`, `GET /v1/merchant/orders/:id`, `POST /v1/merchant/orders/:id/transitions`
- `GET /v1/merchant/customers` and consent-aware export endpoint with explicit permission
- `GET/POST /v1/merchant/memberships`, `PATCH /v1/merchant/memberships/:id/role`
- `POST /v1/merchant/payment-connections/onboarding-sessions`, `GET /v1/merchant/payment-connections`
- `GET /v1/merchant/finance/summary`, `GET /v1/merchant/finance/ledger`, `GET /v1/merchant/finance/settlements`, `GET /v1/merchant/finance/statements`

Use idempotency keys for retriable mutations. Validate all state transitions with a server-side state machine. Record actor, tenant, request/correlation ID, reason, before/after references and timestamp in the audit log. Do not put secrets, full payment credentials or unnecessary personal data in audit payloads.

## Commerce and financial correctness

1. Keep currency explicit and store money as integer minor units; never use floating-point arithmetic for money.
2. Treat stock as append-only movements. Checkout must reserve stock atomically with concurrency protection and expiry; fulfilment consumes reservations.
3. Keep order-line product, SKU, quantity and unit-price snapshots immutable after order placement.
4. Payment status and fulfilment status are independent state machines.
5. Verify provider webhook signatures and replay protection; deduplicate events by provider event ID and idempotency key.
6. Post verified financial events to an immutable ledger. Reconcile provider reports and ledger entries before presenting settlement status.
7. Refunds, chargebacks, reserves, fees, settlement and payouts are separate ledger event types. Never let merchant UI edit or delete posted entries.
8. Payout initiation needs explicit role policy, step-up authentication, provider capability checks, risk controls and an auditable confirmation flow.
9. Payment provider support depends on country, merchant category, KYC/AML approval and provider capability. Do not promise M-Pesa, card or bank payout access until the provider confirms it.
10. Customer access, retention, export and marketing communications must follow consent and applicable privacy requirements.

## Existing schema alignment

The design builds on the proposed migrations:
- `003_merchant_commerce_foundation.sql`: merchant applications, tenants, memberships, connected payment accounts, storefronts, orders, ledger entries and audit events.
- `004_merchant_catalogue_inventory.sql`: products, variants, categories/tags, inventory movements, customers, order items and shipping profiles.

Both migrations remain proposals and have **not** been applied. Before production, review them against the API authorization model, add missing indexes/constraints and any required membership invitation, fulfilment, payment-event, payout and settlement records, then test on a backed-up staging database. Keep the commerce schema backend-only with no direct browser-role access.

## Preview limitations

The page is static HTML with local interactions. New products and stock/order state changes exist only in the current browser page. There is no authentication, tenant isolation, API, database persistence, real email/invitations, checkout, provider onboarding, funds, settlement, payout or production publication. All merchant identities and business figures are fictional.
