# Barkalmo Offline Company native host

This is a dedicated Tauri v2 application host. It does not reuse, modify, or register the device-key plugin in Code Studio.

## Build prerequisites

- Node.js 20 or later and npm
- Rust toolchain supported by Tauri v2
- Android Studio, Android SDK and NDK, Java 17
- Android platform/API 28 or later on a supported device
- For Windows: Microsoft C++ Build Tools and WebView2 Runtime
- For macOS: Xcode Command Line Tools
- For Linux: WebKitGTK 4.1 development packages, appindicator and librsvg development packages, plus a Secret Service provider (GNOME Keyring or KWallet) at runtime

## Prepare and build Android

From this directory:

```sh
npm install
npm run android:init
npm run android:build -- --target aarch64
```

The Android init command generates the Tauri Android project under `src-tauri/gen/android`. The native device-key plugin is already registered by the host Rust entry point and is supplied as a local Cargo path dependency. Review the generated Android project and Gradle dependency resolution before building.

## Desktop builds

Run these commands on the matching operating system and toolchain:

```sh
npm run desktop:dev
npm run desktop:build
```

The Tauri configuration selects Windows MSI/NSIS, macOS app/DMG, and Linux DEB/RPM/AppImage bundles. Tauri packages must be built on their corresponding OS runners; the repository workflow runs a three-OS build matrix and uploads unsigned artifacts for inspection.

## Android development

```sh
npm run android:dev
```

## Web frontend development

```sh
npm run dev
```

## Security and release gates

- The application uses the existing central Barkalmo sign-in and server authorization endpoints.
- Device approval does not grant workspace roles or permissions.
- Android uses a non-exportable Ed25519 Android Keystore key and refuses activation when the device cannot verify the required secure-hardware protection.
- Windows uses Windows Credential Store, macOS uses Keychain, and Linux uses keyutils with persistent Secret Service storage for the desktop Ed25519 identity. The desktop private seed is stored in the OS credential store and loaded by the app process for signing; this is OS-protected storage, not a claim of universal TPM/Secure Enclave non-exportability.
- The capability file grants only Tauri core defaults and this plugin's generated default permission set.
- No filesystem, shell, process, updater, or broad network plugin permissions are granted.
- The web reference app remains the shared source of enrollment behavior; the host bundles the existing auth bridge, application logic and styles.
- Windows, macOS and Linux provider source is included; each platform still requires a successful native build and runtime test on its own runner/device.
- Android Keystore Ed25519 and secure-hardware availability must be verified on each supported OS/vendor combination.
- Desktop package signing, notarization (macOS), Linux package verification, installer upgrade/uninstall behavior and physical-device tests remain release gates. CI artifacts are unsigned and are not production installers.
- The Android project has not yet been generated, and no APK/AAB has been produced. Do not publish native packages until the required platform checks, signing and release verification are complete.

This host does not change workspace role assignments, permission catalogs, HR/finance access policies or Superadmin authorities.
