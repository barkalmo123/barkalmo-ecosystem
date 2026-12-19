import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const serviceWorker = await readFile(new URL("../public/digital/offline-company/sw.js", import.meta.url), "utf8");
const app = await readFile(new URL("../src/offline-company/app.js", import.meta.url), "utf8");
const cache = await readFile(new URL("../src/offline-company/reference-cache.js", import.meta.url), "utf8");
const page = await readFile(new URL("../digital/offline-company/index.html", import.meta.url), "utf8");
const syncQueue = await readFile(new URL("../public/digital/offline-company/sync-queue.js", import.meta.url), "utf8");

test("offline company service worker has an explicit shell allowlist", () => {
  assert.match(serviceWorker, /const SHELL=\[/);
  assert.match(serviceWorker, /if\(url\.pathname\.startsWith\("\/api\/"\)/);
  assert.match(serviceWorker, /if\(request\.method!=="GET"\)return/);
  assert.match(serviceWorker, /const allowed=SHELL\.some/);
});

test("offline company first release keeps all company content locked until device authorization", () => {
  assert.match(page, /id="activation-gate"/);
  assert.match(page, /id="reference-library" class="reference-library" hidden/);
  assert.match(app, /const DB="barkalmo-offline-company-device"/);
  assert.match(app, /state:"pending_approval"/);
  assert.match(app, /LOCKED · NOT ACTIVATED/);
  assert.match(app, /state:"pending_approval"/);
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
  assert.match(app, /Device locked/);
  assert.match(app, /LOCKED · AUTHORIZATION REQUIRED/);
  assert.match(app, /credentials:"omit"/);
  assert.match(app, /cache:"no-store"/);
});

test("offline reference cache is account-scoped, bounded and time-limited", () => {
  assert.match(cache, /const DB_VERSION=2/);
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
  assert.match(app, /async function clearAccountCache/);
  assert.match(app, /signOut\(\)/);
});

test("offline mode never reveals cached company references before local lease verification", () => {
  assert.match(app, /function renderReferences\(\)\{\s*\$\("reference-library"\)\.hidden=true/);
  assert.match(app, /renderReferences\(\);if\(!navigator\.onLine\)/);
  assert.match(app, /device locked/);
});
test("offline sign-out purges account references and keeps the device gate locked", () => {
  assert.match(app, /event==="SIGNED_OUT"\)\{clearAccountCache\(\)/);
  assert.match(app, /LOCKED · SIGNED OUT/);
});
test("the activation gate renders status using safe text-only DOM operations", () => {
  assert.match(app, /textContent/);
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
  assert.match(syncQueue, /keys.length!==4/);
  assert.match(syncQueue, /workItemId/);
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

test("offline company verifies signed leases locally against a cached public key", () => {
  assert.match(app, /crypto\.subtle\.importKey\("spki"/);
  assert.match(app, /crypto\.subtle\.verify\(\{name:"Ed25519"\}/);
  assert.match(app, /claims\.device_fingerprint===fingerprint/);
  assert.match(app, /claims\.exp>now/);
  assert.match(app, /async function unlockIfLeaseValid/);
});
test("offline company fetches public lease keys from an explicit key endpoint", async () => {
  const routes = await readFile(new URL("../src/gateway/offline-company-device-routes.js", import.meta.url), "utf8");
  const dispatch = await readFile(new URL("../src/offline-company/device-registry-http.js", import.meta.url), "utf8");
  assert.match(routes, /pathPrefix:"\/api\/offline-company\/lease-keys",methods:\["GET"\],authenticationRequired:false/);
  assert.match(dispatch, /offline-company-lease-keys/);
  assert.match(app, /api\("\/api\/offline-company\/lease-keys"\)/);
});
test("device private keys are generated non-extractable and one-time credentials are not persisted", () => {
  assert.match(app, /generateKey\(\{name:"Ed25519"\},false/);
  assert.match(app, /body:\{deviceId:deviceRecord\.deviceId,deviceCredential:credential\}/);
  assert.doesNotMatch(app, /saveRecord\([^)]*deviceCredential|privateKey:.*credential/);
});

test("Superadmin control centre exposes restricted Offline Company device governance", async () => {
  const nav = await readFile(new URL("../src/admin/navigation.js", import.meta.url), "utf8");
  const page = await readFile(new URL("../offline-company-admin.html", import.meta.url), "utf8");
  const admin = await readFile(new URL("../public/digital/offline-company/admin.js", import.meta.url), "utf8");
  assert.match(nav, /id:"offline-company-devices".*permission:"offline-company:devices:manage"/);
  assert.match(page, /id="admin-workspace" hidden/);
  assert.match(admin, /\/api\/admin\/offline-company\/activation-keys/);
  assert.match(admin, /\/api\/admin\/offline-company\/devices\/pending/);
  assert.match(admin, /\/api\/admin\/offline-company\/devices\/decision/);
  assert.match(admin, /\/api\/admin\/offline-company\/lease-policy/);
});

test("offline installer releases require Superadmin authorization and verified private artifacts", async () => {
  const {generateKeyPairSync,verify}=await import("node:crypto");
  const {createOfflineCompanyReleaseService}=await import("../src/offline-company/release-service.js");
  const {privateKey,publicKey}=generateKeyPairSync("ed25519");
  const records=new Map();
  let allowed=true;
  const repository={
    async createDraft(record){records.set(record.releaseId,{...record,state:"draft"});return records.get(record.releaseId);},
    async getById(id){return records.get(id)||null;},
    async finalize({releaseId,manifest,signature,keyId,finalizedBy,finalizedAt}){const row=records.get(releaseId);Object.assign(row,{state:"verified",manifest,signature,signingKeyId:keyId,finalizedBy,finalizedAt});return row;},
    async publish({releaseId,publishedBy,publishedAt}){const row=records.get(releaseId);Object.assign(row,{state:"published",publishedBy,publishedAt});return row;},
    async withdraw({releaseId,withdrawnBy,withdrawnAt}){const row=records.get(releaseId);Object.assign(row,{state:"withdrawn",withdrawnBy,withdrawnAt});return row;},
    async listAll(){return [...records.values()];}
  };
  let uploaded=null;
  const storage={
    async createUpload(input){uploaded=input;return{url:"https://private.example/upload",headers:{"x-amz-checksum-sha256":"test"},expiresAt:"2030-01-01T00:00:00.000Z"};},
    async inspect(){return{sizeBytes:uploaded.sizeBytes,sha256:uploaded.sha256,firstBytes:Buffer.from([0x50,0x4b,0x03,0x04]).toString("base64")};},
    async createDownload(){return{url:"https://private.example/download",expiresAt:"2030-01-01T00:05:00.000Z"};}
  };
  const service=createOfflineCompanyReleaseService({repository,storage,authorize:async()=>allowed,signingKey:privateKey,keyId:"release-key-1",idFactory:()=>"11111111-1111-4111-8111-111111111111",clock:()=>new Date("2026-12-20T12:00:00.000Z")});
  const sha="a".repeat(64);
  const draft=await service.createUpload({actor:{accountId:"admin"},version:"1.0.0",platform:"android",architecture:"arm64",fileName:"barkalmo.apk",sizeBytes:1234,sha256:sha});
  assert.equal(draft.state,"draft");
  assert.equal(draft.uploadUrl,"https://private.example/upload");
  await assert.rejects(()=>service.publish({actor:{accountId:"admin"},releaseId:draft.releaseId}),{code:"RELEASE_NOT_VERIFIED"});
  const verified=await service.finalize({actor:{accountId:"admin"},releaseId:draft.releaseId});
  assert.equal(verified.state,"verified");
  const bytes=Buffer.from("{"+Object.keys(verified.manifest).sort().map(key=>JSON.stringify(key)+":"+JSON.stringify(verified.manifest[key])).join(",")+"}");
  assert.equal(verify(null,bytes,publicKey,Buffer.from(verified.signature,"base64url")),true);
  const published=await service.publish({actor:{accountId:"admin"},releaseId:draft.releaseId});
  assert.equal(published.state,"published");
  assert.equal((await service.getDownload({actor:{accountId:"admin"},releaseId:draft.releaseId})).downloadUrl,"https://private.example/download");
  const withdrawn=await service.withdraw({actor:{accountId:"admin"},releaseId:draft.releaseId});
  assert.equal(withdrawn.state,"withdrawn");
  await assert.rejects(()=>service.getDownload({actor:{accountId:"admin"},releaseId:draft.releaseId}),{code:"RELEASE_NOT_AVAILABLE"});
  allowed=false;
  await assert.rejects(()=>service.list({actor:{accountId:"intruder"}}),{code:"FORBIDDEN"});
});
test("installer release routes are Superadmin-gated and use the release dispatcher", async () => {
  const routes=await readFile(new URL("../src/gateway/offline-company-device-routes.js",import.meta.url),"utf8");
  const mapping=await readFile(new URL("../src/gateway/ecosystem-routes.js",import.meta.url),"utf8");
  const admin=await readFile(new URL("../public/digital/offline-company/admin.js",import.meta.url),"utf8");
  assert.match(routes,/offline-company-release-upload[\s\S]*authenticationRequired:true,requiredCapabilities:\["offline-company:devices:manage"\]/);
  assert.match(mapping,/"offline-company-release-publish":"offlineCompanyDevices"/);
  assert.match(mapping,/"offline-company-release-withdraw":"offlineCompanyDevices"/);
  assert.match(admin,/\/api\/admin\/offline-company\/releases\/withdraw/);
  assert.match(admin,/crypto\.subtle\.digest\("SHA-256"/);
  assert.match(admin,/\/api\/admin\/offline-company\/releases\/finalize/);
  assert.match(admin,/\/api\/admin\/offline-company\/releases\/publish/);
});

test("installer release verification keys are publicly discoverable without exposing private signing material", async () => {
 const routes=await readFile(new URL("../src/gateway/offline-company-device-routes.js",import.meta.url),"utf8");
 const dispatch=await readFile(new URL("../src/offline-company/device-registry-http.js",import.meta.url),"utf8");
 const adapters=await readFile(new URL("../src/platform/adapters.js",import.meta.url),"utf8");
 assert.match(routes,/pathPrefix:"\/api\/offline-company\/release-keys",methods:\["GET"\],authenticationRequired:false/);
 assert.match(dispatch,/route.id==="offline-company-release-keys"/);
 assert.match(adapters,/releasePublicKey\.export\(\{type:"spki",format:"pem"\}\)/);
 assert.doesNotMatch(adapters,/releasePrivateKey\.export/);
});

test("installer release upload rejects mismatched platform extensions before issuing a storage URL", async () => {
 const {createOfflineCompanyReleaseService}=await import("../src/offline-company/release-service.js");
 const service=createOfflineCompanyReleaseService({repository:{createDraft:async()=>{},getById:async()=>null},storage:{createUpload:async()=>({url:"https://example.invalid"})},authorize:async()=>true,signingKey:(await import("node:crypto")).generateKeyPairSync("ed25519").privateKey,keyId:"key"});
 await assert.rejects(()=>service.createUpload({actor:{accountId:"admin"},version:"1.0.0",platform:"windows",architecture:"x64",fileName:"mobile.apk",sizeBytes:100,sha256:"a".repeat(64)}),{code:"INVALID_FILENAME"});
});

test("approved public references refresh only after local device lease verification",()=>{const unlock=app.slice(app.indexOf("async function unlockIfLeaseValid"),app.indexOf("async function clearAccountCache"));assert.match(unlock,/verifyLocalLease\(record,keys\)/);assert.ok(unlock.indexOf("verifyLocalLease(record,keys)")<unlock.indexOf("api\(\"\/api\/offline-company\/references\"\)"));assert.match(unlock,/cachePublishedReferences\(record.accountId,feed.references\)/);});
test("a malformed reference feed cannot replace the last valid local cache",()=>{assert.match(cache,/safe\.some\(item=>!item\)/);assert.match(cache,/duplicate records; the previous cache was preserved/);});

test("approved reference content is rendered as text after cache retrieval",()=>{assert.match(app,/content\.textContent=item\.content/);assert.match(app,/article\.append\(title,summary,content,meta\)/);assert.doesNotMatch(app,/innerHTML/);});
