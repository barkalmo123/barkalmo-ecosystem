# Barkalmo Code Studio — Product Scope

## Product principle: local-first, account-optional

Barkalmo Code Studio must open directly into a usable workspace. An account is never required to:
- launch the editor, create/open local projects, edit files, or save locally;
- use installed local language runtimes, terminal tools, and local data-analysis tools;
- configure editor appearance, keyboard behavior, extensions, and workspace preferences.

Authentication is requested only when a user chooses an account-backed capability:
- save/sync/restore a project in Barkalmo Cloud;
- connect a GitHub account for private repositories, push/pull, issues, and pull requests;
- connect third-party integrations that require OAuth or API credentials;
- use account-scoped cloud compute or AI services, if enabled.

Public repositories and local Git operations should remain usable without a Barkalmo account where the provider permits it. Secrets and OAuth tokens must never be stored in source code or exposed to the browser.

## Project and storage model

1. Local projects are the default and must remain usable offline.
2. The desktop app should use filesystem-backed project folders. Browser mode should use the File System Access API where supported and IndexedDB for browser-managed workspaces.
3. Local changes must be recoverable after restart. Autosave is configurable; explicit Save always remains available.
4. Cloud sync is opt-in, per project, and must show sync state, conflicts, and last successful sync. Never silently overwrite a newer remote revision.
5. Cloud project records are isolated by authenticated user. Do not place project files in the shared Money Market public schema.

## Language and tooling catalog

The editor should distinguish three concepts:
- **Language support:** file recognition, syntax highlighting, formatting, diagnostics, and snippets.
- **Runtime support:** an actual compiler/interpreter that can be detected, installed, and invoked.
- **Cloud execution:** isolated, resource-limited execution in a disposable sandbox. This is not the same as installing tools on the Render web/API service.

Initial language families to cover:
- General development: JavaScript, TypeScript, HTML, CSS, JSON, YAML, Markdown, Bash, PowerShell, Python, Java, C, C++, C#, Go, Rust, PHP, Ruby, Kotlin, Swift, Dart, Lua, Perl, Scala, Elixir, Haskell, and Fortran.
- Data and scientific computing: Python, R, Stata, Julia, MATLAB/Octave, SQL, and notebook formats.
- Build and query formats: SQL dialects, Dockerfile, Makefile, TOML, XML, GraphQL, and common configuration formats.

A language must not be marked runnable merely because Monaco can edit it. Each runtime pack needs a verified installer, version check, execution adapter, and tests for supported operating systems. Installation should be on-demand, user-approved, cached, and performed on the user's machine or a dedicated sandbox—not in the web frontend container.

## Data-analysis workspace

Excel is a project/data format, not a programming language. Provide a Data Analysis workspace that can:
- open CSV, TSV, XLS, and XLSX files; list workbook sheets; preview/filter/sort tabular data;
- preserve the original workbook and allow export to CSV/XLSX without silently discarding formulas or sheets;
- connect a dataset to Python (pandas/openpyxl), R (readxl/readr), and Stata (import excel/import delimited);
- run reproducible scripts against a selected dataset and show tables, logs, charts, and exported files;
- support Stata .do/.ado scripts and .dta datasets, R .R/.Rmd/.qmd scripts, and Jupyter notebooks;
- make dependencies/environment versions visible and reproducible per project.

Stata .do and .ado files are editable source files; .dta is a binary dataset and needs a real Stata-compatible reader/runtime. Excel workbook parsing must use a spreadsheet library and must not treat binary XLSX bytes as text.

## Implemented file and analysis workspace baseline

The current feature branch now includes:
- File upload for supported text/code files, CSV, TSV, and XLSX.
- A browser-native XLSX reader that reads workbook sheets and tabular cell values without a third-party spreadsheet dependency.
- Data Analysis Workbench sheet selection, quick row filtering, descriptive statistics (mean, median, population standard deviation, min/max and missing counts), Pearson correlation matrices, simple one-predictor OLS regression, quick numeric charts, filtered CSV export, and downloadable HTML analysis reports.
- Download of the active file, Markdown project export with per-file sections, and a print view for the active text file.
- Per-project URL bookmarks stored locally, with HTTP/HTTPS-only validation.

