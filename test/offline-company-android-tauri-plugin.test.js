import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const rust = await readFile(new URL("../native/android/offline-company/tauri-plugin/src/lib.rs", import.meta.url), "utf8");
const kotlin = await readFile(new URL("../native/android/offline-company/android/src/main/java/co/ke/barkalmo/offlinecompany/security/OfflineCompanyDeviceKeysPlugin.kt", import.meta.url), "utf8");
const cargo = await readFile(new URL("../native/android/offline-company/tauri-plugin/Cargo.toml", import.meta.url), "utf8");
const bridge = await readFile(new URL("../src/offline-company/native-security-bridge.js", import.meta.url), "utf8");

test("Tauri plugin registers the Android secure-key provider under a dedicated plugin identity", () => {
  assert.match(rust, /register_android_plugin\(ANDROID_PLUGIN_ID, ANDROID_PLUGIN_CLASS\)/);
  assert.match(rust, /offline-company-device-keys/);
  assert.match(cargo, /android-src = "\.\.\/android"/);
});

test("all three native key operations are registered and delegated to Android Keystore", () => {
  assert.match(rust, /create_identity/);
  assert.match(rust, /sign_challenge/);
  assert.match(rust, /get_public_key/);
  assert.match(kotlin, /fun createIdentity\(invoke: Invoke\)/);
  assert.match(kotlin, /fun signChallenge\(invoke: Invoke\)/);
  assert.match(kotlin, /fun getPublicKey\(invoke: Invoke\)/);
  assert.match(kotlin, /AndroidKeystoreEd25519Provider\(\)/);
});

test("Tauri plugin rejects extractable keys and any algorithm or storage downgrade", () => {
  assert.match(rust, /algorithm != "Ed25519" \|\| extractable \|\| storage != "os-keystore"/);
  assert.match(kotlin, /args.algorithm == "Ed25519" && !args.extractable && args.storage == "os-keystore"/);
});

test("frontend native bridge invokes the plugin's three registered commands", () => {
  assert.match(bridge, /plugin:offline-company-device-keys\|create_identity/);
  assert.match(bridge, /plugin:offline-company-device-keys\|sign_challenge/);
  assert.match(bridge, /plugin:offline-company-device-keys\|get_public_key/);
});
