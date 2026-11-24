# Product integration boundary

## Registry and feature flags

The service registry is public metadata, not an authorization system. It describes products, their status, integration mode and feature-flag key. The portal validates registry shape before rendering it.

Feature flags are opt-in and control operational entry points, not catalogue visibility. The catalogue can list planned products while their launch actions remain disabled. Enabling a flag does not grant access to that product or make the product operational; product-side authentication and authorization remain mandatory.

## API boundary

The browser API client accepts one configured API base URL and same-origin absolute paths only. It:
- requires HTTPS outside localhost;
- sends cookies only when a future explicitly reviewed auth design requires them (current default is `credentials: omit`);
- accepts an access-token provider rather than storing tokens;
- rejects cross-origin redirects;
- applies a request timeout;
- returns JSON or text and raises an error for non-success responses.

The API client adds an `X-Request-Id` correlation value to each request and exposes normalized `ApiError` fields (`status`, `code`, `payload`, and `requestId`). It handles empty 204 responses, network failures, request timeouts and caller cancellation. These client-side behaviours improve diagnostics; they do not replace server-side tracing or error contracts.

The API client is transport infrastructure, not a gateway implementation. A server-side gateway must independently authenticate the caller, authorize each action, validate inputs, rate-limit requests, audit sensitive operations and enforce product-specific data boundaries.

## Product ownership

Each product remains independently deployed and maintains its own data store. Ecosystem integrations use published API contracts and least-privilege service credentials. Never expose database credentials or private service secrets in browser code, registry files, or `VITE_*` variables.

## Activation checklist

Before setting a service feature flag to true or publishing its URL, verify:
1. Product owner and operational contact.
2. Stable HTTPS endpoint and documented API contract.
3. Authentication and authorization model.
4. Data ownership, retention and privacy boundaries.
5. Error handling, rate limits, monitoring and support process.
6. Integration tests against a staging environment.
