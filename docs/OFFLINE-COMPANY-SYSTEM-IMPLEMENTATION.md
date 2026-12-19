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


### Mandatory first-launch activation and persistent device identity

The installation must open into a **locked activation screen**, not the company workspace. No dashboard, cached company content, operational route, sync function or module navigation is available until activation and device authorization have completed.

#### First launch sequence

1. The installer initializes a unique installation identity for that physical device. It generates a fresh asymmetric key pair locally using the platform's hardware-backed keystore where available (TPM, Secure Enclave, Android Keystore/StrongBox, or supported Linux secure store). The private key is non-exportable wherever supported; only the public key is submitted.
2. The user must enter a one-time activation key supplied through the Superadmin-controlled release/device process. This is an activation credential, not a reusable account password. It is validated server-side over TLS, rate-limited, bound to the intended release/device enrollment, and consumed once. It must never be embedded in the installer, logged, or stored in plaintext.
3. The user signs in with the central Barkalmo account. The client submits its public key and installation metadata and proves possession by signing a fresh server challenge.
4. The device remains locked in pending_approval until Superadmin approval. A valid activation key alone does not bypass approval.
5. Following approval, the client completes a fresh proof-of-possession exchange and receives only a short-lived device session. Only then may it open the authorized workspace.
6. If activation, account authentication, key generation, signature verification, approval, session validation or policy checks fail, the application remains locked and displays a safe recovery/support path. No fallback mode may bypass these checks.

#### Unique key per device

- Each physical device/installation receives its own independently generated key pair; never clone keys across installers, users, backups or devices.
- The private key must not be derived from a shared activation key, username, password, serial number or device identifier.
- Bind the server-side device record to the public-key fingerprint, central account, installation identity, release and platform. A copied activation code cannot authorize a different public key after first use.
- Encrypt permitted local data with a separate per-device data-encryption key protected by the device keystore. Rotate/wrap data keys as required by the platform; never reuse encryption nonces.
- Device keys authenticate the device; central account credentials authenticate the person. Neither credential substitutes for the other.

#### Uninstall, reinstall and device continuity

The product should preserve device identity across ordinary app updates and, where the operating system securely supports it, app removal/reinstallation. This must use a hardware-backed, device-bound identity or platform-supported persistent credential store; never export the private key into a file, shared storage, browser storage or installer.

**Platform limitation:** no cross-platform guarantee can be made that an application private key survives uninstall. Android may delete app-owned Android Keystore keys when the app is uninstalled; some platforms also remove app-scoped secrets. Therefore:
- If the original hardware-backed key remains available after reinstall, the client may prove possession and resume the existing approved device record after fresh server validation.
- If the operating system deletes or invalidates that key, the old private key cannot safely be reconstructed. The client must generate a new key and enter recovery/re-enrollment; Superadmin must approve the replacement key before access resumes.
- The server must revoke or supersede the lost-key credential and retain an auditable link to the previous device record. The old credential must never be reactivated merely because the same device label or hardware identifier is presented.
- Backups must not copy private keys to another device. Device replacement, secure-store reset, key compromise or unsupported persistence requires explicit recovery and approval.

Acceptance tests must cover clean installation locked state, activation-key single use, per-device key uniqueness, invalid/wrong-device key rejection, key persistence where supported, uninstall/reinstall behavior per OS, secure-store loss recovery, and the fact that no operational screen or cached company content appears before authorization.


### One-time activation key service foundation (implemented in PR; validation pending)

- Added a central identity-schema activation-key table in migration `20261220120000_offline_company_activation_keys.sql`. It stores only SHA-256 hashes, binds each key to one Barkalmo account and release, supports an optional platform restriction, and records expiry, consumption and revocation state.
- Added Superadmin-only issuance through `POST /api/admin/offline-company/activation-keys`. The service generates a high-entropy random key, displays it only in the issuance response, and accepts expiry windows from 1 to 168 hours.
- Device enrollment now requires the one-time activation key. The server hashes the submitted key and atomically consumes it while inserting the pending device record in the same PostgreSQL transaction. A failed insert rolls back consumption; replay, expiry, account mismatch, release mismatch, platform mismatch and revoked keys are rejected.
- A successful activation creates only a pending device. It does not approve the device or unlock the application; Superadmin approval and signed device proof remain required.
- Added unit-contract cases for single use and release/platform binding. The tests are authored but have not been executed in CI. Migration is not applied to the live database.
- Remaining before production: implement attempt throttling/rate limits, Superadmin UI for issuing and securely handing off keys, first-launch locked activation screen, secure OS keystore clients, short-lived device sessions, integration tests against PostgreSQL, and a security review. The activation key must be delivered through a secure channel and must not be embedded in installers or logged.


### Connectivity and offline authorization policy

