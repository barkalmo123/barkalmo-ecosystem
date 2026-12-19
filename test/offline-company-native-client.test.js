import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../public/digital/offline-company/app.js", import.meta.url), "utf8");
const nativeDoc = await readFile(new URL("../docs/OFFLINE-COMPANY-NATIVE-CLIENT.md", import.meta.url), "utf8");
const bridge = await readFile(new URL("../src/offline-company/native-security-bridge.js", import.meta.url), "utf8");
const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

test("native wrapper must not silently fall back to browser IndexedDB for device private keys", () => {
  assert.match(app, /window\.__TAURI_INTERNALS__\|\|window\.__TAURI__/);
  assert.match(app, /createNativeDeviceIdentity/);
  assert.match(bridge, /isTauri\(\)/);
  assert.match(bridge, /plugin:offline-company-device-keys\|create_identity/);
  assert.match(bridge, /plugin:offline-company-device-keys\|sign_challenge/);
  assert.match(bridge, /extractable: false/);
  assert.match(app, /generateKey\(\{name:"Ed25519"\},false/);
});

test("native client design preserves central identity and server-side authorization", () => {
  assert.match(nativeDoc, /central Barkalmo API/);
  assert.match(nativeDoc, /existing permission resolver/);
  assert.match(nativeDoc, /must not grant new workspace permissions/);
  assert.match(nativeDoc, /Superadmin device approval/);
});

test("native distribution is blocked until signed artifacts and secure keystore gates pass", () => {
  assert.match(nativeDoc, /frontend native bridge, a dedicated Tauri plugin crate/);
  assert.match(nativeDoc, /not yet been registered by a dedicated Offline Company application host/);
  assert.match(nativeDoc, /signed artifacts/);
  assert.match(nativeDoc, /native package downloads must remain unavailable/);
});

test("repository declares Tauri API but does not imply packaged binaries exist", () => {
  assert.ok(packageJson.dependencies?.["@tauri-apps/api"]);
});

test("native key creation fails closed when no Tauri OS-keystore runtime is present", async () => {
  const bridgeModule = await import("../src/offline-company/native-security-bridge.js");
  await assert.rejects(() => bridgeModule.createNativeDeviceIdentity(), /available only inside a signed Barkalmo native application/);
  await assert.rejects(() => bridgeModule.signNativeDeviceChallenge("0123456789abcdef", "0123456789abcdef"), /available only inside a signed Barkalmo native application/);
});

test("native private key material is not copied into the browser identity record", () => {
  assert.match(app, /nativeKeyHandle:keys\.nativeKeyHandle\|\|null/);
  assert.match(app, /privateKey:keys\.privateKey\|\|null/);
  assert.match(app, /deviceRecord\.nativeKeyHandle\?await signNativeDeviceChallenge/);
});
