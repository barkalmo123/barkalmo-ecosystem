import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const routes = readFileSync(new URL("../src/platform/static-module-paths.js", import.meta.url), "utf8");
const publicPage = new URL("../public/services/hybrid-cyber/index.html", import.meta.url);

test("Hybrid Cyber digital workspace resolves to the live customer request page", () => {
  assert.match(routes, /"\/digital\/hybrid-cyber":\s*"\/services\/hybrid-cyber\/index\.html"/);
  assert.ok(existsSync(publicPage), "Hybrid Cyber customer request page must exist");
  const html = readFileSync(publicPage, "utf8");
  assert.match(html, /Request a service/i);
  assert.match(html, /account\.html/);
});