- Downloading and installing a signed installer does not require an internet connection. First launch activation does.
- First activation requires an online central Barkalmo sign-in, a valid one-time activation key, server registration, and Superadmin approval. No operational workspace, cached company data, or synchronization is available before authorization.
- After approval, the server must issue a cryptographically signed, device-bound offline authorization lease. The lease is verified locally and stored with the device's protected keystore material; it is not a reusable bearer token.
- While the lease is valid, the installed client may use its explicitly permitted offline features without internet. The offline feature set and data cache are governed by the account's permissions and Superadmin policy.
- On reconnection, the client must check device state, account permissions, release policy and lease renewal before syncing. Revoked or suspended devices must stop future sync and clear protected cached material as policy requires.
- Offline revocation has an unavoidable delay: a disconnected device cannot learn about a server-side revocation until it reconnects. Therefore the offline lease must have a Superadmin-configurable maximum lifetime and the application must lock protected features when it expires. A revoked device is denied immediately on its next online check.
- Installation is therefore one-time-online for activation, then offline-capable during a valid lease; periodic reconnection is required for renewal and synchronization. The actual lease issuance/verification and offline enforcement are not implemented yet.

## Signed offline authorization lease foundation

The new `src/offline-company/offline-authorization-lease.js` module provides an Ed25519 compact-JWS lease issuer and a client-side verification function. Leases bind account, device UUID, device public-key fingerprint, release, policy version, expiry and an explicit allowlist of offline capabilities. Issuance rejects devices that are not approved, account/release mismatches, and capabilities outside the offline allowlist. The configured policy caps the requested lease lifetime (maximum 30 days); verification checks the signature against a key-ID-indexed trusted public-key set, issuer, audience, time window and expected device bindings.

This is a tested service foundation only, not yet active in the application request path. The API still needs a managed signing-key provider and key rotation/verification-key distribution, persistent Superadmin lease policy, a proof-of-possession-gated issuance/renewal route, and client enforcement before any workspace/cache access. No signing secret or private key is committed, and no environment variable has been assumed. Until those integrations and tests are complete, the app must not treat a device as offline-authorized and no installer should be released.

## Proof-gated lease endpoint foundation

Added authenticated `POST /api/offline-company/devices/lease`. It requires the existing `offline-company:access` capability and a fresh, single-use server challenge signed by the device's registered Ed25519 key. The service re-reads the device after proof verification and refuses lease issuance if it is no longer approved or no lease signer is configured. The route is dispatched through the existing central API gateway.

**Important integration boundary:** the route is deliberately fail-closed until the platform injects a managed Ed25519 signing-key provider and a persistent Superadmin lease-policy provider into the device service. No private signing key is embedded in source, no fixed lease duration is silently assumed, and this endpoint must return an unavailable response rather than issue a lease while those providers are absent. Unit tests now cover proof-gated issuance and the fail-closed case. Client-side lease verification/enforcement and online renewal/sync remain outstanding.

### Persistent Superadmin lease policy and server signing-key integration (implemented; migration pending)

- Added a singleton policy record in the central identity/security database. Its maximum offline lease lifetime defaults to 24 hours and is constrained to 5 minutes–30 days. Each update increments an optimistic policy version and appends an account security event.
- The policy endpoint uses the existing non-assignable `offline-company:devices:manage` Superadmin capability: `GET/PUT /api/admin/offline-company/lease-policy`. Updates require the current policy version, preventing stale admin screens from overwriting a newer policy.
- The API adapter now reads the signing private key from the platform-managed `BARKALMO_OFFLINE_COMPANY_LEASE_SIGNING_PRIVATE_KEY` secret and requires `BARKALMO_OFFLINE_COMPANY_LEASE_SIGNING_KEY_ID`. The public key is derived at startup; no key material is committed. If signing configuration is absent, lease issuance remains fail-closed. If only part of the configuration is present, startup fails rather than silently running with a partial signer.
- The lease issuer now accepts the explicit `offline-company:access` capability used by the device service. The device lease endpoint still requires a fresh single-use Ed25519 proof and rechecks that the device remains approved.
- Added policy service tests and corrected the device-route declarations and gateway dispatcher mapping.

**Not yet production-ready:** the migration has not been applied; no signing secret has been configured in Render; no client-side public-key trust bundle, lease verification/expiry lock, activation screen, OS secure-key-store integration, Superadmin dashboard UI, installer pipeline or automatic sync transport has been completed. The API policy endpoint is available only after the migration is applied. Do not publish installers or enable offline operational access yet.

### Locked first-launch activation and browser lease enforcement (implemented foundation)

