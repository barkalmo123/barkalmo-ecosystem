import test from "node:test";
import assert from "node:assert/strict";
import { createApiClient } from "../src/api/client.js";

test("API client sends JSON and an explicitly supplied bearer token", async () => {
  let captured;
  const client = createApiClient({
    baseUrl: "https://api.example.test",
    getAccessToken: async () => "test-token",
    fetchImpl: async (url, options) => {
      captured = { url: String(url), options };
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    }
  });

  const result = await client.request("/v1/profile", { method: "POST", body: { hello: "world" } });
  assert.deepEqual(result, { ok: true });
  assert.equal(captured.url, "https://api.example.test/v1/profile");
  assert.equal(captured.options.headers.get("authorization"), "Bearer test-token");
  assert.equal(captured.options.headers.get("content-type"), "application/json");
  assert.equal(captured.options.credentials, "omit");
  assert.equal(captured.options.redirect, "error");
  assert.equal(captured.options.body, JSON.stringify({ hello: "world" }));
});

test("API client rejects insecure remote origins and cross-origin paths", async () => {
  assert.throws(() => createApiClient({ baseUrl: "http://api.example.test" }), /HTTPS/);
  const client = createApiClient({ baseUrl: "https://api.example.test" });
  await assert.rejects(client.request("//evil.example/path"), /absolute path/);
});


test("API client adds a request correlation ID and handles empty responses", async () => {
  let captured;
  const client = createApiClient({
    baseUrl: "https://api.example.test",
    requestIdFactory: () => "req-test-001",
    fetchImpl: async (url, options) => {
      captured = options;
      return new Response(null, { status: 204 });
    }
  });
  assert.equal(await client.request("/v1/health"), null);
  assert.equal(captured.headers.get("x-request-id"), "req-test-001");
});

test("API client returns structured HTTP errors with the request ID", async () => {
  const client = createApiClient({
    baseUrl: "https://api.example.test",
    requestIdFactory: () => "req-failure-002",
    fetchImpl: async () => new Response(JSON.stringify({ code: "PLAN_LIMIT", message: "Usage limit reached." }), {
      status: 429,
      headers: { "content-type": "application/json" }
    })
  });
  await assert.rejects(client.request("/v1/usage"), (error) => {
    assert.equal(error.name, "ApiError");
    assert.equal(error.status, 429);
    assert.equal(error.code, "PLAN_LIMIT");
    assert.equal(error.message, "Usage limit reached.");
    assert.equal(error.requestId, "req-failure-002");
    return true;
  });
});

test("API client reports network failures without leaking raw fetch errors", async () => {
  const client = createApiClient({
    baseUrl: "https://api.example.test",
    requestIdFactory: () => "req-network-003",
    fetchImpl: async () => { throw new Error("socket detail"); }
  });
  await assert.rejects(client.request("/v1/health"), (error) => {
    assert.equal(error.code, "NETWORK_ERROR");
    assert.equal(error.requestId, "req-network-003");
    assert.equal(error.message, "Unable to reach the API service.");
    return true;
  });
});

test("API client validates timeout configuration", () => {
  assert.throws(() => createApiClient({ baseUrl: "https://api.example.test", timeoutMs: 0 }), /positive number/);
});


test("API client reads the shared nested error envelope", async () => {
  const client = createApiClient({
    baseUrl: "https://api.example.test",
    requestIdFactory: () => "req-client-004",
    fetchImpl: async () => new Response(JSON.stringify({
      error: {
        code: "AUTHENTICATION_REQUIRED",
        message: "Sign in is required.",
        requestId: "req-server-004"
      }
    }), { status: 401, headers: { "content-type": "application/json" } })
  });
  await assert.rejects(client.request("/v1/private"), (error) => {
    assert.equal(error.code, "AUTHENTICATION_REQUIRED");
    assert.equal(error.message, "Sign in is required.");
    assert.equal(error.requestId, "req-server-004");
    return true;
  });
});
