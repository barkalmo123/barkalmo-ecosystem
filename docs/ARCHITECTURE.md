# Barkalmo Ecosystem Architecture

## 1. Purpose

The ecosystem provides a coherent entry point and integration model across Barkalmo products and services while preserving the independence of those products.

## 2. Logical layers

1. **Experience layer** — responsive web experiences, navigation, service discovery and account entry points.
2. **Identity and access layer** — authentication integration, session validation, role and permission checks, and account linking under explicit trust rules.
3. **API and integration layer** — versioned API contracts, adapters, webhooks, idempotency and service-to-service authentication.
4. **Product layer** — independently deployed Barkalmo products with their own business logic and data ownership.
5. **Shared operational capabilities** — payment orchestration, notifications, audit events, analytics and observability, introduced through documented interfaces.
6. **Data services** — independent databases and product-owned stores, accessed only through authorized APIs.

## 3. Product independence

The ecosystem repository must not become a dumping ground for product source code. Community Hub, Academy, LMS School, Code Studio, AI, Careers, Ordering and other products remain separate repositories/deployments where they already exist or are established as separate projects.

A product may expose a versioned API and receive integration adapters here. The product remains authoritative for its own business rules and records.

## 4. Database boundary

Barkalmo Database v1.0 remains a separate project and repository. The ecosystem may call its documented service API where appropriate. It must not import its internal storage implementation, directly manipulate its files, or assume a shared schema.

Every integration must define:
- owning service and data controller;
- authentication and authorization requirements;
- request/response schema and version;
- timeout, retry and idempotency behavior;
- error mapping and observability;
- data minimization, retention and audit requirements.

## 5. Identity and permissions

Do not assume that a user authenticated to one Barkalmo product automatically has unrestricted access to every other product. Account linking and single sign-on require verified issuer, audience, subject, session lifecycle and explicit product authorization.

Use least privilege. Distinguish customer, learner, student, tutor, staff, administrator and platform-operator permissions. Privileged operations require stronger safeguards and auditable events.

## 6. Payments and notifications

Payment orchestration must use provider-confirmed transaction states and verified callbacks/webhooks. Never treat a browser redirect as proof of payment. Keep provider secrets server-side.

Notifications must be consent-aware, deduplicated where appropriate and observable. A notification failure must not silently reverse a confirmed business transaction.

## 7. Deployment model

Deploy products independently. The ecosystem gateway or frontend must not require a coordinated release of every product. Configuration and secrets are environment-specific and must not be committed.

No production deployment is authorized by the creation of this repository. Deployments require an explicit reviewed plan and approval.

## 8. Initial implementation sequence

1. Establish repository governance and product inventory.
2. Agree API and identity contracts.
3. Build a minimal ecosystem shell with service registry and health-aware navigation.
4. Integrate one product at a time behind feature flags.
5. Add shared capabilities only where ownership and failure behavior are defined.
6. Add end-to-end, security, accessibility and operational tests before production rollout.