- Replaced the previous account-only opening path with a mandatory activation gate. The UI requires a central Barkalmo account, one-time activation key, server enrollment, and Superadmin approval before requesting a device credential.
- The browser generates an Ed25519 key pair with a non-extractable private CryptoKey and stores the CryptoKey in IndexedDB. Enrollment sends only the SPKI public key. The one-time activation key is cleared from the form after successful enrollment; the one-time device credential is entered when needed and is not persisted.
- After approval, the user supplies the one-time device credential. The client obtains a single-use challenge, signs it with its device private key, and requests a lease.
- Added an unauthenticated, read-only public lease-key endpoint so the client can retrieve the active verification public key. The client verifies the compact Ed25519 JWS locally, including issuer, audience, account, device ID, SHA-256 public-key fingerprint, release ID, capability and validity window. The public key is retained locally with the lease so a still-valid lease can be checked during a network outage.
- The reference library remains hidden until local lease verification succeeds. Offline access is bounded by the lease expiry; an expired or invalid lease keeps the app locked. Online checks refresh device status and signing-key information.
- Added static tests for the locked gate, non-extractable device-key generation, public-key endpoint and local signature/claim verification.

**Platform limitations and outstanding controls:** browser IndexedDB persistence of a non-extractable CryptoKey is not a guarantee of hardware-backed storage or survival across uninstall, browser reset, profile deletion or device restore. Native Android Keystore / Windows DPAPI or TPM / macOS Keychain / Linux secret-service integration remains necessary for stronger device binding. A restricted Superadmin control-centre page now issues one-time activation keys, lists pending devices, approves/rejects enrollments, displays the device credential once for secure manual delivery, and edits the maximum lease policy. The credential must be copied and delivered securely by the administrator; automated in-app delivery is not implemented. No public-reference publishing/download route, native installer, automated sync transport, or end-to-end runtime test has been completed. The app intentionally exposes only the reference library after a valid lease; operational company modules remain disabled.


### Superadmin device control centre (implemented foundation)

- Added the Offline Company device governance entry to the existing Superadmin navigation, gated by the non-assignable `offline-company:devices:manage` permission.
- Added `/offline-company-admin.html`, protected by the existing admin-document authorization gate. It issues account/release/platform-bound activation keys, lists pending enrollments, approves or rejects devices with an audit reason, and displays the one-time device credential after approval.
- The page also reads and updates the persistent maximum offline lease duration using optimistic policy versioning. Device management and policy actions remain server-authorized; hiding the page is not the security boundary.
- Installer/package release management is still outstanding. No Windows, Android, Linux or macOS installer is currently published or downloadable from this page.


### Superadmin-only signed installer release manager (implemented foundation)

- Added a private installer registry and storage-backed release lifecycle for Windows, macOS, Linux and Android, with x64, ARM64 and ARMv7 target architectures.
- Superadmin creates a draft with semantic version, platform, architecture, file name, exact size and SHA-256 digest. The API returns a short-lived pre-signed HTTPS upload URL for a private S3-compatible bucket. The browser uploads directly to object storage; no installer bytes are committed to GitHub or stored in the application database.
- Finalization checks the object-store-reported byte size and SHA-256 checksum against the draft. Only matching artifacts receive a signed Ed25519 manifest after platform extension and binary-header checks (for example, Windows PE/MSI, Android ZIP/APK, Linux ELF/deb/rpm/gzip, macOS xar/zip/DMG trailer). Manifest fields are signed in deterministic sorted-key JSON order so clients can reproduce the exact payload. A separate release signing key ID and private key are read from server environment configuration; private signing material is never sent to the browser or committed to the repository.
- A verified release remains unavailable until a Superadmin explicitly publishes it. Download links are generated only for published releases, only after Superadmin authorization, and expire after five minutes. Superadmin can withdraw a published release to block future download-link issuance. Installer verification public keys are exposed through a read-only key-set endpoint for future native installer/updater verification.
- The Superadmin page now supports artifact upload, checksum calculation, upload, finalization, publishing and temporary download-link generation. Activation keys can reference the release ID shown in the release registry.

**Deployment prerequisites:** apply `20261220150000_offline_company_installer_releases.sql` only after reviewing it against the live identity schema; configure a dedicated private S3-compatible bucket and its CORS policy to allow the Superadmin origin to PUT signed uploads with the signed checksum header; configure `BARKALMO_OFFLINE_COMPANY_S3_ENDPOINT`, `BARKALMO_OFFLINE_COMPANY_S3_REGION`, `BARKALMO_OFFLINE_COMPANY_S3_BUCKET`, `BARKALMO_OFFLINE_COMPANY_S3_ACCESS_KEY_ID`, `BARKALMO_OFFLINE_COMPANY_S3_SECRET_ACCESS_KEY`, `BARKALMO_OFFLINE_COMPANY_S3_PRIVATE_BUCKET=true`, `BARKALMO_OFFLINE_COMPANY_RELEASE_SIGNING_PRIVATE_KEY` and `BARKALMO_OFFLINE_COMPANY_RELEASE_SIGNING_KEY_ID`. Do not reuse the offline lease signing key. These secrets are not configured by this code change. S3 checksum support and browser CORS must be validated in the target object store.

No installer binaries have been uploaded or published. The release API, database migration, storage bucket, signing keys, browser upload and actual download have not been deployed or integration-tested.
