import test from "node:test";
import assert from "node:assert/strict";
import { createGatewayHandler } from "../src/gateway/handler.js";

const routes = [
  { id: "academy-api", productId: "academy", pathPrefix: "/v1/academy", methods: ["GET", "POST"], authenticationRequired: true, requiredCapabilities: ["learning:access"] },
  { id: "public-careers", productId: "careers", pathPrefix: "/v1/careers", methods: ["GET"], authenticationRequired: false, requiredCapabilities: [] }
];
function setup(overrides = {}) {
  const calls = { dispatch: 0, audit: [] };
  const handler = createGatewayHandler({
    routes,
    authenticate: async token => token === "valid" ? { subject: "user-1" } : null,
    authorize: async (route, identity) => !route.authenticationRequired || identity?.subject === "user-1",
    rateLimit: async () => ({ allowed: true }),
    dispatch: async (_route, context) => {
      calls.dispatch++; calls.context = context;
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } });
    },
    audit: event => calls.audit.push(event),
    requestIdFactory: () => "request-id-123456",
    ...overrides
  });
  return { handler, calls };
}
test("protected route rejects missing and invalid bearer tokens", async () => {
  const { handler, calls } = setup();
  assert.equal((await handler(new Request("https://api.example/v1/academy"))).status, 401);
  assert.equal((await handler(new Request("https://api.example/v1/academy", { headers: { authorization: "Bearer bad-token" } }))).status, 401);
  assert.equal(calls.dispatch, 0);
});
test("authorized request strips browser credentials and forwards request ID", async () => {
  const { handler, calls } = setup();
  const response = await handler(new Request("https://api.example/v1/academy?x=1", {
    headers: { authorization: "Bearer valid", cookie: "session=secret", "x-request-id": "client-request-123" }
  }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-request-id"), "client-request-123");
  assert.equal(calls.context.headers.has("authorization"), false);
  assert.equal(calls.context.headers.has("cookie"), false);
  assert.equal(calls.context.search, "?x=1");
});
test("unknown routes and methods are not dispatched", async () => {
  const { handler, calls } = setup();
  assert.equal((await handler(new Request("https://api.example/v1/unknown"))).status, 404);
  assert.equal((await handler(new Request("https://api.example/v1/academy", { method: "DELETE" }))).status, 404);
  assert.equal(calls.dispatch, 0);
});
test("authorization denial fails closed", async () => {
  const { handler } = setup({ authorize: async () => ({ allowed: false }) });
  const response = await handler(new Request("https://api.example/v1/academy", { headers: { authorization: "Bearer valid" } }));
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error.code, "FORBIDDEN");
});
test("rate limit returns 429 and retry-after", async () => {
  const { handler, calls } = setup({ rateLimit: async () => ({ allowed: false, retryAfterSeconds: 17 }) });
  const response = await handler(new Request("https://api.example/v1/academy", { headers: { authorization: "Bearer valid" } }));
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("retry-after"), "17");
  assert.equal(calls.dispatch, 0);
});
test("oversized body is rejected before dispatch", async () => {
  const { handler, calls } = setup({ maxBodyBytes: 3 });
  const response = await handler(new Request("https://api.example/v1/academy", {
    method: "POST", headers: { authorization: "Bearer valid" }, body: "large"
  }));
  assert.equal(response.status, 413);
  assert.equal(calls.dispatch, 0);
});
test("upstream adapter failures return a sanitized 502", async () => {
  const { handler } = setup({ dispatch: async () => { throw new Error("secret upstream detail"); } });
  const response = await handler(new Request("https://api.example/v1/academy", { headers: { authorization: "Bearer valid" } }));
  assert.equal(response.status, 502);
  assert.doesNotMatch(await response.text(), /secret upstream detail/);
});
test("public route may dispatch without user identity", async () => {
  const { handler, calls } = setup();
  assert.equal((await handler(new Request("https://api.example/v1/careers"))).status, 200);
  assert.equal(calls.dispatch, 1);
});

test("bearer parser accepts normal JWT characters including the letter s and rejects whitespace", async () => {
  let received = null;
  const { handler } = setup({
    authenticate: async token => { received = token; return token === "access-token-with-s" ? { subject: "user-1" } : null; }
  });
  const good = await handler(new Request("https://api.example/v1/academy", {
    headers: { authorization: "Bearer access-token-with-s" }
  }));
  assert.equal(good.status, 200);
  assert.equal(received, "access-token-with-s");
  const bad = await handler(new Request("https://api.example/v1/academy", {
    headers: { authorization: "Bearer token with spaces" }
  }));
  assert.equal(bad.status, 401);
});

test("route-specific upload body limits override the smaller gateway default", async () => {
  const uploadRoutes = [...routes, { id: "community-file-upload", productId: "community-hub", pathPrefix: "/api/community/files", methods: ["POST"], authenticationRequired: true, requiredCapabilities: [], maxBodyBytes: 8 }];
  const { handler, calls } = setup({ routes: uploadRoutes, maxBodyBytes: 3 });
  const response = await handler(new Request("https://api.example/api/community/files?groupId=9", {
    method: "POST", headers: { authorization: "Bearer valid", "content-type": "application/octet-stream" }, body: "12345678"
  }));
  assert.equal(response.status, 200);
  assert.equal(calls.dispatch, 1);
  assert.equal(calls.context.body.byteLength, 8);
});

test("module availability denial returns maintenance details before product dispatch",async()=>{const {handler,calls}=setup({moduleAvailability:async()=>({allowed:false,moduleId:"academy",mode:"off",message:"Temporarily unavailable",returnAt:"2026-12-22T12:00:00Z",countdownMs:60000})});const response=await handler(new Request("https://api.example/v1/academy",{headers:{authorization:"Bearer valid"}}));assert.equal(response.status,503);assert.equal(response.headers.get("x-barkalmo-module-mode"),"off");assert.equal(response.headers.get("x-barkalmo-maintenance-url"),"/digital/module-maintenance.html?module=academy&returnTo=%2Fv1%2Facademy&returnAt=2026-12-22T12%3A00%3A00Z");assert.equal(calls.dispatch,0);});
test("module availability policy failure is fail-closed",async()=>{const {handler,calls}=setup({moduleAvailability:async()=>{throw new Error("database unavailable");}});const response=await handler(new Request("https://api.example/v1/careers"));assert.equal(response.status,503);assert.equal((await response.json()).error.code,"MODULE_AVAILABILITY_UNAVAILABLE");assert.equal(calls.dispatch,0);});
