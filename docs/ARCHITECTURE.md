# Barkalmo Ecosystem Architecture

## One user experience

Barkalmo has one public entry point, one account portal and one authenticated shell. Product routes are same-origin paths such as `/e-commerce`, `/community`, `/careers`, `/lms-school` and `/code-studio`. Legacy domains and Pory are migration sources, not customer-facing destinations.

## Database boundaries

There are two intentionally separate database boundaries:

1. **Barkalmo Ecosystem Supabase project** — central authentication/identity, access control and the consolidated persistence for the older non-HR GitHub projects being imported.
2. **Barkalmo HR Supabase project** — remains the dedicated database for HR departments, employees, onboarding, equipment, employee exits and future payroll records. HR data must not be copied into, queried from, or migrated to the ecosystem database.

The central identity service may authorize a verified user to access an HR operation through a narrowly scoped server-side integration. This is an identity/API boundary, not a database merge. HR repositories use only the dedicated HR connection. The ecosystem product adapters use only the ecosystem connection. Never fall back from one database URL to the other.

Each product retains owned schemas, RLS, least-privilege roles, constraints and migrations. Browser code never receives database URLs, service-role keys or server secrets. Product modules may not read another product's tables without an explicit server-side service contract.

Barkalmo Database v1.0 remains a distinct database-engine product, but its user identity and authorized access integrate with the ecosystem. It is not a second Supabase project.

## Source and content consolidation

Legacy GitHub repositories and Pory/Airtable content are imported as source and data, then adapted to internal routes and shared authentication. They are not embedded as external pages or exposed as outbound links for the normal user journey. Preserve source assets and datasets; inventory storage and external dependencies before migration.

## Identity and release

Public customer/business registration remains open. Staff and authority roles are invitation-only and attach to existing verified accounts. Authorization comes from server-verified roles and capabilities, never client metadata.

Keep old deployments, the HR database and Pory intact until data parity, route tests, account continuity, backups, security review and rollback are verified. Keep Render on the existing free/starter arrangement unless the user approves otherwise.
