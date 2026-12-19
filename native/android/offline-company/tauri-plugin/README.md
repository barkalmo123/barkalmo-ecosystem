# Offline Company device-key Tauri plugin

This cross-platform plugin is used only by the dedicated Offline Company native host.

## Add to the dedicated host

Add the path dependency to the host's `src-tauri/Cargo.toml`:

```toml
[dependencies]
tauri-plugin-offline-company-device-keys = { path = "../../tauri-plugin" }
```

Register it in the host's Tauri builder:

```rust
tauri::Builder::default()
    .plugin(tauri_plugin_offline_company_device_keys::init())
    // other host plugins and handlers
```

Grant only the plugin's default capability to the Offline Company main window. Do not add this plugin or its commands to Code Studio or unrelated ecosystem modules.

The JavaScript bridge invokes:
- `plugin:offline-company-device-keys|create_identity`
- `plugin:offline-company-device-keys|sign_challenge`
- `plugin:offline-company-device-keys|get_public_key`

## Platform providers

- **Android:** Kotlin adapter delegates key creation, challenge signing and public-key retrieval to Android Keystore. The private key is never returned to Rust or JavaScript. Activation fails closed if the device cannot meet the required secure-hardware check.
- **Windows:** Uses the Windows Credential Store through the platform-native keyring backend.
- **macOS:** Uses macOS Keychain through the platform-native keyring backend.
- **Linux:** Uses kernel keyutils with persistent Secret Service storage. A running Secret Service provider such as GNOME Keyring or KWallet is required.

Desktop platforms store the Ed25519 private seed as an OS credential and load it into the application process when signing. This is protected by the OS credential store but is not equivalent to a TPM/Secure Enclave non-exportable hardware key. Do not advertise a hardware-backed guarantee for desktop builds without a separately implemented and verified hardware provider.

The desktop provider also stores a stable opaque handle pointer in the OS credential store so an ordinary app reinstall under the same OS user profile can recover the existing identity. The installer must not remove those credential entries. If the handle exists but the key is unavailable, the provider fails closed instead of silently generating a new identity.

## Security behavior

- Key creation accepts only Ed25519, `extractable=false`, and `storage=os-keystore` from the native frontend bridge.
- The activation key is an enrollment credential only; it is not key material and is not a workspace permission grant.
- Device approval does not assign roles or permissions. The central Barkalmo permission resolver and API authorization remain authoritative.
- Signing keys are not written to ordinary application files or browser storage by the native provider.
- Unsupported platforms and unavailable credential stores fail closed.

## Integration status

The source plugin is registered by the dedicated Offline Company Tauri host. The host has a Windows/macOS/Linux build matrix in CI, but source registration is not proof that packages compile or run correctly. Desktop installers remain unsigned CI artifacts until all three OS builds and runtime tests pass. Android still requires Tauri project generation and physical-device verification. Do not publish native packages until the platform checks, signing and release verification are complete.
