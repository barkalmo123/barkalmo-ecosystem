# Code Studio Ecosystem integration

Code Studio is served inside the Barkalmo Ecosystem at `/code-studio/` and uses the central Barkalmo Supabase Auth session. The browser entry point imports the shared `src/auth/supabase-browser.js` client; the workspace observes `window.barkalmoAuth` for session state and sends unauthenticated users to the central `/account.html` sign-in flow with a return path to Code Studio.

Cloud projects use the central Ecosystem Supabase project and the `studio_projects` table. Project reads and writes require the current central user, set `owner_id` from the verified user on creation, and rely on owner-only RLS policies. No independent Code Studio email/password account or separate cloud-project token is used by the integrated browser workspace.

Managed cloud execution is routed through the same-origin `/api/code-studio/runtime/jobs` API. The API verifies the central account identity and forwards jobs to the separately isolated execution worker using server-side credentials. The browser never receives the worker credential. Only languages explicitly accepted by the runtime API are available for managed cloud execution; other supported editor languages use their configured browser or native execution paths.

The legacy API server remains archived under `source/server` for audit/reference only and must not be deployed as a separate public login service.
