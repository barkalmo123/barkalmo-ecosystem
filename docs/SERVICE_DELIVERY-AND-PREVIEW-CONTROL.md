# Service delivery, previews, payment and authority controls

## Service decomposition

Every customer-facing service is described and operated as a service product with these independently managed parts:

1. **Discovery** — catalogue entry, description, examples, eligibility, service owner and readiness.
2. **Request intake** — customer identity, brief, files, consent, requested output and support contact.
3. **Pricing and quotation** — fixed price, quote-required, subscription, credit/usage charge or complimentary approval. No price is inferred by the UI.
4. **Scheduling** — immediate, scheduled, queue-based or appointment; optional start and end timestamps.
5. **Work execution** — assigned team/worker, status, milestones, inputs and output versions.
6. **Preview rendering** — low-resolution, watermarked or redacted output in a controlled viewer.
7. **Payment** — invoice/order, provider transaction, verified callback, idempotency, reconciliation and refund state.
8. **Entitlement** — product/feature quota, purchased units, start time, expiry and renewal.
9. **Release and delivery** — download/export/final file or service activation after an authoritative access decision.
10. **Support and revisions** — revision limits, dispute handling, service-level timing and customer communication.
11. **Administration** — approval, complimentary access, override, suspension, refund, audit and reporting.
12. **Audit and analytics** — actor, customer, service, payment reference, decision, timestamps and reason.

Each service must declare which of these parts apply. Not every service needs a clock, appointment or downloadable result.

## Delivery modes

- **One-off, no time limit:** payment or authority grant unlocks the purchased deliverable; it does not expire unless the product terms specify otherwise.
- **Time-limited access:** access starts at a recorded time and ends at a recorded time; the server denies protected actions after expiry.
- **Subscription:** entitlement is derived from the current verified subscription period and provider reconciliation.
- **Metered/credits:** each operation requires an atomic server-side reservation/debit; browser counters are never authoritative.
- **Quote and milestone:** quotation approval, deposit, milestone payments and final release are separate states.
- **Free/complimentary:** free tier rules or an audited authority grant; no fake payment transaction is created.
- **Appointment/queue:** service scheduling and operational status are separate from payment entitlement.

## Preview-first release policy

A customer may receive a preview while work is pending or unpaid. The preview can be watermarked, redacted, reduced in resolution, streamed through an authenticated viewer or limited to selected pages/frames. The original/high-resolution asset and export endpoints stay private.

Before payment is verified, the interface should disable download, export, final delivery and other premium actions. The server must independently enforce this on every request. After a verified payment event, or a valid authorized override, the server can automatically make the deliverable available.

**Screenshot limitation:** a browser cannot guarantee prevention of screenshots, screen recording, operating-system capture or photography using another device. Barkalmo should not promise that. It can make casual extraction harder through watermarks, viewer-only rendering, reduced-resolution previews, redaction, short-lived access tokens, no public asset URLs and server-side export controls.

## Authority-controlled access

An override must be:
- performed by an authenticated administrator with the explicit `admin:service-access:override` permission;
- scoped to one customer and one service/order;
- accompanied by a reason and authority identity;
- optionally time-bounded;
- recorded in an append-only audit trail;
- revocable, with all protected delivery routes checking the current state.

A front-end admin toggle is not sufficient. The authority and permissions must be resolved from a trusted server session. A customer, payment callback payload or browser local storage cannot grant access.

## Suggested operational states

`draft → submitted → quoted (if needed) → awaiting-payment → paid/complimentary → queued/in-progress → preview-ready → released → completed`

Alternative states include `scheduled`, `revision-requested`, `on-hold`, `expired`, `cancelled`, `refunded` and `disputed`. Payment state and work state are separate fields; a paid job may still be in progress.

## Platform modules required

- Service catalogue and service-definition registry.
- Request, quote and order management.
- Pricing, invoices and payment orchestration.
- Scheduler, queue and work assignment.
- Rendering/preview pipeline and private asset storage.
- Entitlement and usage ledger.
- Delivery gateway that checks identity, payment, time window and authority grant.
- Admin access-control and approval workspace.
- Customer workspace, preview viewer and delivery history.
- Notifications, audit, reporting and dispute/refund workflows.

## Current implementation status

This repository contains policy foundations only at this milestone. Payment-provider verification, database persistence, preview renderer, protected asset gateway, admin approval UI and live service workflows are not connected by this document or the pure policy module. Do not mark a service live until its end-to-end path is deployed and tested.
