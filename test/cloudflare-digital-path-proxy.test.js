import test from "node:test";
import assert from "node:assert/strict";
import { handleDigitalPathRequest } from "../infra/cloudflare/digital-path-proxy.js";

test("Pory root and pricing paths bypass the ecosystem origin", async () => {
  let received;
  const request = new Request("https://barkalmo.co.ke/pricing");
  const response = await handleDigitalPathRequest(request, {}, async value => {
    received = value;
    return new Response("pory");
  });
  assert.equal(received, request);
  assert.equal(await response.text(), "pory");
});

test("digital paths are forwarded to the Render gateway without changing the browser host", async () => {
  let received;
  const request = new Request("https://barkalmo.co.ke/digital/community/chat?room=7");
  const response = await handleDigitalPathRequest(request, {}, async value => {
    received = value;
    return new Response("ok");
  });
  assert.equal(new URL(received.url).origin, "https://barkalmo-ecosystem-api.onrender.com");
  assert.equal(new URL(received.url).pathname, "/digital/community/chat");
  assert.equal(new URL(received.url).search, "?room=7");
  assert.equal(received.headers.get("x-forwarded-host"), "barkalmo.co.ke");
  assert.equal(received.headers.get("x-forwarded-proto"), "https");
  assert.equal(received.headers.get("x-forwarded-prefix"), "/digital");
  assert.equal(await response.text(), "ok");
});

test("legacy /community URLs redirect to the same-domain digital directory", async () => {
  const response = await handleDigitalPathRequest(new Request("https://barkalmo.co.ke/community/chat?room=2"), {}, async () => {
    throw new Error("legacy alias should not fetch an upstream");
  });
  assert.equal(response.status, 308);
  assert.equal(response.headers.get("location"), "https://barkalmo.co.ke/digital/community/chat?room=2");
});

test("WebSocket upgrade headers are preserved for the Render gateway", async () => {
  const request = new Request("https://barkalmo.co.ke/digital/community/socket.io", {
    headers: { Upgrade: "websocket" }
  });
  let received;
  await handleDigitalPathRequest(request, {}, async value => {
    received = value;
    return new Response("upgrade forwarded");
  });
  assert.equal(received.headers.get("upgrade"), "websocket");
});
