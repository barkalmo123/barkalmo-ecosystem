# Unified Barkalmo Portal and Product Consolidation

## Decision

Barkalmo is one web application with one sign-in portal and one authenticated workspace. Product modules open at same-origin paths such as `/e-commerce`, `/community`, `/careers`, `/lms-school` and `/code-studio`. A module must not send users to the legacy Pory page or an old product hostname.

## Source repositories discovered

| Source repository | Product area | Integration destination |
|---|---|---|
| `barkalmo/barkalmo_community` | Community Hub | `products/community/`, `/community` |
| `barkalmo/barkalmo-order-platform` | Ride and food ordering | `products/ordering/`, `/ordering` |
| `barkalmo/lms-school` | LMS School | `products/lms-school/`, `/lms-school` |
| `barkalmo/money-market` | Money Market / investor platform | `products/money-market/`, `/investor-platform` |
| `barkalmo/Barkalmo-database` | Barkalmo Family System | `products/family-system/`, `/family` |
| `barkalmo/barkalmo-careers` | Careers and recruitment | `products/careers/`, `/careers` |
| `barkalmo/Barkalmo-database-v1.0` | Barkalmo DB v1.0 engine | `products/barkalmo-db/`, `/barkalmo-db` |
| `barkalmo/barkalmo-code-studio` | Code Studio | `products/code-studio/`, `/code-studio` |

Source access is available. Some original source files have been copied into product-specific source folders; this is not yet a complete, runnable monorepo integration. Import the remaining source, assets and lockfiles, then adapt routes, auth and tests without replacing the source with outbound links.

## Database policy — HR remains separate

- Use the Barkalmo Ecosystem Supabase project as the shared database for central identity and the imported non-HR projects.
- Keep the dedicated Barkalmo HR Supabase project as the sole HR data store. Employee, department, onboarding, equipment, exit and payroll records stay there.
- Central identity may provide trusted authentication and permission checks to HR APIs, but the HR API connects only to the dedicated HR database.
- Never copy HR tables into the ecosystem database or let other product adapters query HR data.
- Do not delete the dedicated HR project or its backup while migration/deployment verification is in progress.
- Other projects' legacy Supabase/SQLite data must be inventoried and migrated into product-owned schemas in the ecosystem database with row counts, attachment checks and rollback.

## One-domain application

The public frontend and authenticated shell own the route space. Product source is adapted to internal components, route handlers and APIs. Workers may remain internal where required, but users must not be sent to legacy public URLs.

## Pory transition

Migrate Pory/Airtable pages and course content into native Barkalmo routes and data. Do not use Pory as an iframe target or final destination. Keep it available until content parity, SEO redirects and account continuity are accepted.

## Migration order

1. Inventory every repository, runtime, dependency, secret, database, storage bucket and external service.
2. Import all source and assets into `products/<product-id>/`.
3. Adapt each module to the shared shell and central identity contract.
4. Migrate non-HR product data into ecosystem-owned schemas. Keep HR data and DB connection separate.
5. Validate row counts, hashes, attachments, constraints, permissions and rollback.
6. Run product builds, tests, security checks and same-origin route tests.
7. Only then cut over DNS and retire old deployments individually.

## Safety gates

Do not delete old deployments, repositories, Pory or the dedicated HR database until parity, backups, account continuity, security and rollback are verified. No paid Render services or billing without approval.
