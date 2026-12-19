# Offline Company native client integration

## Current state

The existing web/PWA remains the shared product interface. The repository includes the Tauri v2 JavaScript API dependency and now defines a frontend native-keystore bridge contract. The contract calls three Tauri commands for non-exportable Ed25519 key creation, signing and public-key retrieval. **The corresponding Rust/Android native command handlers are not yet registered**, so the contract is not an operational keystore implementation. No native desktop or Android packages have been built, signed, or released.

## Native client architecture

- Reuse the existing Vite-built Offline Company frontend and the central Barkalmo API. Do not fork business rules or add a second identity provider.
- Use a Tauri v2 host for desktop packaging (Windows, macOS and Linux) and a separately validated Android host where the Tauri Android target is supported.
- Keep the native host thin: window lifecycle, OS integration, secure storage, updater and package metadata only. All role decisions and business operations remain in the existing server-side ecosystem APIs.
- Use a native, hardware-backed Ed25519 key where the OS provides one. Android must use Android Keystore; Windows should use TPM/CNG where available; macOS should use Keychain/Secure Enclave where available; Linux should use an OS secret service with a documented fallback policy.
- Never export or derive a device private key from an activation key, password, device serial, or local file. Do not use IndexedDB as a substitute for native keystore protection.
- If a native secure-storage bridge is unavailable, native activation must fail closed. The PWA may continue to use its separately documented browser-storage limitations.
- Use the same central account, existing permission resolver, Superadmin device approval and signed device-bound lease. A native shell must not grant new workspace permissions.
- Installer downloads and updates must use published signed release manifests, checksum verification and platform code-signing verification. Do not auto-install an update until the signature, package identity, channel and version transition are validated.

## Uninstall and recovery

OS keystores can delete app-scoped credentials on uninstall or reset. The design must not promise that a device private key survives uninstall. If the key is lost, the device must be re-enrolled with a new key and explicit Superadmin approval; the old device credential must be revoked or superseded with an audit record.

## Native release gates

1. Tauri host configuration and reproducible builds for each target.
2. Implement and register the native Rust/Android secure-keystore command handlers behind the bridge contract; add tests proving private keys are non-exportable.
3. App identity, package signing and updater signing keys held outside source control.
4. Device enrollment, lease verification, revocation and recovery tests on real OS devices.
5. Superadmin release-library integration with verified signed artifacts.
6. Existing central RBAC, tenant and module permission regression suite.
7. Offline/online transition, cache purge, rollback and upgrade tests.
8. Explicit production approval after all platform artifacts have been built and tested.

Until those gates pass, the PWA remains the only available client and native package downloads must remain unavailable. The current bridge deliberately fails closed when a Tauri command is missing; it must never fall back to IndexedDB for a native installation.
