# Central Audit Trail & Security Operations Centre

## Phase 69 — implementation boundary

The Barkalmo Ecosystem Supabase organization is **Barkalmo ecosystem** (Free tier). Its connected project is displayed by Supabase as **Barkalmo123**, project ref `vlmcfymcwzgzwwoedeoo`, region `eu-west-1`. On 25 November 2026, the project was healthy and its public schema had no tables or migrations before this phase.

Migration `supabase/migrations/20261125154046_central_audit_security.sql` was added to GitHub and applied to that project as `central_audit_security`. It creates a private `audit_private` schema containing a producer registry, chain-head row and append-only audit events. The follow-up migration `20261125161241_audit_client_deny_policies.sql` adds explicit deny policies for client roles and revokes direct execution of private trigger functions. RLS remains enabled and access is restricted to the backend service role. A database trigger serializes inserts, calculates SHA-256 event hashes linked to the prior event, and rejects update/delete operations.

## API and service contracts

- `POST /v1/audit/events`: signed product-to-audit event intake. The producer verifier must validate signature, timestamp/replay window, active producer registration, key version and product binding. Product identity comes from the verifier, never from the request body.
- `GET /v1/admin/audit/events`: paginated audit search. Authorization and department scope are resolved from the verified server identity.
- `GET /v1/admin/security/overview`: high/critical security event counts for the previous 24 hours; requires `admin:security:read`.
- The audit repository adapter accepts a PostgreSQL-compatible pool. The runtime must use a backend-only connection; never expose a service-role key or database password in browser code.
- Producer credentials are not stored in the audit database. Use a secret manager or protected runtime environment, rotate keys and keep only producer metadata in `audit_private.producer_registry`.

## Privacy and visibility

The event normalizer rejects raw product IDs, personal contact data, salary/payment amounts, bank details, CV/resume content, hobbies, passwords, tokens and credential-like metadata. Actor and target references must be pseudonymous. Event categories are identity, access, HR, finance, Careers, commerce, security and system. Merchant ledger balances remain outside this company audit store.

Global audit readers receive only the capabilities granted by the trusted access resolver. Department-scoped readers must receive a server-derived department scope. The browser's navigation is not an authorization boundary; the APIs enforce permissions again.

## Still required before live use

- Configure and test the producer-signature verifier, replay protection and active producer registrations.
- Supply the backend PostgreSQL pool using a server-side secret and connect the repository adapter.
- Mount the central gateway and configure trusted authentication, capability resolution, department scope, rate limiting and the `auditSecurity` dispatcher.
- Connect product outboxes/emitters after their own transaction commits; preserve each product's local audit record as its local source of truth.
- Add monitoring, alert delivery, key rotation, backup/restore and periodic chain verification.
- Execute automated tests and end-to-end tests against the runtime before calling this production-ready.

The Supabase schema is applied and verified, but the API is not mounted and no producer is registered. The audit page is a client integration surface, not proof of a live feed. Render remains connected but deployment is paused at the user's request.
