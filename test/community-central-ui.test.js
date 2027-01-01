import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../products/community/source/public/index.html", import.meta.url), "utf8");
const sso = await readFile(new URL("../products/community/source/public/barkalmo-sso.js", import.meta.url), "utf8");
const vite = await readFile(new URL("../vite.config.js", import.meta.url), "utf8");
const communityServer = await readFile(new URL("../products/community/source/server.js", import.meta.url), "utf8");

test("Community loads the bundled central Supabase browser session bridge", () => {
  assert.match(html, /\/digital\/community\/assets\/community-auth-bridge\.js/);
  assert.match(vite, /src\/auth\/supabase-browser\.js/);
  assert.match(vite, /assets\/community-auth-bridge\.js/);
});

test("Community sign-in uses Account Centre and the same-origin central API", () => {
  assert.match(html, /meta name="barkalmo-account-centre"/);
  assert.match(sso, /window\.barkalmoAuth/);
  assert.match(sso, /const apiBase = window\.barkalmoApiBase \|\| location\.origin/);
  assert.match(sso, /fetch\(new URL\(path, apiBase\)/);
  assert.match(sso, /\/api\/community\/me/);
  assert.match(sso, /\/api\/community\/link/);
  assert.doesNotMatch(sso, /barkalmo-ecosystem-api\.onrender\.com/);
  assert.doesNotMatch(sso, /localStorage\.setItem\(["']bk_token/);
});

test("Community UI reads and writes only the central groups, messages and self-profile endpoints", () => {
  assert.match(html, /window\.barkalmoApiBase/);
  assert.match(html, /\/api\/community\/groups/);
  assert.match(html, /\/api\/community\/messages\?groupId=/);
  assert.match(html, /\/api\/community\/members\?groupId=/);
  assert.match(html, /centralMethod = 'POST'/);
  assert.match(html, /centralMethod = 'PATCH'/);
  assert.match(html, /\/api\/community\/messages/);
  assert.match(html, /\/api\/community\/me/);
  assert.match(html, /\/api\/community\/dm\/conversations/);
  assert.match(html, /\/api\/community\/dm\/messages\?userId=/);
  assert.match(html, /\/api\/community\/announcements/);
  assert.ok(html.includes('/api/community/files?groupId='));
  assert.match(html, /centralRawBody = true/);
  assert.match(html, /malware-scanned group file sharing/);
  assert.match(html, /Files must be 8 MiB or smaller/);
  assert.doesNotMatch(html, /fetch\(API_BASE_URL \+ ['"]\/api\/files/);
  assert.match(communityServer, /Legacy standalone file endpoints are retired/);
  assert.match(communityServer, /app\.all\(\[['"]\/api\/groups\/:id\/files['"], ['"]\/api\/files\/:fid['"]\]/);

  assert.match(html, /centralMethod = 'DELETE'/);
  assert.match(html, /vAnn/);
  assert.doesNotMatch(html, /announcements are still being migrated/);
  assert.match(html, /centralBody = \{ userId: direct\[1\], body: body\?\.body \}/);
  assert.match(html, /function renderDmConversations/);
  assert.match(html, /Start a private conversation/);
  assert.doesNotMatch(html, /api\(["']\/api\/members\?search=/);
  assert.doesNotMatch(html, /loadHomepageContent\(\);/);
  assert.doesNotMatch(html, /onclick: \(\) => previewSharedFile\(f,kind\)/);
  assert.match(html, /Text messages and your profile are enabled/);
  assert.match(html, /This action is not yet available through the central Barkalmo API/);
  assert.doesNotMatch(html, /localStorage\.getItem\(["']bk_token/);
  assert.doesNotMatch(html, /api\(["']\/api\/login["']/);
  assert.doesNotMatch(html, /api\(["']\/api\/register["']/);
});
