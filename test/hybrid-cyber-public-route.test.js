import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const routes = readFileSync(new URL("../src/platform/static-module-paths.js", import.meta.url), "utf8");
const page = readFileSync(new URL("../hybrid-cyber.html", import.meta.url), "utf8");
const app = readFileSync(new URL("../src/cyber/hybrid-cyber.js", import.meta.url), "utf8");
const cors = readFileSync(new URL("../src/platform/cors.js", import.meta.url), "utf8");

test("Hybrid Cyber digital workspace resolves to its interactive module entry", () => {
  assert.match(routes, /"\/digital\/hybrid-cyber":\s*"\/hybrid-cyber\.html"/);
  assert.match(page, /id="hybrid-cyber"/);
  assert.match(page, /src="\/src\/cyber\/hybrid-cyber\.js"/);
});

test("Hybrid Cyber app uses the central API and loads its service catalogue", () => {
  assert.match(app, /https:\/\/barkalmo-ecosystem-api\.onrender\.com/);
  assert.match(app, /\/api\/public\/hybrid-cyber\/services/);
  assert.match(app, /\/api\/hybrid-cyber\/requests/);
  assert.match(cors, /barkalmo-ecosystem-preview\.onrender\.com/);
});