Current limits: the workbench reads XLSX values but does not edit or save workbook formulas/styles back into XLSX; legacy XLS is not supported; Stata .dta parsing and execution are not implemented; Python/R/Stata starter snippets are examples and do not run from the workbench yet. Browser statistics use the currently filtered rows; OLS is a simple one-predictor exploratory fit without inferential statistics, confidence intervals, robust errors, or multiple predictors. Large workbook memory use is bounded by browser capacity. Binary workbook data is kept locally in the project file record; cloud project API currently serializes text file content only, so binary workbook cloud sync needs a versioned binary attachment design.

## Visual Studio-style settings

Settings should be searchable and grouped into:
- Appearance: dark/light/high-contrast themes, activity bar, panels, icons, zoom.
- Editor: font family/size, line numbers, minimap, word wrap, tab size, spaces/tabs, rulers, bracket pair colorization, format on save, folding.
- Workbench: sidebar position, panel placement, startup behavior, breadcrumbs, tabs.
- Files: autosave mode/delay, encoding, line endings, exclusions, file associations.
- Terminal: default shell, profiles, font, environment variables.
- Languages: formatter, linting, snippets, language-specific settings.
- Extensions and integrations: enable/disable, permissions, provider connection status.
- Privacy and accounts: local-only mode, optional cloud sign-in, connected accounts, token revocation.

Preferences should be stored locally and work without signing in. Workspace settings may be committed to the project; user settings remain local.

## Runtime catalogue and managed execution progress

The native runtime detector now returns the full 60+ language catalogue with explicit execution-support and target metadata. The desktop Run action is gated by a verified execution adapter, and the Language Packs panel distinguishes a detected executable from a language whose adapter is actually implemented. Browser-native Python, JavaScript, TypeScript, SQLite SQL, and HTML/CSS preview continue to use browser engines. Existing desktop executor dispatches remain limited to the implemented languages in `src-tauri/src/executor.rs`; runtime detection alone does not add a compiler, installer, or execution adapter.

The API now exposes a provider-neutral authenticated runtime-job broker. It requires a separately deployed sandbox worker implementing the documented job protocol and intentionally returns 503 until `BARKALMO_EXECUTION_GATEWAY_URL` is configured. No code runs in the API process. The worker fleet, in-app package/dependency environments, signed cross-platform runtime manifests, and complete 60+ language conformance suite are still outstanding. See [Runtime Platform Architecture](RUNTIME_PLATFORM_ARCHITECTURE.md) and [Deployment](../DEPLOYMENT.md).

## Security and execution boundaries

- Never execute untrusted project code inside the API process or a normal Render web service.
- Browser execution currently supports JavaScript and transpiled TypeScript in disposable Web Workers, Python via Pyodide/WebAssembly, SQLite SQL via sql.js, and HTML/CSS previews. The desktop build prefers installed native runtimes through Tauri. Browser execution is not a secure general-purpose sandbox for hostile code; do not present it as such. No Judge0, Piston, paid runner, or API-side code execution is required.
- Keep provider secrets server-side; use scoped OAuth and least-privilege tokens.
- Treat package installation as a supply-chain boundary: show package source, version, checksum/signature where available, and ask before install.
- Avoid running user-provided shell commands with elevated privileges.
- Keep local execution separate from cloud execution and make the selected execution target obvious.

## Delivery status

The current branch has a basic Monaco editor, native runtime hooks, optional cloud account/project API, an initial local settings dialog/local project persistence, and a free browser runtime adapters for JavaScript, Python, SQLite SQL, and HTML/CSS preview (runtime behavior and browser security testing pending). The broader language catalog is an editor-recognition starting point only; it does not mean every runtime is installed or executable. Full Excel workbook analysis, Stata dataset support, GitHub OAuth/push-pull, extension marketplace, searchable settings, and additional browser language runtimes, TypeScript language services, browser stdin, secure isolated execution for untrusted code, and integration tests remain unfinished and must be tested before being advertised as complete.


## Expanded language runtime coverage

The 60+ language target matrix, current execution paths, platform limitations, and reliability acceptance criteria are tracked in [LANGUAGE_RUNTIME_MATRIX.md](LANGUAGE_RUNTIME_MATRIX.md). A language must pass runtime installation and conformance tests before it is advertised as Ready; syntax highlighting alone is not execution support.
