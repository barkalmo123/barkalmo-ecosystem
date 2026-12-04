import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createModulePathProxy, resolveModuleTarget, rewriteModuleText, resolveCentralModuleApiPath } from "../src/platform/module-path-proxy.js";

test("Careers module API paths are normalized to the central gateway before legacy proxy routing", () => {
  assert.equal(resolveCentralModuleApiPath("/digital/careers/api/careers/me/workspace"), "/api/careers/me/workspace");
  assert.equal(resolveCentralModuleApiPath("/digital/careers/api/public/careers/vacancies"), "/api/public/careers/vacancies");
  assert.equal(resolveCentralModuleApiPath("/digital/careers/api"), "/api");
  assert.equal(resolveCentralModuleApiPath("/digital/careers/assets/app.js"), null);
  assert.equal(resolveCentralModuleApiPath("/digital/careers-api/jobs"), null);
  assert.equal(resolveCentralModuleApiPath("/digital/ordering/api/orders"), null);
});
test("module paths resolve to configured upstreams while preserving nested paths and queries", () => {
  const route = resolveModuleTarget("/digital/lms-school/admin/users", "?page=2", {
    BARKALMO_MODULE_LMS_SCHOOL_UPSTREAM: "https://lms.example.test/base"
  });
  assert.equal(route.id, "lms-school");
  assert.equal(route.target.href, "https://lms.example.test/base/admin/users?page=2");
});


test("Community API and Socket.IO requests resolve through the same module proxy", () => {
  const env = { BARKALMO_MODULE_COMMUNITY_UPSTREAM: "https://community.example.test" };
  const api = resolveModuleTarget("/digital/community/api/groups", "?page=2", env);
  const realtime = resolveModuleTarget("/digital/community/socket.io/", "?EIO=4&transport=polling", env);
  assert.equal(api.target.href, "https://community.example.test/api/groups?page=2");
  assert.equal(realtime.target.href, "https://community.example.test/socket.io/?EIO=4&transport=polling");
});

test("Careers, Ordering, and Money Market module APIs retain their first-party prefixes", () => {
  const env = {
    BARKALMO_MODULE_CAREERS_UPSTREAM: "https://careers.example.test",
    BARKALMO_MODULE_ORDERING_UPSTREAM: "https://ordering.example.test",
    BARKALMO_MODULE_INVESTOR_PLATFORM_UPSTREAM: "https://investor.example.test"
  };
  assert.equal(resolveModuleTarget("/digital/careers/api/jobs", "", env).target.href, "https://careers.example.test/api/jobs");
  assert.equal(resolveModuleTarget("/digital/ordering/api/orders", "", env).target.href, "https://ordering.example.test/api/orders");
  assert.equal(resolveModuleTarget("/digital/investor-platform/api/me", "", env).target.href, "https://investor.example.test/api/me");
});

test("unknown paths are not captured and missing upstreams fail closed", () => {
  assert.equal(resolveModuleTarget("/digital/not-a-module"), null);
  const route = resolveModuleTarget("/digital/community", "", {});
  assert.equal(route.unavailable, true);
  assert.equal(route.target, null);
});

