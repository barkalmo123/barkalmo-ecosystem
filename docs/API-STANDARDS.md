# Barkalmo API standards

## Versioning
- Public product APIs use a versioned path prefix: `/v1/...`.
- A breaking contract change requires a new major path version; additive optional fields should remain backward-compatible.
- Product teams publish endpoint ownership, authentication requirements, request/response schemas and deprecation dates before an ecosystem route is enabled.

## Request conventions
- Use HTTPS outside local development.
- Use standard HTTP methods and status codes.
- Send and propagate an `X-Request-Id` value for request correlation. If a trusted inbound ID is accepted by a server, validate its length and character set before propagation; otherwise generate a new ID and retain a parent/correlation reference separately.
- Return JSON for API responses and declare the correct content type.
- Bound request duration, payload size and pagination.
- Do not accept caller-controlled upstream URLs or trust identity headers supplied by browsers.

## Error response
Use the shared schema in `contracts/api-error.schema.json`:

```json
{
  "error": {
    "code": "AUTHENTICATION_REQUIRED",
    "message": "Sign in is required.",
    "requestId": "req-abc123"
  }
}
```

- `code` is a stable machine-readable identifier.
- `message` is safe for a customer-facing interface; never include stack traces, SQL, secrets or internal hostnames.
- `requestId` connects the response to server-side logs and support diagnostics.
- `details` is optional, must be structured and must not expose personal or security-sensitive data.
- Use appropriate HTTP status codes; the body code does not replace the HTTP status.

## Security and ownership
- Each product backend authenticates and authorizes every operation.
- Service-to-service calls use workload identity and narrowly scoped credentials.
- Do not forward a user's bearer token to another product unless an explicitly reviewed delegation flow supports it.
- Apply rate limits, idempotency for retried writes, audit events for sensitive actions and redaction for logs.
- Keep product databases independent; the ecosystem gateway is not a shared database layer.

## Current implementation boundary
The ecosystem browser client now adds a request ID, enforces a configured HTTPS API origin, applies a timeout, supports caller cancellation, and normalizes HTTP/network failures into `ApiError`. It understands the nested shared error envelope. This is client transport code only; no live gateway, upstream service, server-side request tracing or authentication issuer is configured by this document.
