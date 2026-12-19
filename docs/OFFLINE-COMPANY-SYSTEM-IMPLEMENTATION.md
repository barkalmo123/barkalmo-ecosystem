# Barkalmo Offline Company System — implementation plan

## Product intent

A secure offline-first company operations workspace connected to the entire Barkalmo ecosystem. It must remain a distinct product with controlled interfaces to shared services, not a monolithic rewrite or duplicate HR store.

## Existing ecosystem contracts to reuse

- Central Barkalmo account, Supabase Auth PKCE and server-verified identity.
- Ecosystem API gateway, product SSO, role/capability resolution and department scoping.
- Dedicated Barkalmo HR API and HR Supabase project as the authoritative source for employee and organizational records.
- Shared audit/security service and append-only audit trail.
- Shared notification outbox and configured Resend delivery.
- Existing account administration, organization, employee, department, team operations and employee self-service foundations.
- Existing product registry and private module routing.

No browser connection to Supabase is permitted. The browser must call the authenticated ecosystem API. HR repositories must use only the dedicated HR connection; the ecosystem database is not an HR fallback.

## Release phases

### Phase 0 — accepted boundary and inventory

- Record the product/data boundary in ADR-0024.
- Inventory existing gateway, SSO, HR adapters, RBAC, audit and notification contracts before wiring the module.
- Keep the catalogue status as planned until a runnable module foundation and tests exist.

### Phase 1 — private installable shell

- Add a private first-party route at /digital/offline-company/.
- Build a responsive application shell with an installable web app manifest, service worker, offline status, cache status and clear offline/online mode indicators.
- Reuse the ecosystem account session and server-side authorization; never implement a parallel login.
- Add a device-scoped, versioned IndexedDB cache with explicit allowlist and size/expiry controls.
- Cache only non-sensitive, published reference material. Initial cache is read-only.
- Do not cache employee personal records, compensation, payroll, payslips, documents, attendance, leave, disciplinary, financial, payment, account or security data.
- On sign-out, account switch, device revocation, cache schema change or expiry, purge the relevant local cache.
- Do not queue or replay writes in Phase 1.

### Phase 2 — authenticated read-only ecosystem integrations

- Read the minimum required non-sensitive company reference data from approved API endpoints.
- Use server-verified account identity, permission and department scope for every request.
- Integrate HR only through its dedicated API; the HR database remains authoritative.
- Add safe read-only views for published company policies, procedures, approved department reference material and operational notices, only where their classification permits offline access.
- Add freshness timestamps, source/version metadata and stale-data warnings.

### Phase 3 — governed synchronization

- Design a sync protocol only after Phase 1 and Phase 2 security review.
- Every future command must be explicitly allowlisted, scoped, versioned, idempotent, expiring and audited.
- Server rechecks user status, device status, role, department scope and current policy when processing a command.
- Conflicts must be surfaced for review; never silently last-write-wins authoritative HR data.
- Do not enable offline writes to HR records, attendance, leave, payroll, finance, payments or employee lifecycle without a separate approved design and explicit authorization.

### Phase 4 — platform clients and release

- PWA install and device compatibility tests first.
- Evaluate Android, Windows, macOS and Linux packaged clients after the web workflow and sync contract pass.
- Keep package versions aligned with web releases; provide correct platform downloads only after signed build artifacts and update channels exist.
- Production release requires security review, offline/online transition tests, account/device revocation tests, data-purge tests, API authorization tests, accessibility checks, backup/rollback plan and verified deployment.

## Initial acceptance criteria

- Unauthorized accounts receive no module content or API data.
- Offline mode exposes only previously synchronized allowlisted non-sensitive reference content.
- No sensitive HR, financial, account or security data is written to browser caches or service-worker caches.
- No access token, database URL, service-role key or provider secret is stored in IndexedDB, Cache Storage, localStorage or a service-worker cache.
- Account sign-out and account switch purge account-scoped data.
- Cache expiry and policy revocation are enforced.
- Online API requests use central identity and server-verified permissions.
- HR information comes only from the dedicated HR API and database.
- Offline mode is visibly read-only; no hidden write queue exists.
- Tests cover service-worker cache policy, allowlist enforcement, account isolation, expiry, purge and online authorization.

