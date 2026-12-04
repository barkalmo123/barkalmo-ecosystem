import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("Community portal has no legacy module-host or external font runtime dependency", async () => {
  const html = await read("../products/community/source/public/index.html");
  const sso = await read("../products/community/source/public/barkalmo-sso.js");
  assert.doesNotMatch(html, /barkalmo-community\.onrender\.com|community\.barkalmo\.co\.ke|code\.barkalmo\.co\.ke|https:\/\/barkalmo\.co\.ke/i);
  assert.doesNotMatch(html, /fonts\.googleapis\.com/i);
  assert.match(html, /const COMMUNITY_BACKEND = location\.origin/);
  assert.match(html, /const API_BASE_URL = COMMUNITY_BACKEND \+ '\/digital\/community'/);
  assert.match(html, /io\(location\.origin, \{ path: '\/digital\/community\/socket\.io'/);
  assert.match(html, /href="\/digital\/code-studio\//);
  assert.match(html, /href="\/digital\/community\//);
  assert.match(sso, /\/digital\/account\.html/);
  assert.doesNotMatch(sso, /onrender\.com/i);
});

test("Community PWA is scoped to its first-party Ecosystem module path", async () => {
  const manifest = JSON.parse(await read("../products/community/source/public/manifest.webmanifest"));
  const sw = await read("../products/community/source/public/sw.js");
  assert.equal(manifest.start_url, "/digital/community/");
  assert.equal(manifest.scope, "/digital/community/");
  assert.match(sw, /\/digital\/community\//);
  assert.doesNotMatch(sw, /const APP_SHELL = \['\/'/);
});
