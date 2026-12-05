import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/smoke-test-unified-products.yml", import.meta.url), "utf8");

test("smoke workflow validates the Careers unified module base path, not a hard-coded host", () => {
  assert.match(workflow, /check_same_digital_path .*\/digital\/careers/);
  assert.ok(workflow.includes('<base href="/digital/careers/">'));
  assert.doesNotMatch(workflow, /grep -q 'https:\/\/barkalmo-ecosystem-api\.onrender\.com\/digital\/careers'/);
});

test("smoke workflow validates Community's central session and bundled auth asset", () => {
  assert.ok(workflow.includes("grep -q 'window.barkalmoAuth' /tmp/community-sso.js"));
  assert.ok(workflow.includes("grep -q '/api/community/me' /tmp/community-sso.js"));
  assert.ok(workflow.includes("assets/community-auth-bridge.js"));
  assert.ok(workflow.includes("/api/community/messages"));
  assert.ok(workflow.includes("/api/community/dm/conversations"));
  assert.ok(workflow.includes("/api/community/dm/messages"));
  assert.ok(workflow.includes('src/community/**'));
  assert.ok(workflow.includes('src/gateway/**'));
  assert.ok(workflow.includes('src/auth/supabase-browser.js'));
  assert.ok(workflow.includes('src/auth/account-portal.js'));
  assert.ok(workflow.includes('src/careers/**'));
  assert.ok(workflow.includes('src/platform/server.js'));
  assert.ok(workflow.includes('/api/careers/sso/exchange'));
  assert.ok(workflow.includes('Access-Control-Request-Method: POST'));
  assert.ok(workflow.includes('careers_preflight_code'));
  assert.ok(workflow.includes('Origin: https://barkalmo-ecosystem-preview.onrender.com'));
  assert.ok(workflow.includes('access-control-allow-origin: https://barkalmo-ecosystem-preview.onrender.com'));
  assert.ok(workflow.includes("/api/community/me"));
  assert.ok(workflow.includes("grep -q 'document.baseURI' /tmp/lms-sso.js"));
});
