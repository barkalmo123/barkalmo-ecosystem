# Authenticated Checkout API and Customer Order Access

**Source milestone only. The gateway routes and dispatch adapter are implemented but not mounted in a deployed server. No identity provider, database, rate limiter or production API is connected by this commit.**

## Routes

| Method | Path | Capability | Behaviour |
|---|---|---|---|
| POST | `/v1/checkout/orders` | `commerce:checkout:create` | Creates a checkout order and returns the order summary plus a one-time tracking token |
| GET | `/v1/checkout/orders/{orderId}` | `commerce:orders:read` | Returns the caller's own order and line snapshots |

Both routes require a verified Bearer access token. The existing gateway's injected `authenticate` function must validate signature, issuer, audience `barkalmo-api`, expiry and token status with the approved identity provider. Its `authorize` function must derive capabilities from trusted server-side account/role data; never trust a browser-supplied capabilities array.

## Request

```http
POST /v1/checkout/orders
Authorization: Bearer <verified-access-token>
Idempotency-Key: checkout-unique-key-001
Content-Type: application/json
```

The JSON body contains `storefrontSlug`, `items`, `customer`, `deliveryAddress`, `deliveryMethod`, and optional delivery instructions. The authenticated account subject is passed separately by the gateway. The API does not accept an account ID or tenant ID as an authority input.

The header idempotency key is preferred. If both header and body values are provided, they must match. Reuse the same key when retrying a request after a timeout.

A first successful request returns HTTP 201. A replay of a previously committed key returns HTTP 200, without re-issuing the one-time tracking token. Stock conflicts return HTTP 409. Invalid payloads use the checkout domain error status.

## Customer order privacy

The order-read adapter queries by both `customer_account_id` and `order_id`; a different account receives the same 404 response as a nonexistent order. Order details include safe item snapshots and totals, but never expose the tracking-token hash, internal tenant IDs, payment provider credentials or delivery secrets.

The API read route requires a separately authorized `commerce:orders:read` capability. A customer who can create checkout is not automatically authorized to read every merchant order. The identity provider and account authorization service must supply that capability only for customer-owned order access.

## Source files
- `src/gateway/commerce-checkout-routes.js` — protected route declarations.
- `src/commerce/checkout-http.js` — JSON request/response dispatch, idempotency header handling and safe error mapping.
- `src/commerce/postgres-checkout-repository.js` — account-scoped order read query.
- `src/gateway/handler.js` — existing bearer authentication, authorization, rate-limit, body-size and fixed-dispatch gateway.
- `test/checkout-http.test.js` — dispatch, identity scoping, 404 privacy and idempotency header tests.
- `test/checkout-gateway.test.js` — gateway authentication and capability enforcement tests.

## Required deployment composition

The server must compose the existing gateway with:
1. `commerceCheckoutRoutes` plus other explicitly approved routes.
2. The real identity-provider token verifier; audience must be `barkalmo-api`.
3. A trusted authorization adapter that checks capabilities against server-side membership/entitlement data.
4. A distributed rate limiter keyed by account, IP and route.
5. A fixed dispatch map that routes these IDs to `createCheckoutDispatch`; never derive upstream URLs from request input.
6. A TLS PostgreSQL pool using a backend-only role, plus configured tax and shipping quote adapters.

The gateway's request ID is propagated into responses and audit metadata. The gateway removes Authorization and Cookie headers before dispatch. Never log request bodies, access tokens, tracking tokens, full delivery addresses or payment data.

## Current limitations / acceptance gates
- Routes are source declarations; there is no server entrypoint mounting them.
- No specific identity provider or token verifier has been configured or tested.
- No trusted authorization/capability store or distributed rate limiter is connected.
- Migrations 003–006 remain unapplied proposals.
- The PostgreSQL adapter requires configured shipping and tax policies.
- Tracking-token delivery to a verified email/phone channel is not yet integrated.
- Automated tests were authored but not executed in this environment. No PostgreSQL, identity-provider, security, load or end-to-end test has run.

## Next
Configure the approved identity provider and account capability adapter, mount the gateway routes in the backend runtime, then run staging authentication, account-isolation and checkout tests before production activation.
