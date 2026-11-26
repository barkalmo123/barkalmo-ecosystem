# Code Studio Ecosystem integration

Code Studio is built as a same-origin Vite page at `/code-studio/`. It uses the shared Barkalmo Supabase Auth session and stores projects in the central Ecosystem Supabase project using the `studio_projects` table and owner-only RLS policies.

The legacy Code Studio email/password account API and its independent cloud project token are no longer used by the integrated browser workspace. The legacy API server remains archived under `source/server` for audit/reference only and must not be deployed as a separate public login service.

Cloud code execution is intentionally disabled in this integrated browser build until a separately isolated, authenticated runtime worker is configured and verified. Browser JavaScript execution and installed desktop runtimes remain available.
