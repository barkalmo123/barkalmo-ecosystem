import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const serviceWorker = await readFile(new URL("../public/digital/offline-company/sw.js", import.meta.url), "utf8");
const app = await readFile(new URL("../public/digital/offline-company/app.js", import.meta.url), "utf8");
const cache = await readFile(new URL("../public/digital/offline-company/reference-cache.js", import.meta.url), "utf8");
const page = await readFile(new URL("../digital/offline-company/index.html", import.meta.url), "utf8");
const syncQueue = await readFile(new URL("../public/digital/offline-company/sync-queue.js", import.meta.url), "utf8");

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

test("offline reference cache is account-scoped, bounded and time-limited", () => {
  assert.match(cache, /const DB_VERSION=1/);
  assert.match(cache, /createIndex\("accountId"/);
  assert.match(cache, /const MAX_ITEMS=100/);
  assert.match(cache, /const MAX_BYTES=1024\*1024/);
  assert.match(cache, /const MAX_AGE_MS=24\*60\*60\*1000/);
  assert.match(cache, /export async function purgeCachedReferences/);
});
test("offline reference cache accepts only published non-sensitive allowlisted categories", () => {
  assert.match(cache, /offlinePolicy!=="public-reference"/);
  assert.match(cache, /item\.published!==true/);
  assert.match(cache, /policy-summary/);
  assert.match(cache, /department-guide/);
  assert.match(cache, /operations-notice/);
});
test("offline reference cache never stores authentication credentials", () => {
  assert.doesNotMatch(cache, /access_token|refresh_token|service_role|SUPABASE_URL|localStorage/i);
  assert.match(app, /purgeCachedReferences/);
});

test("offline reference cache module is part of the shell allowlist", () => {
  assert.match(serviceWorker, /reference-cache\.js/);
});
test("revoked or signed-out accounts have their cached references purged", () => {
  assert.match(app, /response\.status===404\)\{await clearAccountCache\(\)/);
  assert.match(app, /signOut\(\)/);
});

test("offline mode reads only the last verified account's public reference cache", () => {
  assert.match(app, /sessionStorage\.getItem\(ACCOUNT_KEY\)/);
  assert.match(app, /showCachedReferences\(cachedAccount\)/);
  assert.match(app, /Offline read-only/);
});
test("offline sign-out purges account references and forgets the local account key", () => {
  assert.match(app, /event==="SIGNED_OUT"\)\{clearAccountCache\(\)/);
  assert.match(app, /sessionStorage\.removeItem\(ACCOUNT_KEY\)/);
});
test("reference cards are rendered with text nodes rather than HTML injection", () => {
  assert.match(app, /heading\.textContent=item\.title/);
  assert.match(app, /summary\.textContent=item\.summary/);
  assert.doesNotMatch(app, /innerHTML/);
});

test("offline sync queue is durable, account-scoped and bounded", () => {
  assert.match(syncQueue, /const STORE="sync-operations"/);
  assert.match(syncQueue, /const MAX_PENDING=250/);
  assert.match(syncQueue, /export async function enqueueOfflineOperation/);
  assert.match(syncQueue, /export async function listPendingOfflineOperations/);
  assert.match(syncQueue, /export async function purgeOfflineOperations/);
});
test("offline sync queue accepts only minimal allowlisted task status updates", () => {
  assert.match(syncQueue, /const ALLOWED_TYPES=new Set\(\["task-status"\]\)/);
  assert.match(syncQueue, /const ALLOWED_STATUSES=new Set/);
  assert.match(syncQueue, /keys.length!==2/);
  assert.match(syncQueue, /taskId/);
  assert.match(syncQueue, /expectedVersion/);
  assert.match(syncQueue, /todo.*in_progress.*blocked.*done.*cancelled/);
  assert.doesNotMatch(syncQueue, /access_token|refresh_token|salary|payroll|paymentDestination/i);
});
test("offline sync queue records idempotency identifiers and retry/conflict states", () => {
  assert.match(syncQueue, /operationId:idFactory\(\)/);
  assert.match(syncQueue, /\["accepted","retry","conflict","rejected"\]/);
  assert.match(syncQueue, /nextAttemptAt/);
  assert.match(syncQueue, /requiresOnlineServerValidation:true/);
});
test("offline cache and operation queue share one IndexedDB schema version", () => {
  assert.match(cache, /const DB_VERSION=2/);
  assert.match(cache, /sync-operations/);
  assert.match(syncQueue, /const DB_VERSION=2/);
  assert.match(syncQueue, /published-reference/);
});
