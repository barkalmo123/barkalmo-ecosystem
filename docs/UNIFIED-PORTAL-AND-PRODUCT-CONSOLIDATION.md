# Unified Barkalmo Portal and Product Consolidation

## Decision

Barkalmo is one web application with one public entry point, one sign-in portal and one authenticated workspace. Product modules open at same-origin paths such as `/e-commerce`, `/community`, `/careers`, `/lms-school` and `/code-studio`. A module must not send users to the legacy Pory page or an old product hostname.

The old repositories are source material to import and adapt—not external pages to link to. Existing deployments remain temporarily available only for controlled migration, testing and rollback.

## Source repositories discovered

The connected legacy GitHub account exposes these repositories (default branch `main`):

| Source repository | Product area | Integration destination |
|---|---|---|
| `barkalmo/barkalmo_community` | Community Hub | `products/community/`, route `/community` |
| `barkalmo/barkalmo-order-platform` | Ride and food ordering | `products/ordering/`, route `/ordering` |
| `barkalmo/lms-school` | LMS School | `products/lms-school/`, route `/lms-school` |
| `barkalmo/money-market` | Money Market / investor platform | `products/money-market/`, route `/investor-platform` |
| `barkalmo/Barkalmo-database` | Barkalmo Family System | `products/family-system/`, route `/family` |
| `barkalmo/barkalmo-careers` | Careers and recruitment | `products/careers/`, route `/careers` |
| `barkalmo/Barkalmo-database-v1.0` | Barkalmo DB v1.0 engine | `products/barkalmo-db/`, route `/barkalmo-db` |
| `barkalmo/barkalmo-code-studio` | Code Studio | `products/code-studio/`, route `/code-studio` |

The current ecosystem repository is `barkalmo123/barkalmo-ecosystem`. Repository access is confirmed for the legacy account, including read and push permissions. Source import is now possible and is being performed as code migration, not external linking.

## One Supabase project

Use the active Barkalmo Ecosystem Supabase project (`vlmcfymcwzgzwwoedeoo`) as the sole Supabase project for the platform. Product databases are consolidated into schemas in this project. The HR schema has been created in the central database and is being switched to the shared platform connection. The previous HR Supabase project must not be deleted until the new runtime is verified and a backup/export has been retained.

Schema ownership remains explicit:
- `identity_private`, `access_private`, `audit_private`: central identity, authorization and audit.
- `hr_private`: HR, employee lifecycle, onboarding and exit.
- `commerce_private`: e-commerce, ordering and merchant operations.
- `community_private`: community/group/chat domain.
- `learning_private`: LMS and academy learning records.
- `careers_private`: vacancies, candidate applications and recruitment.
- `finance_private`: accounting, payments ledger and payroll finance records.

Each product retains RLS, least-privilege schema roles and product-owned migrations. The shared pool is server-only; no browser service-role credentials. SQLite products require explicit data export/import and validation before switching writes.

## One-domain application

The public frontend and authenticated shell own the route space. Product source is adapted to components, route handlers and internal APIs under the ecosystem origin. Separate worker processes may remain internal where required for execution, scheduled jobs or long-running tasks, but no customer-facing module link should point to a legacy domain.

## Pory transition

Pory/Airtable content is inventoried and migrated into native Barkalmo routes, catalogue records and product data. Existing Pory pages are not used as iframe targets or final destinations. Keep Pory available until content parity, SEO redirects, user account continuity and acceptance checks are complete.

## Migration order

1. Inventory repository trees, runtime requirements, secrets, databases, storage and external dependencies.
2. Import source code into `products/<product-id>/` without losing assets or project history needed for recovery.
3. Adapt each product to the shared shell and server-side authorization.
4. Consolidate product persistence into private schemas in the central Supabase database.
5. Migrate existing records and files with row-count/hash checks and a rollback window.
6. Run product tests, security checks and same-origin route tests.
7. Verify Render deployments and DNS only after acceptance; then retire old services individually.

## Safety and release gates

- Do not delete old Render services, repositories, databases or Pory until replacement parity is verified.
- Do not invent or reuse payment, email, storage or AI secrets; reconfigure provider credentials privately.
- Do not mark a module connected merely because a route exists.
- Preserve the two existing superadmin accounts and public signup/invitation rules.
- No paid Render service or Supabase upgrade is introduced without approval.
