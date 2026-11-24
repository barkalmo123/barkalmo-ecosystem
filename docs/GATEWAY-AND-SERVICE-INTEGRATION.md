# Ecosystem gateway and service-to-service integration

## Scope and status

The repository contains a Fetch-standard gateway request handler, framework-neutral
route-policy primitives, an illustrative route registry, and a service-to-service
request envelope. This is an adapter-based foundation, not a deployed gateway,
reverse proxy, identity provider, rate-limit store, or product integration.
No upstream URLs, service credentials, or live product endpoints are configured.

## Request pipeline

1. Match an exact configured path prefix and allowed method. No caller-provided
   upstream URL is accepted.
2. For protected routes, verify the bearer token through the injected
   authenticate adapter. It must validate signature, issuer, audience, expiry,
   revocation/session state and approved identity-provider claims.
3. Run the injected authorize adapter against server-side permissions.
   Product services must authorize again for their own resources and tenant data.
4. Apply the injected rateLimit adapter. A production implementation must use
   shared storage and appropriate user, client, IP and route keys.
5. Enforce a bounded request body and pass only a server-selected route to the
   injected dispatch adapter.
6. Return a normalized request ID, sanitized errors and privacy-conscious audit
   events.

## Adapter contracts

- authenticate(token, { audience, requestId }) returns a verified identity
  with a non-empty subject, or null. Never decode an unverified JWT and trust it.
- authorize(route, identity) returns { allowed: true|false }; permission
  decisions must come from trusted server-side policy.
- rateLimit({ route, identity, requestId }) returns
  { allowed: true } or { allowed: false, retryAfterSeconds }.
- dispatch(route, context) returns a Fetch Response. It must resolve the
  upstream from trusted server configuration for route.productId; never from
  request query, path, headers, or body. Apply upstream TLS, timeout, response
  size, header and content-type policies in the adapter.
- audit(event) receives request/route identifiers and outcome metadata only.
  Do not log bearer tokens, cookies, request bodies, or unnecessary personal data.

The handler removes authorization and cookie headers before dispatch. It does
not forward client identity headers as proof of identity. The dispatch adapter
receives the verified identity as a separate server-side argument; it should
exchange that identity for a narrowly scoped service credential or use a
documented delegation protocol, not forward the user's token indiscriminately.

## Operational requirements before production

- Configure trusted issuer/audience and key rotation using the approved identity
  provider; test expiry, revocation and key rollover.
- Use a distributed rate limiter, bounded concurrency, upstream timeouts and
  circuit breakers. The handler fails closed if rate limiting is unavailable.
- Add deployment-level request/header limits, TLS, trusted proxy configuration,
  security headers, observability and alerting.
- Validate route config at startup and keep upstream origins in secret-managed
  server configuration.
- Add integration tests against staging products and verify tenant isolation.
- Decide whether audit delivery must be durable; the current audit callback is
  best-effort and is not a durable audit store.

## Product separation

The gateway is a controlled integration boundary, not a shared database.
Academy and LMS School remain separate products. Community Hub, Code Studio,
Barkalmo AI, Hybrid Cyber Services, Cybersecurity, Data & Analytics, Careers,
Ordering and Investor Platform retain their own data ownership and policies.
The Database project remains separate; no database code is copied into this
ecosystem repository.

## Activation sequence

1. Confirm each product's API contract, owner and deployment origin.
2. Select the runtime and approved identity provider.
3. Implement and test production authentication, authorization, distributed
   rate limiting, upstream dispatch and durable audit adapters.
4. Deploy to staging with fixed upstream origins and secret-managed credentials.
5. Verify failure modes, security controls, observability and rollback.
6. Enable one product integration at a time.
