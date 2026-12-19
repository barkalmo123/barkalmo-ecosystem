import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../native/android/offline-company/", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");

test("desktop device-key provider selects OS credential stores and never uses browser or file storage", async () => {
  const cargo = await read("tauri-plugin/Cargo.toml");
  const lib = await read("tauri-plugin/src/lib.rs");
  const provider = await read("tauri-plugin/src/desktop_provider.rs");
  assert.match(cargo, /apple-native/);
  assert.match(cargo, /windows-native/);
  assert.match(cargo, /linux-native-sync-persistent/);
  assert.match(lib, /target_os = "windows"/);
  assert.match(lib, /target_os = "macos"/);
  assert.match(lib, /target_os = "linux"/);
  assert.match(provider, /Entry::new\(SERVICE, handle\)/);
  assert.match(provider, /entry\.set_secret\(&seed\)/);
  assert.match(provider, /entry\.get_secret\(\)/);
  assert.match(provider, /PRIMARY_HANDLE_ACCOUNT/);
  assert.match(provider, /pointer\.set_password\(&handle\)/);
  assert.match(provider, /Do not silently replace it/);
  assert.match(provider, /SigningKey::generate\(&mut OsRng\)/);
  assert.doesNotMatch(provider, /std::fs|File::create|localStorage|IndexedDB/);
});

test("native package configuration includes each desktop installer family", async () => {
  const config = JSON.parse(await read("host/src-tauri/tauri.conf.json"));
  for (const target of ["msi", "nsis", "dmg", "app", "deb", "rpm", "appimage"]) {
    assert.ok(config.bundle.targets.includes(target), target);
  }
  assert.equal(config.identifier, "co.ke.barkalmo.offlinecompany");
});

test("desktop provider documentation does not claim universal hardware-backed protection", async () => {
  const docs = await readFile(new URL("../docs/OFFLINE-COMPANY-NATIVE-CLIENT.md", import.meta.url), "utf8");
  assert.match(docs, /Windows Credential Store/);
  assert.match(docs, /macOS Keychain/);
  assert.match(docs, /Secret Service/);
  assert.match(docs, /does \*\*not\*\* claim that every device has TPM-backed or Secure Enclave-backed Ed25519 keys/);
  assert.match(docs, /build and test each OS on its own supported runner/);
});
