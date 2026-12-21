# Barkalmo Connect central workspace governance

Barkalmo Connect remains an independently deployed product with its own Connect schema and application authorization. The Ecosystem Control Centre is the source of truth for central Superadmin identity and delegated Connect capabilities.

## Authority model

The product SSO exchange authenticates the Connect client with its private Basic client credential, consumes a one-time PKCE authorization code, and resolves the user's active roles/capabilities from the central access-control database. Only the Connect SSO client receives the Connect-specific capability list; other products receive no Connect role/capability details.

The encrypted Connect session carries:
- `isSuperAdmin`: derived only from the active central `super-admin` role.
- `roles`: central role keys relevant to Connect.
- `capabilities`: active central `connect:*` grants.

The Connect service treats the central Superadmin as unrestricted within the Connect workspace. Other operators are limited to assigned Connect capabilities:
- `connect:workspace:read`
- `connect:workspace:manage`
- `connect:accounts:manage`
- `connect:content:moderate`
- `connect:communities:manage`
- `connect:pages:manage`
- `connect:authorities:manage`
- `connect:security:manage`
- `connect:analytics:read`

The root Superadmin receives the full Connect capability set. Delegated authorities are assigned through the central Roles, Permissions & Assignments workspace, not by creating a second role directory inside Connect. The central role service prevents non-root operators from granting capabilities they do not hold and protects root access from delegation.

## Control Centre

The central administrator directory exposes Barkalmo Connect at:

`https://barkalmo-connect.onrender.com/superadmin/control-center`

The central Control Centre also registers an authenticated read-only monitor at `/v1/admin/connect/workspace/status`, which checks the Connect `/api/health` endpoint over HTTPS. The Connect Control Centre provides privacy-safe operational counts and links to the account, moderation, community ownership, Page ownership and settings workspaces. It never returns private message bodies or media contents in the overview. Each sensitive action remains authorized by the Connect API and is audited by its owning feature.

## Database boundaries

- Central identity and role assignments remain in the Ecosystem Supabase project.
- Connect profiles, posts, messages, media metadata, communities and moderation records remain in the isolated Connect schema.
- No direct cross-database access is introduced.
- A central role grant does not bypass product-level validation, ownership checks, audit requirements or data-retention rules.

## Activation and release checks

1. Apply migration `20261221123658_connect_workspace_authority` to the Ecosystem Supabase project.
2. Deploy the updated Ecosystem SSO API so the Connect exchange returns the central authority claims.
3. Deploy the updated Connect service.
4. Privately verify the existing `BARKALMO_SSO_CLIENT_SECRET__CONNECT` and Connect SSO redirect allowlist on the Ecosystem host, and the matching `CONNECT_SSO_CLIENT_SECRET`, `CONNECT_SSO_API_URL`, `CONNECT_SSO_REDIRECT_URI` and `CONNECT_SESSION_SECRET` on Connect.
5. Sign in as a central Superadmin and confirm unrestricted Connect workspace access.
6. Assign a test authority only the intended Connect capabilities, confirm its allowed routes, and verify all other actions return 403.
7. Confirm central role revocation takes effect on the next SSO session refresh; existing encrypted Connect sessions expire within eight hours.

No production secrets are committed to source control. The ecosystem API must be deployed before the new claims are active.
