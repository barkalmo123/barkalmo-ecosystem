# Merchant Registration, Review and Workspace Provisioning

**Status: interactive browser prototype and workflow specification. No live application API, admin authorization, database writes, notifications or tenant provisioning are connected.**

## Applicant journey
1. Applicant signs in to a verified Barkalmo account (not implemented in this prototype).
2. Completes business identity, structure, country/region and business description.
3. Supplies owner/contact details and confirms authority to apply.
4. Selects store type, currency and preferred payment methods.
5. Reviews and submits the application.
6. Tracks status: draft, submitted, under-review, needs-information, approved, rejected or suspended.
7. Receives a notification when status changes and can provide requested information.

The browser prototype validates required fields, saves a local-only draft and demonstrates submission. It intentionally does not collect identity-document uploads, bank details, passwords or payment credentials.

## Admin review
The review console demonstrates a queue, application detail view, decision reason and actions to request information, approve or reject. In production:
- Only users with a server-verified merchant-application review permission can access the queue and decision endpoints.
- Every decision requires a reason, reviewer identity, timestamp and immutable audit event.
- Reviewers must not approve their own application; sensitive decisions can require dual control.
- A request for information must specify required fields/documents and preserve prior submissions and decision history.
- Rejected/suspended applications must not receive a merchant tenant or public storefront.
- Decision notifications must be queued transactionally and delivered asynchronously.

## Approval and idempotent provisioning
Approval is a state transition, not a browser-side insert. A server transaction/outbox workflow should:
1. Lock the application and verify current status and reviewer permission.
2. Record reviewer, reason, decision timestamp and audit event.
3. On first approval only, create one `commerce.merchant_tenants` row tied uniquely to the application.
4. Create one active owner membership for the applicant account.
5. Create a default storefront in `draft` status with a reserved/validated slug.
6. Create onboarding tasks for catalogue setup, store review and payment-provider selection.
7. Emit an outbox event with a unique idempotency key; retries must not create duplicate tenants, memberships or storefronts.
8. Return a provisioning state. If asynchronous provisioning fails, expose retryable state to administrators without duplicating completed steps.

A tenant is not publicly discoverable until it is active and its storefront is separately reviewed and published. Merchant approval alone must not publish products.

## Payment-provider onboarding
The merchant may select from providers available for their country and business type. Use provider-hosted onboarding where available. Store only provider references and verified onboarding/capability status. Provider KYC/AML decisions, supported countries, payment methods and payout eligibility are external constraints. Approval of a Barkalmo merchant application does not create a receiving account or guarantee payouts.

## Existing database proposal alignment
Migration `003_merchant_commerce_foundation.sql` already proposes:
- `commerce.merchant_applications`: applicant, business identity, country, contact, status and review metadata.
- `commerce.merchant_tenants`: one tenant per approved application, owner, legal/trading name, country and tenant status.
- `commerce.merchant_memberships`: tenant-scoped roles and membership state.
- `commerce.storefronts`: tenant-owned slug, name, theme, publication status and SEO.
- `commerce.merchant_audit_events`: actor, action, reason, metadata and timestamp.

The migration is a proposal only and has not been applied. Before production, review whether it needs application revision history, document references, review assignments, explicit provisioning status, notification outbox and unique idempotency keys.

## Required API contract (proposed)
- `POST /api/v1/merchant-applications` — create/update a draft owned by authenticated applicant.
- `POST /api/v1/merchant-applications/{id}/submit` — validate and submit.
- `GET /api/v1/merchant-applications/mine` — list only caller's applications and statuses.
- `GET /api/v1/admin/merchant-applications?status=&cursor=` — permission-checked review queue.
- `GET /api/v1/admin/merchant-applications/{id}` — scoped review detail.
- `POST /api/v1/admin/merchant-applications/{id}/decision` — approve, request-information or reject with reason and idempotency key.
- `GET /api/v1/merchant-workspaces` — return workspaces for active memberships only.

Use schema validation, bounded pagination, rate limits, anti-spam controls, CSRF protections where applicable, optimistic/state-transition checks and correlation IDs. Never trust applicant, reviewer, tenant or role IDs supplied by the browser.

## Acceptance tests before production
- Applicant A cannot read or edit applicant B's draft.
- Non-admin cannot list or decide applications.
- Applicant cannot self-approve; reviewer cannot change a terminal decision without an explicit audited reopen workflow.
- Repeated approval requests create exactly one tenant, owner membership and default storefront.
- Rejected or pending applications cannot access merchant APIs.
- Tenant provisioning failure is observable and safely retryable.
- Notification failures do not roll back a valid decision and are retried from an outbox.
- Provider onboarding remains unavailable until a supported provider/country integration is configured.
- Privacy, retention, accessibility, fraud and abuse reviews pass.
