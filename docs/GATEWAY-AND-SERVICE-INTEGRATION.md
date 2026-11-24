# Ecosystem gateway and service-to-service integration

## Scope and status

The repository now contains a framework-neutral route-policy module, an
illustrative route registry, and a service-to-service request envelope. This is
not yet a running API gateway, reverse proxy, message broker, or product
integration. There are no configured upstream endpoints or service credentials.

## Gateway responsibilities

A production gateway must:
- authenticate users or workload identities before protected operations;
- authorize each route and action using verified claims and least privilege;
- validate request size, schema, content type and allowed HTTP methods;
- apply per-user, per-client and per-route rate limits;
- enforce timeouts, bounded retries and circuit breakers;
- attach request/correlation IDs and produce privacy-conscious audit events;
- avoid forwarding browser-supplied identity headers as trusted claims;
- route only to fixed, administrator-configured upstreams (never a URL supplied
  by a caller), preventing SSRF and arbitrary proxying;
- redact credentials and sensitive data from logs.

The client must not choose arbitrary upstream hosts. Product endpoints are
configured server-side and are independently authenticated.

## Service-to-service calls

Workload-to-workload requests must use a dedicated service identity, short-lived
credentials or signed workload assertions, narrow scopes, audience restrictions,
and rotation/revocation procedures. A user identity may be delegated only when
the target product explicitly supports that flow and the delegation is
auditable. Do not forward a user's bearer token indiscriminately between
products.

The envelope in `contracts/service-to-service.schema.json` provides trace and
routing metadata. It is not a credential and must not be treated as proof of
identity. The receiving service validates the calling workload and the
requested action independently.

## Product separation

The gateway is a controlled integration boundary, not a shared database.
Academy and LMS School remain separate products. Community Hub, Code Studio,
Barkalmo AI, Hybrid Cyber Services, Cybersecurity, Data & Analytics, Careers,
Ordering and Investor Platform retain their own data ownership and policies.
The Database project remains a separate project; no database code is copied
into this ecosystem repository.

## Activation sequence

1. Agree each product's API contract and owner.
2. Deploy and secure the gateway in a staging environment.
3. Configure fixed upstream origins and workload identities in server-side
   secret management.
4. Add contract and integration tests against staging products.
5. Verify authorization, rate limits, timeouts, audit trails and failure modes.
6. Enable one integration at a time with rollback controls.
