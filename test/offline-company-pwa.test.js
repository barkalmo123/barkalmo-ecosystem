import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const serviceWorker = await readFile(new URL("../public/digital/offline-company/sw.js", import.meta.url), "utf8");
const app = await readFile(new URL("../public/digital/offline-company/app.js", import.meta.url), "utf8");
const page = await readFile(new URL("../digital/offline-company/index.html", import.meta.url), "utf8");

test("offline company service worker has an explicit shell allowlist", () => {
  assert.match(serviceWorker, /const SHELL=\[/);
  assert.match(serviceWorker, /if\(url\.pathname\.startsWith\("\/api\/"\)/);
  assert.match(serviceWorker, /if\(request\.method!=="GET"\)return/);
  assert.match(serviceWorker, /const allowed=SHELL\.some/);
});

test("offline company first release does not queue offline writes", () => {
  assert.doesNotMatch(app, /IndexedDB|indexedDB|syncQueue|queueWrite/i);
  assert.match(page, /Offline mode is read-only/);
  assert.match(page, /no hidden offline write queue/i);
});

test("offline company uses the central Barkalmo auth bridge", () => {
  assert.match(page, /src="\/src\/auth\/supabase-browser\.js"/);
  assert.match(app, /window\.barkalmoAuth/);
});

test("offline company session endpoint verifies the central account and permission", async () => {
  const server = await readFile(new URL("../src/platform/server.js", import.meta.url), "utf8");
  assert.match(server, /\/api\/offline-company\/session/);
  assert.match(server, /adapters\.authenticate\(match\[1\],\{audience:"barkalmo-api"\}\)/);
  assert.match(server, /capabilities\.includes\("offline-company:access"\)/);
  assert.match(server, /role\.key==="super-admin"/);
});
test("offline company UI fails closed when account verification is unavailable", () => {
  assert.match(app, /Protected company data remains unavailable/);
  assert.match(app, /Access not granted/);
  assert.match(app, /credentials:"omit"/);
  assert.match(app, /cache:"no-store"/);
});
