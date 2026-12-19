# Offline Company device-key Tauri plugin

This plugin is a native security boundary for the Offline Company Android host.

## Add to the dedicated host

Add the path dependency to the host's `src-tauri/Cargo.toml`:

```toml
[dependencies]
tauri-plugin-offline-company-device-keys = { path = "../tauri-plugin" }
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

The Android library is resolved from the plugin's `android-src` metadata. It uses the Tauri Android library supplied by the generated host project.

## Security behavior

- Key creation accepts only Ed25519, `extractable=false`, and `storage=os-keystore`.
- The Kotlin implementation stores only a Keystore alias in application state.
- Signing happens inside Android Keystore; private key bytes are never returned to Rust or JavaScript.
- Devices without the required secure-hardware-backed provider fail closed.
- The activation key is not used as key material and is not a workspace permission grant.

## Integration status

This is the plugin source, not an installable app. A dedicated Tauri host must still be generated and configured, this crate added as a path dependency, the plugin registered, and the Android build verified on supported physical devices. Do not publish APKs until those checks and package signing are complete.
