# Barkalmo Code Studio

Barkalmo Code Studio is a cross-platform code editor built with React, Monaco Editor, Vite, and Tauri 2. The same frontend can run in a browser or inside the native desktop/mobile shell.

## Current features

- Monaco-based editor with syntax highlighting and a multi-file explorer.
- Open a local folder in supported browsers and save edits back when the File System Access API is available.
- Native Tauri runtime detection, language-pack installation, and local execution for the runtimes implemented by the desktop backend.
- Local-first project workspace with device-local project persistence.
- Optional cloud account registration/sign-in and manual project save/load with per-user project isolation and revision conflict detection.
- Initial editor preferences for theme, font, minimap, word wrap, tab size, and local autosave.
- Editor file recognition for additional languages including Stata scripts, SQL, Julia, MATLAB, shell, and PowerShell.
- In-studio Data Analysis Workbench for CSV/TSV and `.xlsx` workbooks, including sheet selection, row filtering, descriptive statistics (mean, median, population standard deviation, min/max and missing counts), Pearson correlation matrices, simple one-predictor OLS regression, quick numeric charts, filtered CSV export, and downloadable HTML analysis reports.
- Project file upload for text/code and arbitrary binary attachments, active-file download, Markdown project export, print view, and per-project URL bookmarks.
- Ecosystem-embedded browser frontend served from `/digital/code-studio/`; managed execution requests use the same-origin Ecosystem API and its existing shared runtime worker. The browser no longer calls a Code Studio-specific Render API hostname.
- Project persistence currently uses the central-auth RLS-protected `public.studio_projects` table in the shared Ecosystem Supabase project. The `barkalmo_studio` schema also contains legacy local-user/project tables; do not switch the active client data model to those tables without a tested central-account migration.
- Free browser execution for JavaScript and TypeScript (Web Workers), Python (Pyodide/WebAssembly), SQLite SQL (sql.js), and HTML/CSS live previews; desktop builds continue to use installed native runtimes when available. The isolated cloud worker supports WASI-based C, C++, Go, Rust, and WAT. C/C++ support multi-file projects; Go supports multiple root-level source files; Rust supports nested `.rs` module paths. Go and Rust use the worker's managed compilers and do not download third-party dependencies.

Cloud C/C++ builds accept up to 100 relative project files and 2 MiB of additional file content; only source and header files are compiled, and project paths are validated independently by the worker. Cloud project sync is currently manual. Automatic background/offline sync, full Git push/pull, additional browser runtimes, Advanced Excel formula recalculation and workbook editing, legacy `.xls` support, full Stata `.dta` support, and verified language runtime packs are still in development. The current workbench reads `.xlsx` sheets and exports filtered data as CSV; it does not write changes back into the original workbook. Statistics and simple OLS regression run locally in the browser; regression currently has no p-values, confidence intervals, robust standard errors, or multi-predictor models. The native runtime detector now inventories 65 language/tool entries and reports whether a desktop execution adapter exists; this catalogue is not a claim that all entries have installable or runnable engines.


The target runtime experience is managed entirely inside Barkalmo: browser execution uses WebAssembly where suitable and Barkalmo-managed isolated cloud workers for native toolchains; desktop uses Barkalmo-managed, verified runtime packs installed from the in-app Runtime Manager. Users should not need to install language runtimes or compilers separately. See [Runtime Platform Architecture](docs/RUNTIME_PLATFORM_ARCHITECTURE.md) and the [managed runtime pack security policy](docs/RUNTIME_PACK_SECURITY.md) with its [platform pack manifest](runtime-packs/manifest.json). This is a target architecture, not a claim that all 60+ languages are already available; each language/platform combination remains gated on implementation and conformance tests.

## Development

Requirements: Node.js 22, npm, and (for native desktop builds) Rust stable plus the Tauri system prerequisites for your operating system.

```bash
npm ci
npm run dev
```

Build the web frontend:

```bash
npm run build
```

Run the native desktop app:

```bash
npm run tauri dev
```

Build Windows installers from Windows:

```bash
npm run tauri build
```

