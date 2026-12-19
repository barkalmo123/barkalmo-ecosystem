import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("device approval and activation never become workspace permission grants", async () => {
  const service = await read("../src/offline-company/device-registry-service.js");
  const lease = await read("../src/offline-company/offline-authorization-lease.js");
  assert.match(service, /offline-company:devices:manage/);
  assert.match(service, /superadminApprovalRequired:true/);
  assert.match(lease, /offline-company:access/);
  assert.doesNotMatch(lease, /admin:accounts:manage|hr:payroll|finance:company|admin:permissions:manage/);
});

test("installer release management remains protected by the existing non-assignable Superadmin capability", async () => {
  const release = await read("../src/offline-company/release-service.js");
  const routes = await read("../src/gateway/offline-company-device-routes.js");
  assert.match(release, /permission:"offline-company:devices:manage"/);
  for (const id of ["offline-company-release-upload", "offline-company-release-finalize", "offline-company-release-publish", "offline-company-release-withdraw", "offline-company-release-download"]) {
    const route = routes.slice(routes.indexOf('id:"' + id + '"'));
    assert.match(route, /requiredCapabilities:\["offline-company:devices:manage"\]/);
  }
});

test("offline authorization is not a replacement for central account authorization", async () => {
  const app = await read("../public/digital/offline-company/app.js");
  const server = await read("../src/platform/server.js");
  assert.match(app, /window\.barkalmoAuth/);
  assert.match(server, /adapters\.authenticate\(/);
  assert.match(server, /capabilities\.includes\("offline-company:access"\)/);
});

test("offline cache policy excludes sensitive workspace records and remains account scoped", async () => {
  const cache = await read("../public/digital/offline-company/reference-cache.js");
  const adr = await read("../docs/decisions/0024-offline-company-system-boundary.md");
  assert.match(cache, /offlinePolicy!=="public-reference"/);
  assert.match(cache, /item\.published!==true/);
  assert.match(cache, /accountId/);
  for (const term of ["payroll", "compensation", "employee private records", "payment records"]) assert.match(adr, new RegExp(term, "i"));
});

test("queued changes cannot be treated as approved until the owning server validates them", async () => {
  const queue = await read("../public/digital/offline-company/sync-queue.js");
  assert.match(queue, /requiresOnlineServerValidation:true/);
  assert.match(queue, /expectedVersion/);
  assert.match(queue, /conflict/);
});
