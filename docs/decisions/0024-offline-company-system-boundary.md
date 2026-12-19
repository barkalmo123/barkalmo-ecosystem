# ADR-0024: Offline Company System product and data boundary

- Status: accepted
- Date: 2026-12-19
- Scope: Barkalmo Offline Company System

## Context

Barkalmo needs an offline-capable company operations experience that remains connected to the wider Barkalmo ecosystem. The system is a distinct product boundary, not a second HR database and not a local copy of the entire ecosystem. The existing dedicated Barkalmo HR Supabase project remains authoritative for employee, department, position, onboarding, equipment, employee-exit and payroll records. Central Ecosystem identity and authorization remain the entry point for users.

The previous product decision permits only non-sensitive information to be available offline in read-only mode. Connection to the experimental Barkalmo Database project requires separate explicit approval.

## Decision

1. Deliver Offline Company System as an independently versioned first-party product inside the Barkalmo ecosystem shell, with its own route, manifest, service worker, local cache and sync client.
2. Authenticate online through the central Barkalmo account and the approved server-side identity/API boundary. Do not create a second password store or local identity provider.
3. Treat the dedicated HR service as the sole source of truth for HR records. Access HR only through narrow, authenticated HR APIs and never by connecting the browser or offline client directly to either Supabase database.
4. In the first release, cache only explicitly allowlisted, non-sensitive, published reference content. Offline access is read-only. Do not cache employee private records, compensation, payroll, payslips, identity documents, contact details, attendance, leave, disciplinary matters, account/security data, payment records, or other confidential records.
5. Do not queue writes in the first release. Any later offline write capability requires a separately reviewed operation allowlist, append-only command/event format, idempotency keys, device identity, server-side authorization at sync time, conflict policy, audit trail, expiry and user-visible reconciliation.
6. Keep browser storage tenant/account scoped, versioned and bounded. Clear account data on sign-out, device revocation, cache expiry, or policy change. Never store access tokens, service-role keys, database URLs, payment credentials or other secrets in the offline cache.
7. Integrate shared ecosystem capabilities only through documented APIs: central account/SSO, server-verified RBAC, audit events, notification delivery, service registry, support and approved file delivery. No unrestricted cross-product database access.
8. Do not connect Barkalmo Database v1.0 or merge its schema into the ecosystem/HR projects without explicit approval.
9. Keep the product private and invitation/permission gated. A user must not gain access merely because a local cached shell exists.

## Consequences

- Offline access is intentionally limited in the first release; sensitive company work remains online.
- The product can later support carefully governed offline task or field workflows without weakening HR data ownership.
- Cache invalidation, device revocation and security tests are release blockers.
- A service-worker cache is not an authorization boundary; the API must enforce every protected operation.

## Authorization continuity invariants

The Offline Company client is an additional interface to existing Barkalmo services. It does not create, copy, elevate, or independently administer ecosystem roles.

1. Central Barkalmo identity and the existing server-side authorization resolver remain authoritative. The offline client must not infer permissions from cached role names, UI visibility, device approval, activation keys, or possession of a valid offline lease.
2. A device approval authorizes that device to enroll; it does not grant the account new workspace permissions. An activation key is an enrollment credential, not a role or permission grant.
3. The offline lease can carry only the explicitly allowlisted offline capability. It must never contain or imply Superadmin, HR, finance, payroll, payment, identity-administration, or cross-tenant permissions.
4. Existing module APIs continue to enforce their existing capabilities, account/tenant boundaries, department scope, and sensitive-data restrictions. Hiding a module in navigation is not an authorization control.
5. A user sees only the same modules and actions their current central account is authorized to use. A role or permission change takes effect online immediately; an offline device can only enforce changes it has received, so the maximum lease lifetime bounds the stale-authorization window.
6. The initial offline release remains limited to published, non-sensitive references. No payroll, compensation, employee private records, payments, credentials, security administration, or unrestricted workspace data is made available offline.
7. Any future offline write operation must be separately approved and must be re-authorized by the owning service at synchronization time. Device enrollment or offline capability cannot bypass that check.
8. Regression tests for this boundary are release blockers. Existing workspace modules, role assignments, and permission catalogs must not be rewritten as part of adding the offline client.
