# Barkalmo Ecosystem Architecture

## 1. Purpose

Barkalmo is delivered through one web origin and one authenticated ecosystem shell. Public service pages, product workspaces and staff consoles use internal paths on the ecosystem domain; users are not redirected to old product hosts for normal workflows.

## 2. Experience and routing

- One public homepage and module directory.
- One account registration/sign-in flow.
- One authenticated workspace shell with server-authorized navigation.
- Product routes are same-origin paths (for example, `/e-commerce`, `/community`, `/careers`, `/code-studio`).
- Product components and APIs are mounted behind the shared shell. Temporary legacy route adapters may exist during migration, but must not expose a user-facing external redirect.
- Static SEO landing pages remain public informational pages and link into the same-origin product routes.

## 3. One Supabase project, logically isolated product schemas

The ecosystem uses one Supabase project and one Postgres database for authentication and product persistence. The active central project is the Barkalmo Ecosystem project `vlmcfymcwzgzwwoedeoo`. No product may depend on a separate Supabase project/account as its production database.

A single physical database does not mean unrestricted shared tables. Each product owns a private schema (for example `identity_private`, `hr_private`, `commerce_private`, `community_private`, `learning_private`, `careers_private`, `finance_private`). The central identity/access layer remains authoritative for accounts, role assignments, permissions, sessions and audit. Product schemas retain their domain models, row-level security, dedicated least-privilege database roles, constraints and migration ownership.

All product server adapters receive the shared server-only PostgreSQL pool. They must:
- use only their approved schema and repositories;
- re-check central user capabilities and tenant/department scope;
- never expose database credentials or service-role keys to the browser;
- never query another product schema unless an explicit service contract authorizes it;
- use RLS as defence in depth and deny public Data API access by default;
- maintain independent migrations and tests within this one database.

Legacy SQLite stores and other Supabase projects must be inventoried and migrated with verified exports, row counts, constraints, attachments and rollback plans before their old services are retired. Never assume an empty target or discard an existing source dataset.

## 4. Product source consolidation

Existing source repositories are imported into this repository under `products/<product-id>/` and adapted to shared route, identity, API and database contracts. Source files and product capabilities must be preserved; external deployments are not treated as the final user experience. Large or binary assets must be copied without lossy text conversion. Product code is not considered integrated until it builds and passes its own checks inside the monorepo.

Barkalmo Database v1.0 remains a distinct product and engine. It may keep its own engine internals and storage model, but it must use the ecosystem's account identity and authorized product APIs; it is not a second Supabase project.

## 5. Identity and permissions

Public customer/business-client registration is open. Staff and authority roles are invitation-only and attach to an existing verified account. Client-side metadata is never an authorization source. All module navigation and operations are derived from server-verified roles and capabilities.

## 6. Deployment

The public frontend is served from the ecosystem origin and all user-facing module routes are same-origin. APIs and execution workers may remain separate internal services during migration, but users must not be sent to their public service URLs. The existing Render free/starter preference is retained; do not add paid services or billing without approval.

DNS cutover and removal of old deployments require content parity, data migration, auth continuity, end-to-end tests, security review, backup and rollback readiness.
