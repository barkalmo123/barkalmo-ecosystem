import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../products/community/source/public/index.html", import.meta.url), "utf8");
const sso = await readFile(new URL("../products/community/source/public/barkalmo-sso.js", import.meta.url), "utf8");
const vite = await readFile(new URL("../vite.config.js", import.meta.url), "utf8");

test("Community loads the bundled central Supabase browser session bridge", () => {
  assert.match(html, /\/digital\/community\/assets\/community-auth-bridge\.js/);
  assert.match(vite, /src\/auth\/supabase-browser\.js/);
  assert.match(vite, /assets\/community-auth-bridge\.js/);
});

test("Community sign-in uses Account Centre and the same-origin central API", () => {
  assert.match(html, /meta name="barkalmo-account-centre"/);
  assert.match(sso, /window\.barkalmoAuth/);
  assert.match(sso, /fetch\(path/);
  assert.match(sso, /\/api\/community\/me/);
  assert.match(sso, /\/api\/community\/link/);
  assert.doesNotMatch(sso, /barkalmo-ecosystem-api\.onrender\.com/);
  assert.doesNotMatch(sso, /localStorage\.setItem\(["']bk_token/);
});

test("Community UI reads only the central groups, messages and member endpoints", () => {
  assert.match(html, /\/api\/community\/groups/);
  assert.match(html, /\/api\/community\/messages\?groupId=/);
  assert.match(html, /\/api\/community\/members\?groupId=/);
  assert.match(html, /This action is temporarily disabled while Community is being moved to the central Barkalmo API/);
  assert.doesNotMatch(html, /localStorage\.getItem\(["']bk_token/);
  assert.doesNotMatch(html, /api\(["']\/api\/login["']/);
  assert.doesNotMatch(html, /api\(["']\/api\/register["']/);
});