The Windows build workflow uploads NSIS `.exe` and MSI `.msi` installers as GitHub Actions artifacts.

## Android

The Android target is built using Tauri's Android CLI. Install Android Studio, a supported JDK, Android SDK Platform/Build Tools, NDK, and Rust Android targets. Then run:

```bash
npm run tauri android init
npm run tauri android dev
npm run tauri android build
```

The GitHub Actions workflow also has an Android build job. See [DEPLOYMENT.md](DEPLOYMENT.md) for how to run it and retrieve the APK artifact. Android publishing requires signing configuration and a Play Console account.

## Ecosystem deployment

The canonical browser entry point is the first-party Ecosystem route `/digital/code-studio/`. The root Vite build compiles the checked-in React/Monaco source into the Ecosystem static output. Cloud execution is submitted to the root Ecosystem API at `/api/code-studio/runtime/jobs`, which forwards authenticated jobs to the existing shared runtime worker. No Code Studio-specific Render frontend/API service is required by this embedded browser path.

The former standalone `server.mjs` is not the embedded runtime and must not be used to provision a separate Code Studio Render service. Its legacy AI Engine and Render control-plane integrations are not part of the first-party browser flow. Any AI features still needed in Studio must be routed through the Ecosystem's shared AI adapter; any execution must use the existing runtime worker through the central API.

Project data remains in the same Ecosystem Supabase project. Browser-side project operations use the central-auth RLS-protected `public.studio_projects` table; keep its owner scoping and do not migrate it to the legacy `barkalmo_studio.projects` local-user model without an explicit identity/data migration and tests.

## Cloud deployment

The Render Blueprint provisions a Free static site and a Free Node API. The API uses the existing Supabase project and the private `barkalmo_studio` schema; it does not modify Money Market's existing `public` tables.

See [DEPLOYMENT.md](DEPLOYMENT.md) for required environment variables, Supabase connection setup, free-tier limitations, and current integration gaps. See [docs/LANGUAGE_RUNTIME_MATRIX.md](docs/LANGUAGE_RUNTIME_MATRIX.md) for the 60+ language target matrix, current execution status, and runtime verification requirements. The expanded catalogue is an editor-coverage milestone, not a claim that all 60+ languages already execute; unimplemented engines are visibly marked as planned and Run is blocked for those entries. See [docs/PRODUCT_SCOPE.md](docs/PRODUCT_SCOPE.md) for the local-first account model, language/runtime requirements, Excel/Stata/R/Python workflows, settings scope, and execution security boundaries. Never commit database credentials, JWT secrets, or AI provider keys.

## Important limitations

This is an active development project, not yet a production-certified IDE. Native execution is limited to the runtimes implemented and installed by the desktop backend. The browser version executes JavaScript, TypeScript, Python, SQLite SQL, and HTML/CSS previews in the browser; first use of Python and SQL downloads their open-source WebAssembly runtimes from public CDNs and therefore requires internet access. Desktop native execution is currently limited to the implemented executor adapters and compatible toolchains; the runtime catalogue does not yet provide managed packs for every language or operating system. An authenticated cloud job broker is connected to a dedicated isolated Render worker. Cloud execution coverage remains limited to the languages listed in the runtime matrix and worker health response. Browser execution is not a secure general-purpose operating-system sandbox and must not be used to run untrusted code. Review the open pull request and run the native build workflows before creating a release.


### Cloud execution support

The isolated Render worker currently advertises C, C++, Go, Rust, and WebAssembly Text (WAT). C, C++, Go, and Rust are compiled to WASI Preview 1 modules and executed by Wasmtime with bounded fuel, memory, input, output, and project size. C/C++ support multi-file source/header projects; Go supports multiple root-level `.go` files, and Rust supports nested `.rs` module paths. Neither Go nor Rust cloud builds download third-party dependencies. The 60+ language catalogue is not a claim of 60+ cloud compilers: each additional language requires a tested adapter or a browser/desktop runtime. Languages requiring licensed products, external database servers, specialist hardware, or proprietary SDKs remain explicitly gated until configured.
