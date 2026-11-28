# Deployment and free-tier notes

## Render resources

The Render Blueprint provisions only:
- `barkalmo-code-studio-api`: Node web service on the Render Free plan
- `barkalmo-code-studio-web`: free static site

It intentionally does not provision Render Postgres. Render Free Postgres expires after 30 days, so it is not suitable as the only long-term store for user accounts or project files.

## Shared Supabase database

Barkalmo Code Studio uses the existing Supabase project **money market**:
- Project ref: `fzprvscfcsvfakbwjavm`
- Region: `eu-west-1`
- Private application schema: `barkalmo_studio`

The Money Market app's existing `public` schema is left intact. Barkalmo tables live only in `barkalmo_studio.users` and `barkalmo_studio.projects`. The schema is not exposed to the public Data API, and its tables have RLS enabled with no public/authenticated grants. Do not move Barkalmo tables into the Money Market `public` schema.

The schema has been provisioned and verified in Supabase. Configure the API service's `DATABASE_URL` in Render using the connection string from Supabase Dashboard > money market > Connect. Use the transaction pooler connection string for hosted services and enable TLS. Keep the password private; never commit it to Git or paste it into source files.

The API code now uses schema-qualified SQL for every account and project query and checks that the two Barkalmo tables exist at startup. It no longer attempts to create tables in the default `public` schema.

## Barkalmo cloud runtime gateway

The API includes an authenticated, provider-neutral job broker at `/api/runtime/jobs`. It does not execute code itself. To enable browser execution for languages that need native compilers, provision a separate sandbox worker service implementing this contract:

- `POST /v1/jobs` accepts `language`, `source`, optional `filename`, `stdin`, `files`, `owner_id`, and server-supplied resource `limits`; it returns a string `job_id` and optional `status`.
- `GET /v1/jobs/{job_id}` returns `status`, `stdout`, `stderr`, `compile_output`, optional integer `exit_code`, numeric `time_ms` / `memory_kb`, and optional `artifacts`.
- Worker jobs must run in disposable, non-root sandboxes with no network by default, CPU/memory/wall-time/output limits, ephemeral storage, process-tree cleanup, and strict job ownership. Never execute submitted code inside the Barkalmo API service or Render web process.
- Configure `BARKALMO_EXECUTION_GATEWAY_URL` (HTTPS endpoint) and optional `BARKALMO_EXECUTION_GATEWAY_TOKEN` on the Render API service. Keep the token private. The API currently returns HTTP 503 when no gateway is configured.

**The gateway adapter is implemented; the worker fleet is not provisioned or end-to-end tested.** This repository's Render Free web service is not the sandbox worker fleet and cannot safely run arbitrary user programs. Do not set this URL to an arbitrary public code-runner endpoint. A provider such as Judge0 may be used behind a controlled gateway, but users must not need their own Judge0 accounts or API keys.

## Optional AI configuration

Barkalmo AI is disabled until `AI_PROVIDER_API_KEY` is added to the API service's Render environment. Add the key only in Render's Environment settings. It is never stored in the frontend or GitHub repository.

## Free-tier behavior

- Render Free web services sleep after 15 minutes without inbound traffic and may take about a minute to wake.
- Free web services have ephemeral local filesystems. Do not store user projects, SQLite databases, or uploads on the service filesystem.
- Render Free Postgres expires after 30 days and has no backups.
- Supabase Free projects can pause after inactivity and have resource quotas. Check the Supabase dashboard for current usage and backup options.
- Free resources are for testing and hobby use; they do not provide production uptime guarantees.

## Current integration status

The editor includes a Cloud panel for account registration/sign-in and manual project save/load. The API also supports project listing and revision conflict checks. The browser workspace authenticates through the shared Barkalmo Supabase session, and cloud project records are scoped to the signed-in owner by the dedicated `barkalmo_studio` schema and RLS. This is manual sync, not an automatic offline queue or background sync. Email verification and password reset are not implemented yet.

AI chat is integrated with the shared Barkalmo AI Engine through the Ecosystem API at `/api/ai/chat`. The editor sends `product: "code-studio"`, requires an authenticated central Barkalmo session and explicit per-request consent, and does not expose provider credentials. The server checks the `ai.code-assistance` pricing configuration and fails closed if pricing is unset or a paid checkout flow is not connected. The active file is not sent automatically; users must describe or paste only the code they intend to share. The browser deployment cannot run native Tauri commands. In the browser, JavaScript runs in a disposable Web Worker, TypeScript is transpiled and executed in a Web Worker, Python runs through Pyodide/WebAssembly, SQL uses an in-memory SQLite engine, and HTML/CSS can be previewed in a browser tab. The first Python/SQL run downloads runtime assets from public CDNs and requires internet access. Desktop builds use implemented native executor adapters and Barkalmo runtime packs where available. The runtime catalogue currently inventories 65 language/tool entries, but many still need managed installers and execution adapters; Java, C/C++, C#, Go, Rust, R, and others need a compatible native toolchain before native execution works. The provider-neutral cloud job broker is implemented, but no isolated worker fleet is provisioned; it returns 503 until a trusted gateway is configured. Browser execution is not a secure general-purpose sandbox for untrusted code.

## Native Windows and Android builds

The GitHub Actions workflow `.github/workflows/native-builds.yml` builds Windows installers on pull requests and on manual/tag builds. It uploads the NSIS `.exe` and MSI `.msi` installers as workflow artifacts.

To compile the Barkalmo app for Android, open GitHub > Actions > **Native desktop and Android builds** > **Run workflow**. The Android job installs the JDK, Android SDK, NDK, and Rust Android targets, initializes the Tauri Android project, and builds an ARM64 APK. The APK (and any generated AAB) is uploaded as a workflow artifact for 14 days.

The Android job is manual or tag-triggered to avoid using CI minutes on every web change. The generated Android project is created in `src-tauri/gen/android` during CI and is not required to be committed.

These workflows compile the Barkalmo Code Studio application itself; they do not yet provide a universal Android SDK/NDK toolchain for compiling arbitrary Android projects inside the IDE. Windows installers are unsigned until a Windows code-signing certificate is configured, and Play Store publishing requires a separately configured Android signing key.


## Ecosystem integration

The ecosystem publishes the Code Studio entry at `/code-studio/` and includes it as a build entry. The independent product remains in `products/code-studio/source`; it is not merged into the ecosystem API or database. Shared account authentication is provided by the central Barkalmo auth bootstrap. AI requests use the shared AI Engine through the Ecosystem API with the `code-studio` product scope. Keep execution isolated: never execute submitted code in the Ecosystem API process. The runtime worker/gateway must remain a separate, authenticated sandbox service with strict resource and ownership controls.
