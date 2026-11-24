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
