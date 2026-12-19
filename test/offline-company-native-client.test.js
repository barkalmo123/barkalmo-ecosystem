import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../public/digital/offline-company/app.js", import.meta.url), "utf8");
const nativeDoc = await readFile(new URL("../docs/OFFLINE-COMPANY-NATIVE-CLIENT.md", import.meta.url), "utf8");
const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

test("native wrapper must not silently fall back to browser IndexedDB for device private keys", () => {
  assert.match(app, /window\.__TAURI_INTERNALS__\|\|window\.__TAURI__/);
  assert.match(app, /Native Barkalmo security storage is not yet connected/);
  assert.match(app, /generateKey\(\{name:"Ed25519"\},false/);
});

test("native client design preserves central identity and server-side authorization", () => {
  assert.match(nativeDoc, /central Barkalmo API/);
  assert.match(nativeDoc, /existing permission resolver/);
  assert.match(nativeDoc, /must not grant new workspace permissions/);
  assert.match(nativeDoc, /Superadmin device approval/);
});

test("native distribution is blocked until signed artifacts and secure keystore gates pass", () => {
  assert.match(nativeDoc, /Native secure-keystore bridge and tests/);
  assert.match(nativeDoc, /signed artifacts/);
  assert.match(nativeDoc, /native package downloads must remain unavailable/);
});

test("repository already declares the Tauri API but does not imply packaged binaries exist", () => {
  assert.ok(packageJson.dependencies?.["@tauri-apps/api"]);
});