## Explicitly out of scope for the first release

- Offline payroll, payslips, compensation, finance, payment initiation or payment reconciliation.
- Offline employee document storage, private contact details or identity records.
- Offline attendance, leave, disciplinary or employee lifecycle changes.
- Direct browser-to-Supabase access.
- Connection to the experimental Barkalmo Database project.
- Unreviewed background writes or automatic conflict resolution.
- Claims of production readiness before verified deployment and acceptance testing.


### Phase 5 — Superadmin-controlled distribution and device authorization

The installable product must not be publicly downloadable as an unrestricted company client. Distribution, activation and device lifecycle are controlled from the existing Superadmin control centre.

#### Superadmin release library

- Add an Offline Company distribution area to the existing Superadmin dashboard.
- Show only published, signed release artifacts with platform, architecture, version, release notes, SHA-256 checksum, signing identity and publication status.
- Support platform-specific installers only after reproducible build and signing pipelines exist (Windows, macOS, Linux and Android where supported). The PWA remains the web option.
- Downloads must be delivered through an authenticated, short-lived, Superadmin-authorized download endpoint. Do not expose private object-storage URLs, signing keys or build secrets.
- Only Superadmins with the explicit distribution capability may publish, revoke or distribute installers. All actions are audited.
- A device installation package must be tied to a release version and must verify its signature before installation or update. Never distribute an unsigned or unverified package as production-ready.

#### Per-installation identity and encryption

- On first run, generate a cryptographically random device key pair and installation identifier locally. Never derive a device key from the user's password.
- Protect private key material using the operating system secure credential/key store (Windows DPAPI/Windows Credential Manager, macOS Keychain, Linux Secret Service where available, Android Keystore). If secure storage is unavailable, fail closed for protected offline data rather than silently storing a plaintext key.
- Use authenticated encryption (AES-256-GCM or an equivalent reviewed platform primitive) for permitted local data; use a unique nonce per encryption operation and versioned key metadata.
- Keep user authentication separate from device identity. The user signs in with the central Barkalmo account; do not create a second local password database or store reusable passwords.
- Local username/password prompts, if required by a desktop platform, must unlock the device's protected key store only; they must never bypass central account authentication or Superadmin device approval.

#### Device enrollment and approval lifecycle

- First launch creates an enrollment request containing the public device key, installation ID, release ID, platform/architecture and a human-readable device label. Do not send private keys, passwords or sensitive local records.
- The server binds the request to the authenticated central account and records device state as `pending_approval`. The client remains in a restricted enrollment screen until approval.
- The Superadmin dashboard lists pending devices with account, requested platform, device label, release version, request time and audit history. Superadmin can approve, reject, suspend, revoke or require re-enrollment.
- Approval issues a revocable, device-bound credential/certificate. The server stores only public key and credential metadata; the client stores its private key only in secure platform storage.
- Every protected API request and every sync batch must validate central user status, current role/capability, device credential, device status, release policy and request signature. A previously approved device must not retain access after revocation.
- Offline use is limited to the approved public-reference cache. Because revocation cannot be learned while disconnected, show the last successful authorization time and enforce a configurable offline authorization lease; once expired, lock protected offline content until online revalidation.
- Sign-out, account switching, device removal, key compromise or revocation must clear account-scoped keys and caches according to the approved data-retention policy. Preserve queued work for explicit recovery/export where policy permits; never silently discard it.

#### Installer and device administration acceptance criteria

- A non-Superadmin cannot view the release library, obtain installer download URLs, publish releases or approve devices.
- A newly installed client cannot enter operational mode before server-confirmed Superadmin approval.
- Approval is bound to one installation key and cannot be copied to another device.
- Reinstalling, resetting secure storage or changing the device key requires a new enrollment and approval.
- Revoked/suspended devices cannot authenticate, download protected data or submit queued operations.
- Tampered/unsigned packages and invalid device signatures are rejected.
- Encryption keys and passwords never appear in logs, analytics, IndexedDB, localStorage, Cache Storage, installer metadata or API responses.
- Release publishing, device approval, rejection, suspension, revocation and re-enrollment emit immutable audit events.
- Windows/macOS/Linux/Android installers are not marked available until signed build artifacts and platform-specific secure-storage tests pass.

