import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../native/android/offline-company/host/", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");

test("Offline Company has a separate Tauri application identity and plugin registration", async () => {
  const config = JSON.parse(await read("src-tauri/tauri.conf.json"));
  const cargo = await read("src-tauri/Cargo.toml");
  const rust = await read("src-tauri/src/lib.rs");
  assert.equal(config.productName, "Barkalmo Offline Company");
  assert.equal(config.identifier, "co.ke.barkalmo.offlinecompany");
  assert.match(cargo, /tauri-plugin-offline-company-device-keys = \{ path = "\.\.\/\.\.\/tauri-plugin" \}/);
  assert.match(rust, /\.plugin\(tauri_plugin_offline_company_device_keys::init\(\)\)/);
});

test("native host grants only core defaults and the device-key plugin capability", async () => {
  const capability = JSON.parse(await read("src-tauri/capabilities/default.json"));
  assert.deepEqual(capability.permissions, ["core:default", "offline-company-device-keys:default"]);
  assert.doesNotMatch(JSON.stringify(capability.permissions), /shell|filesystem|process|updater|http/);
});

test("native host bundles the shared Offline Company application and central auth bridge", async () => {
  const main = await read("frontend/src/main.js");
  const app = await readFile(new URL("../../../../src/offline-company/app.js", root), "utf8");
  const html = await read("frontend/index.html");
  const vite = await read("vite.config.js");
  const pkg = JSON.parse(await read("package.json"));
  assert.match(main, /src\/auth\/supabase-browser\.js/);
  assert.match(main, /src\/offline-company\/app\.js/);
  assert.match(main, /src\/offline-company\/styles\.css/);
  assert.match(html, /barkalmo-ecosystem-api\.onrender\.com/);
  assert.match(vite, /envDir: repoRoot/);
  assert.match(vite, /fs: \{ allow: \[repoRoot, hostDir\] \}/);
});

test("native host does not reuse Code Studio and keeps native distribution gated", async () => {
  const cargo = await read("src-tauri/Cargo.toml");
  const docs = await readFile(new URL("../docs/OFFLINE-COMPANY-NATIVE-CLIENT.md", import.meta.url), "utf8");
  assert.doesNotMatch(cargo, /code-studio/i);
  assert.match(docs, /Code Studio.*remains untouched/);
  assert.match(docs, /native package downloads must remain unavailable/);
  assert.match(docs, /no APK\/AAB has been produced/);
});

test("native host provides every DOM control required by the shared Offline Company runtime", async () => {
  const app = await readFile(new URL("../../../../src/offline-company/app.js", root), "utf8");
  const html = await read("frontend/index.html");
  const referenced = new Set([...app.matchAll(/\$\("([^"]+)"\)/g)].map(match => match[1]));
  const provided = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
  assert.deepEqual([...referenced].filter(id => !provided.has(id)), []);
});
