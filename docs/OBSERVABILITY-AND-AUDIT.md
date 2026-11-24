# Ecosystem Observability and Audit Foundation

## Included in this repository

- Correlation ID validation/generation helpers for request tracing across service boundaries.
- A dependency-injected JSON structured logger with bounded fields and recursive redaction of common credential keys.
- A dependency-injected health-check runner with per-check timeouts.
- A versioned audit-event JSON Schema for security- and business-significant actions.

## Required production behavior

1. Generate or validate a correlation ID at every trusted ingress and propagate it through gateway, service-to-service calls, event envelopes and notification jobs.
2. Never trust arbitrary incoming correlation IDs without length/character validation.
3. Emit structured logs to a configured log collector. Do not write credentials, session tokens, payment secrets, message bodies or unnecessary personal data to logs.
4. Keep audit events append-only in a durable store with restricted write/read access, retention rules and export controls.
5. Record actor type, action, resource, outcome, timestamp and correlation ID. Keep metadata small and avoid raw user content.
6. Expose liveness separately from readiness. Readiness checks should include only dependencies required to serve the specific service.
7. Apply authentication and rate limits to detailed operational endpoints. Public health responses should disclose no secrets, internal hostnames or stack traces.
8. Alert on repeated authentication failures, authorization denials, payment reconciliation failures, dead-letter growth, domain lifecycle failures and service degradation.

## Data ownership

Each product remains responsible for its own detailed audit records and operational telemetry. The ecosystem may correlate approved events, but must not become an unrestricted central copy of product databases or private message content.

## Current limitations

These are reusable helpers and contracts, not a deployed monitoring platform. No log collector, metrics backend, alert manager, durable audit store, production health endpoint or cross-service tracing backend is configured. The health runner only checks dependencies explicitly supplied by a service adapter.