#### Delivery order and current implementation status

1. Inspect and reuse the existing Superadmin dashboard authorization and audit conventions.
2. Define the server-side release registry and device registry against an explicitly approved persistent database; do not assume the ecosystem database is the HR database.
3. Add authenticated enrollment, approval, device challenge/signature verification and revocation APIs.
4. Add the Superadmin release and device-management screens.
5. Add platform packaging, signing, checksum publication and authenticated download delivery.
6. Integrate encrypted storage and device approval into each client.
7. Add security/integration tests before enabling installer publication or device activation.

The current PR foundation is still a PWA shell and local reference-cache/queue foundation. It does not yet implement installer distribution, per-device encryption, enrollment, approval or device revocation. Those controls must be completed before the system is presented as an installable operational client.

### Device registry service foundation (implemented; persistence/API pending)

- Added `src/offline-company/device-registry-service.js` as an injected-repository service for enrollment, user's own device listing, pending-device listing, Superadmin decisions and credential rotation.
- Enrollment requires a verified actor plus `offline-company:device:enroll`; device public keys are parsed and restricted to Ed25519. The service records a server-generated installation ID and a public-key fingerprint. New devices are always `pending_approval`.
- Administrative listing, decisions and credential rotation require `offline-company:devices:manage`; self-listing requires `offline-company:device:self:read`.
- Approval credentials are random, returned only in the approval response, and passed to persistence as a SHA-256 hash. Rejected/suspended/revoked states are represented explicitly.
- Added unit-level contract tests in `test/offline-company-device-registry.test.js` for pending enrollment, invalid keys, capability denial, approval credential handling and revoked-device rotation denial.

**Current integration status:** a PostgreSQL repository and central identity-schema migration have now been added to this branch. The repository uses transactions, locks device rows during decisions, enforces explicit state transitions, stores only credential hashes, scopes user device listings by account, and appends device security events. The migration is not yet applied to the live database. The repository is now wired into the central API adapter and five authenticated gateway routes: device enrollment, own-device listing, pending-device listing, Superadmin decision, and Superadmin credential rotation. Each route has explicit capability requirements, and the HTTP dispatcher returns one-time credentials only in approval/rotation responses. The Superadmin dashboard UI is still pending. Challenge-signature middleware, installer artifacts and secure-key-store clients are also still pending. A fresh server challenge signed by the registered Ed25519 private key remains mandatory before protected device access; the opaque credential alone is not sufficient proof of device possession. The service deliberately requires an injected persistent repository; its test fixture uses an in-memory fake only for unit tests. Before wiring routes, implement a transactional repository in the central identity/security database (the existing platform identity database, not the dedicated HR database), with unique installation IDs, hashed credentials, allowed state transitions and append-only audit events. Device authentication must additionally verify a fresh server challenge signed by the registered Ed25519 private key; a bearer credential alone is not sufficient proof of device possession.


### Device proof-of-possession API (implemented in PR foundation; validation pending)

- Added a central-identity challenge table. Only a SHA-256 challenge hash is persisted; the raw challenge is returned once and expires after two minutes.
- Added challenge issuance requiring the signed-in central Barkalmo account, an approved device bound to that same account, and its one-time-issued device credential.
- Added Ed25519 signature verification against the public key registered during enrollment.
- Challenge consumption is atomic and single-use; expired, reused, suspended, revoked or account-mismatched devices cannot complete verification.
- The challenge/verification endpoints require central account authentication and the `offline-company:access` capability.
- Added unit-contract coverage for successful proof, replay rejection and invalid credentials. These tests have been authored but have not yet been executed in CI.
- Successful proof is audited and updates the device last-seen timestamp only while the device remains approved. It currently returns a verification result only. A short-lived device session/token, middleware for protecting subsequent device API calls, secure OS key-store clients, and configurable offline authorization leases remain future work. This is not yet a complete device-authentication session or production-ready installer system.
