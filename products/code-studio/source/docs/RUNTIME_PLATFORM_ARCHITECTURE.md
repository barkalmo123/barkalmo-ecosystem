# Barkalmo Runtime Platform Architecture

## Product requirement

A Barkalmo user must not have to install language runtimes, compilers, SDKs, package managers, or execution services separately. From the user's perspective, language setup, version selection, dependency installation, updates, and execution are managed inside Barkalmo Code Studio.

This is a managed-runtime experience, not a promise that every language can run offline or that all proprietary toolchains can be redistributed.

## Execution targets

### 1. Browser: Barkalmo Cloud Runtimes

The browser cannot safely or reliably run arbitrary native executables. Languages without a practical browser/WebAssembly runtime must run in a remote, isolated execution environment.

- The editor sends a project snapshot, selected runtime, command, and stdin to a Barkalmo execution gateway over authenticated HTTPS.
- The gateway schedules work onto disposable, per-job sandbox workers. The API web process must never execute submitted code.
- Workers use versioned runtime images, pinned dependencies, resource limits, network restrictions, non-root identities, ephemeral filesystems, and hard process/time/output limits.
- Results stream or poll back to the editor: stdout, stderr, diagnostics, exit status, timing, and generated artifacts.
- Runtime images and dependencies are provisioned and maintained by Barkalmo operators. Users do not create external Judge0/Piston accounts or supply provider keys.
- The browser editor remains usable without sign-in for local editing and browser-native runtimes. Cloud compute is account-gated initially to prevent anonymous abuse; an anonymous quota can be considered later.

### 2. Browser: WebAssembly runtimes

Use WebAssembly for suitable languages and tools (for example Python through Pyodide, SQLite, and selected interpreters/compilers that are actively maintained for WASM). Run them in disposable Web Workers with memory/time limits.

WebAssembly support is language- and package-specific. It is not a universal replacement for native operating-system toolchains, and a WASM runtime must not be labelled equivalent to a full native environment unless conformance tests prove it.

### 3. Desktop: Barkalmo-managed runtime packs

The desktop application should manage runtimes through an in-app Runtime Manager:

- Detect OS and CPU architecture, show compatible runtimes and supported versions.
- Download signed/checksummed runtime packs into a Barkalmo-owned application data directory, verify them, install atomically, run health checks, and roll back failed updates.
- Install dependencies into per-project environments/caches, not globally into the user's OS.
- Expose install, update, repair, remove, version pinning, storage usage, and offline-ready status inside Barkalmo.
- Bundle small permissively licensed runtimes when practical; download larger packs on demand from Barkalmo-controlled or trusted artifact storage.
- Do not require users to install system-wide Python, Java, GCC, Node, .NET, Rust, or package managers themselves.

Desktop local execution uses OS process isolation and bounded permissions, but native code runs with the user's account privileges. Make this security distinction visible. Strong isolation for untrusted code should use the cloud sandbox.

### 4. Android

Android is a separate capability target. Many native desktop toolchains cannot be hosted directly on Android due to OS, ABI, storage, and process restrictions. Android should use browser/WASM engines where practical and Barkalmo Cloud Runtimes for the rest. Do not advertise all desktop runtime packs as Android-compatible.

## Runtime catalogue contract

Each language/runtime entry must include:
- stable language and runtime identifiers;
- execution target(s): browser-wasm, browser-cloud, desktop-managed, android-wasm, or specialized;
- supported OS/architecture and pinned versions;
- license and redistribution constraints;
- artifact manifest, SHA-256 checksum and signature verification details;
- dependency/package manager configuration;
- compile/run commands and project layout rules;
- stdin/stdout/stderr, exit code, timeout, memory and output capabilities;
- conformance-test status and known limitations.

The Run action is enabled only when at least one compatible target is healthy. The UI must distinguish editor syntax support, preview support, installed/available runtime, and verified execution support.

## Cloud infrastructure boundary

The existing Render Free Node API is an account/project API, not a code-execution host. It must not run user programs or install compilers. A production cloud execution pool requires separate sandbox-capable compute with per-job isolation and capacity controls. This infrastructure may have a cost; free Render web hosting does not provide a free, safe, universal compiler fleet.

The cloud gateway should speak a Barkalmo-owned provider-neutral job protocol. Judge0 or another execution engine may be used behind that gateway as an implementation detail, but end users must not need to create accounts with it, manage its API keys, or know which vendor is used. Self-hosted workers are another option where the infrastructure supports strong isolation.

## Dependency installation

Users choose packages inside Barkalmo. The Runtime Manager resolves versions, displays the package source and changes, installs into an isolated project environment/cache, and records a lockfile. Require confirmation before executing install scripts or adding packages. Never install dependencies into the Render API container.

## Acceptance criteria

A language is marked **Ready** only after automated tests verify:
1. Runtime installation/download and checksum/signature validation on the target platform.
2. Version detection and repair after a deliberately corrupted installation.
3. Hello World, Unicode, stdin, stdout/stderr, exit status, and compile/runtime errors.
4. Multi-file project builds and dependency restoration.
5. Timeout, memory, output, cancellation, and process cleanup behavior.
6. Offline execution after successful runtime and dependency caching, where licensing permits.
7. A documented compatibility matrix for browser, Windows, macOS, Linux, and Android.

No software platform can guarantee that arbitrary user code executes without errors. Barkalmo's guarantee is that it manages the toolchain, verifies supported configurations, clearly diagnoses failures, and never reports an unavailable runtime as ready.

## Delivery sequence

1. Define the provider-neutral runtime catalogue and job protocol.
2. Build the in-app Runtime Manager and signed runtime-pack installer for desktop.
3. Complete browser WebAssembly adapters and add the cloud execution gateway contract.
4. Provision isolated cloud workers and connect the browser editor to them.
5. Add multi-file projects, dependency manifests, stdin, cancellation, job reconnect, and artifacts.
6. Expand the language matrix in tested batches; add specialized licensed engines only where redistribution and hosting rights are clear.
7. Add platform-specific CI conformance suites and publish only verified language/platform combinations.
