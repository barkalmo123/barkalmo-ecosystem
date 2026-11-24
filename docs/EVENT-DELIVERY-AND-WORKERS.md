# Event delivery and background workers

## Purpose

This layer defines a shared event envelope and a transport-neutral dispatcher for cross-product workflows. It does not combine product databases or transfer ownership of product data.

## Delivery contract

- Every event has a stable `eventId`, dotted `eventType`, `schemaVersion`, `sourceService`, UTC-compatible `occurredAt`, and object `payload`.
- Product teams own payload schemas and publish only the minimum data needed by subscribers.
- Use `correlationId` to trace a workflow and `idempotencyKey` when the business operation has a stable deduplication identity.
- Consumers must be idempotent. A successful handler is recorded only after it completes.
- Retries use bounded exponential backoff with jitter. Exhausted events are sent to a dead-letter adapter for investigation and controlled replay.

## Code provided

- `src/events/event-envelope.js`: event construction and basic envelope validation.
- `src/events/retry-policy.js`: bounded retry delay calculation.
- `src/events/idempotency-store.js`: adapter contract and in-memory test/development implementation.
- `src/events/event-dispatcher.js`: dependency-injected processing, duplicate suppression, retries and dead-letter callback.
- `contracts/domain-event.schema.json` and `contracts/dead-letter-event.schema.json`: JSON Schema contracts.
- `config/event-topics.example.json`: illustrative topic ownership catalogue.

## Production requirements not yet implemented

The in-memory deduplicator is not durable and must not be used for production. Before production, provide:
1. A durable broker/queue with authenticated producer and consumer identities.
2. An atomic persistent idempotency ledger with retention and concurrency guarantees.
3. A durable dead-letter store, alerting, audit trail and approved replay procedure.
4. A worker deployment with graceful shutdown, bounded concurrency, visibility/lease renewal and health checks.
5. Per-product payload schemas, access scopes, retention rules and privacy review.
6. Observability for queue age, delivery attempts, handler latency, dead-letter volume and failure rates.

## Operational rules

- Assume at-least-once delivery; do not promise exactly-once processing.
- Never place passwords, access tokens, payment credentials or unnecessary personal data in event payloads.
- Verify payment provider signatures and reconcile provider state before publishing payment success.
- Keep Community message bodies and files in the Community product; publish minimal metadata only when required.
- Keep Academy enrolment records in Academy-owned storage and LMS School records in LMS School-owned storage.
- Never replay a dead-letter event blindly; verify its business effect and idempotency key first.

## Current status

This commit adds contracts and reusable in-process logic only. No broker, durable store, deployed worker, scheduled job, live topic or product integration has been configured. Tests are included separately and must be run in a supported CI or development environment before release.