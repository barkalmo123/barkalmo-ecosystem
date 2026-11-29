import test from "node:test";
import assert from "node:assert/strict";
import { createBouncerWebsiteAssetScanner } from "./bouncer-website-asset-scanner.js";

function response(data, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data, arrayBuffer: async () => new TextEncoder().encode("image").buffer };
}

function fixture(verdict = "clean") {
  const calls = [];
  const objectStorage = { createReadUrl: async () => ({ url: "https://private-storage.example/signed" }) };
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url) === "https://private-storage.example/signed") return response({});
    if (String(url).endsWith("/v2/scan") && options.method === "POST") {
      return response({ data: { scan_id: "scan_123", upload: { url: "https://uploads.example/signed", fields: { key: "object-key", policy: "signed" } } } }, 201);
    }
    if (String(url) === "https://uploads.example/signed") return { ok: true, status: 204 };
    return response({ data: { status: "completed", verdict } });
  };
  return { calls, objectStorage, fetchImpl };
}

test("Bouncer scanner uploads private bytes and returns clean verdict", async () => {
  const f = fixture("clean");
  const scanner = createBouncerWebsiteAssetScanner({ apiKey: "bnc_live_test", objectStorage: f.objectStorage, fetchImpl: f.fetchImpl, sleep: async () => {} });
  const result = await scanner.scan({ objectKey: "owner/project/file", contentType: "image/png", sizeBytes: 5 });
  assert.equal(result.clean, true);
  assert.equal(f.calls.length, 4);
  assert.equal(f.calls[1].options.method, "POST");
  assert.equal(f.calls[2].options.method, "POST");
  assert.equal(f.calls[3].url, "https://api.usebouncer.dev/v2/scan/scan_123");
});

test("Bouncer scanner blocks suspicious and malicious verdicts", async () => {
  for (const verdict of ["suspicious", "malicious"]) {
    const f = fixture(verdict);
    const scanner = createBouncerWebsiteAssetScanner({ apiKey: "bnc_live_test", objectStorage: f.objectStorage, fetchImpl: f.fetchImpl, sleep: async () => {} });
    const result = await scanner.scan({ objectKey: "owner/project/file", contentType: "image/png", sizeBytes: 5 });
    assert.equal(result.clean, false);
  }
});

test("Bouncer scanner rejects missing credentials and mismatched size", async () => {
  const f = fixture();
  assert.throws(() => createBouncerWebsiteAssetScanner({ apiKey: "", objectStorage: f.objectStorage }), /API key/);
  const scanner = createBouncerWebsiteAssetScanner({ apiKey: "bnc_live_test", objectStorage: f.objectStorage, fetchImpl: f.fetchImpl });
  await assert.rejects(scanner.scan({ objectKey: "x", contentType: "image/png", sizeBytes: 9 }), /size did not match/);
});

test("Bouncer scanner accepts buffered files before they are stored", async () => {
  const f = fixture("clean");
  const scanner = createBouncerWebsiteAssetScanner({
    apiKey: "bnc_live_test",
    fetchImpl: f.fetchImpl,
    sleep: async () => {}
  });
  const result = await scanner.scan({
    bytes: new TextEncoder().encode("image"),
    contentType: "image/png",
    sizeBytes: 5
  });
  assert.equal(result.clean, true);
  assert.equal(f.calls.length, 3);
  assert.equal(f.calls[0].url, "https://api.usebouncer.dev/v2/scan");
  assert.equal(f.calls[1].url, "https://uploads.example/signed");
  assert.equal(f.calls[2].url, "https://api.usebouncer.dev/v2/scan/scan_123");
});

test("Bouncer scanner rejects buffered uploads whose recorded size does not match", async () => {
  const f = fixture("clean");
  const scanner = createBouncerWebsiteAssetScanner({
    apiKey: "bnc_live_test",
    fetchImpl: f.fetchImpl,
    sleep: async () => {}
  });
  await assert.rejects(scanner.scan({
    bytes: new TextEncoder().encode("image"),
    contentType: "image/png",
    sizeBytes: 6
  }), /size did not match/);
  assert.equal(f.calls.length, 0);
});
