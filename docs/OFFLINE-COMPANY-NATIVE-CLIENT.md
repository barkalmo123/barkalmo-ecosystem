# Offline Company native client integration

## Current state

The existing web/PWA remains the shared product interface. The repository includes the Tauri v2 JavaScript API dependency and now defines a frontend native-keystore bridge contract. The contract calls three Tauri commands for non-exportable Ed25519 key creation, signing and public-key retrieval. **The corresponding Rust/Android native command handlers are not yet registered**, so the contract is not an operational keystore implementation. No native desktop or Android packages have been built, signed, or released.

## Android Tauri command plugin

The dedicated plugin source is under `native/android/offline-company/tauri-plugin` with its Android library under `native/android/offline-company/android`. Its Rust command layer registers the Android plugin class and exposes three Tauri commands; the Kotlin adapter validates the request shape and delegates to the Keystore provider:

- `create_identity`: only accepts non-exportable Ed25519 keys stored in the OS keystore.
- `sign_challenge`: signs the server challenge using the opaque key handle.
- `get_public_key`: returns the public key associated with that handle.

The frontend bridge now invokes these plugin commands rather than the previous unimplemented raw command names. The plugin is a separately versioned source component; it is not yet registered by a dedicated Offline Company application host. The current Code Studio Tauri app must not be used as that host.

## Android Keystore provider foundation

A Kotlin provider source now exists at
`native/android/offline-company/src/main/java/co/ke/barkalmo/offlinecompany/security/AndroidKeystoreEd25519Provider.kt`.
It requests Ed25519 directly from the Android Keystore provider, stores only an opaque alias in the app record, returns the public key, and signs the server challenge without exporting private-key bytes. It also checks that Android reports the key as protected by secure hardware.

This is intentionally **fail-closed**. Android devices and vendor Keystore implementations do not all expose Ed25519 or the same key-inspection APIs. If key generation, secure-hardware verification, public-key retrieval or signing is unsupported, activation must stop; there is no software, file, IndexedDB, RSA or ECDSA fallback. The provider source is not yet part of a built Android application and is not yet connected to the Tauri command bridge.

The repository's existing Tauri shell belongs to Code Studio, not Offline Company. It must not be repurposed as the Offline Company native host. A dedicated Offline Company Android/Tauri host and plugin registration are still required before these operations can be invoked by the app.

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
2. Integrate the new Tauri Android plugin crate into a dedicated Offline Company host, generate the Android project with the Tauri CLI, and register the plugin in that host. Add device-level tests proving private keys are non-exportable.
3. App identity, package signing and updater signing keys held outside source control.
4. Device enrollment, lease verification, revocation and recovery tests on real OS devices.
5. Superadmin release-library integration with verified signed artifacts.
6. Existing central RBAC, tenant and module permission regression suite.
7. Offline/online transition, cache purge, rollback and upgrade tests.
8. Explicit production approval after all platform artifacts have been built and tested.

Until those gates pass, the PWA remains the only available client and native package downloads must remain unavailable. The current bridge deliberately fails closed when a Tauri command is missing; it must never fall back to IndexedDB for a native installation.