test("HTTP proxy preserves same-origin routing and rewrites root cookies and redirects", async t => {
  const upstream = createServer((req, res) => {
    res.setHeader("set-cookie", "session=abc; Domain=community.barkalmo.co.ke; Path=/; HttpOnly; SameSite=Lax");
    res.setHeader("location", "https://community.barkalmo.co.ke/login");
    res.end(req.url);
  });
  await new Promise(resolve => upstream.listen(0, "127.0.0.1", resolve));
  const upstreamPort = upstream.address().port;
  const proxy = createModulePathProxy({
    env: { BARKALMO_MODULE_COMMUNITY_UPSTREAM: "http://127.0.0.1:" + upstreamPort, BARKALMO_MODULE_COMMUNITY_LEGACY_HOSTS: "community.barkalmo.co.ke" },
    logger: { error() {} }
  });
  const gateway = createServer((req, res) => {
    if (!proxy.handleRequest(req, res)) { res.writeHead(404); res.end(); }
  });
  await new Promise(resolve => gateway.listen(0, "127.0.0.1", resolve));
  t.after(async () => {
    await Promise.all([new Promise(resolve => gateway.close(resolve)), new Promise(resolve => upstream.close(resolve))]);
  });
  const port = gateway.address().port;
  const response = await new Promise((resolve, reject) => {
    http.get("http://127.0.0.1:" + port + "/digital/community/chat?room=1", result => {
      let body = "";
      result.setEncoding("utf8");
      result.on("data", chunk => body += chunk);
      result.on("end", () => resolve({ status: result.statusCode, headers: result.headers, body }));
    }).on("error", reject);
  });
  assert.equal(response.status, 200);
  assert.equal(response.body, "/chat?room=1");
  assert.equal(response.headers.location, "/digital/community/login");
  assert.match(response.headers["set-cookie"][0], /Path=\/digital\/community\//);
  assert.doesNotMatch(response.headers["set-cookie"][0], /Domain=/i);
});

test("standalone product catalogue links stay on the unified /digital path", async () => {
  const catalogue = JSON.parse(await readFile(new URL("../config/ecosystem-modules.json", import.meta.url), "utf8"));
  const expected = {
    "community-hub": "/digital/community/",
    "lms-school": "/digital/lms-school/",
    "code-studio": "/digital/code-studio/",
    "barkalmo-ai": "/digital/ai/",
    "careers": "/digital/careers/",
    "ordering": "/digital/ordering/",
    "investor-platform": "/digital/investor-platform/",
    "hybrid-cyber": "/digital/hybrid-cyber/",
    "academy": "/digital/academy/",
    "website-builder": "/digital/website-builder/",
    "ecommerce-builder": "/digital/ecommerce-builder/",
    "portfolio-builder": "/digital/portfolio-builder/",
    "creative-studio": "/digital/creative-studio/",
    "business-eshops": "/digital/business-eshops/",
    "merchant-portal": "/digital/merchant-portal/",
    "hr-workspace": "/digital/hr-workspace/",
    "payroll": "/digital/payroll/",
    "company-finance": "/digital/company-finance/",
    "admin-control-centre": "/digital/admin-control-centre/",
    "team-operations": "/digital/team-operations/",
    "admin-accounts": "/digital/admin-accounts/",
    "admin-permissions": "/digital/admin-permissions/",
    "admin-audit": "/digital/admin-audit/",
    "admin-organization": "/digital/admin-organization/",
    "admin-employees": "/digital/admin-employees/",
    "admin-departments": "/digital/admin-departments/",
    "admin-employee-lifecycle": "/digital/admin-employee-lifecycle/",
    "admin-workforce": "/digital/admin-workforce/",
    "employee-self-service": "/digital/employee-self-service/"
  };
  for (const [id, path] of Object.entries(expected)) {
    const module = catalogue.modules.find(item => item.id === id);
    assert.ok(module, "missing module " + id);
    assert.equal(module.path, path, id + " path");
    if (module.status !== "planned") assert.equal(module.workspacePath, path, id + " workspace path");
    if (module.publicPath) assert.equal(module.publicPath, "/services/" + id + "/", id + " public SEO path");
    assert.equal(module.path.startsWith("http"), false, id + " must not use an external hostname");
  }
});

test("frontend document and script paths are rebased beneath the module directory", () => {
  const html = rewriteModuleText('<html><head></head><script src="/assets/app.js"></script><a href="/login">Sign in</a><script>fetch("/api/me")</script><img src="//cdn.example.test/logo.svg"></html>', "text/html; charset=utf-8", "/digital/community");
  assert.ok(html.includes('<base href="/digital/community/">'));
  assert.ok(html.includes('src="/digital/community/assets/app.js"'));
  assert.ok(html.includes('href="/digital/community/login"'));
  assert.ok(html.includes('fetch("/digital/community/api/me")'));
  assert.ok(html.includes('src="//cdn.example.test/logo.svg"'));
});

test("Code Studio is excluded from legacy upstream proxy routing", () => {
  const env = {
    BARKALMO_MODULE_CODE_STUDIO_WEB_UPSTREAM: "https://studio-web.example.test",
    BARKALMO_MODULE_CODE_STUDIO_API_UPSTREAM: "https://studio-api.example.test"
  };
  assert.equal(resolveModuleTarget("/digital/code-studio/", "", env), null);
  assert.equal(resolveModuleTarget("/digital/code-studio/api/projects", "", env), null);
  assert.equal(resolveModuleTarget("/digital/code-studio/ws", "", env), null);
});

test("module path rewriting does not double-prefix existing digital links", () => {
  const html = rewriteModuleText('<html><head></head><a href="/digital/community/">Community</a><script>fetch("/digital/academy/api/status")</script></html>', "text/html", "/digital");
  assert.ok(html.includes('href="/digital/community/"'));
  assert.ok(html.includes('fetch("/digital/academy/api/status")'));
  assert.ok(!html.includes("/digital/digital/"));
});
