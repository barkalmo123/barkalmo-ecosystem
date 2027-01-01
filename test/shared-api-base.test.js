import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const bridge = await readFile(new URL("../src/auth/supabase-browser.js", import.meta.url), "utf8");
const community = await readFile(new URL("../products/community/source/public/index.html", import.meta.url), "utf8");
const sso = await readFile(new URL("../products/community/source/public/barkalmo-sso.js", import.meta.url), "utf8");

test("shared auth bridge routes deployed sites to the central ecosystem API and preserves local development", () => {
  assert.match(bridge, /https:\/\/barkalmo-ecosystem-api\.onrender\.com/);
  assert.match(bridge, /localHosts/);
  assert.match(bridge, /window\.barkalmoApiBase/);
});

test("Community reads, writes and profile linking use the shared API base", () => {
  assert.match(community, /new URL\(centralPath, window\.barkalmoApiBase \|\| location\.origin\)/);
  assert.match(sso, /const apiBase = window\.barkalmoApiBase \|\| location\.origin/);
  assert.match(sso, /new URL\(path, apiBase\)/);
});
