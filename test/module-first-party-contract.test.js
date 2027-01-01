import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("Careers public page stays inside the Ecosystem", () => {
  const server = read("products/careers/source/server.js");
  const page = read("products/careers/source/public/index.html");
  assert.match(server, /COURSES_URL\s*=\s*process\.env\.COURSES_URL\s*\|\|\s*"\/digital\/academy\/"?/);
  assert.match(page, /href="\/">Main site/);
  assert.doesNotMatch(page, /https:\/\/barkalmo\.co\.ke/i);
});

test("Careers browser uses the central Barkalmo account and central APIs", () => {
  const app = read("products/careers/source/public/app.js");
  assert.match(app, /new URL\("\/account\.html",location\.origin\)/);
  assert.match(app, /returnTo","\/digital\/careers\//);
  assert.match(app, /barkalmo-auth-session/);
  assert.match(app, /api\("\/api\/careers\/me\/workspace"/);
  assert.match(app, /api\("\/digital\/careers\/api\/jobs"/);
  assert.match(app, /api\("\/digital\/careers\/api\/updates"/);
  assert.match(app, /window\.barkalmoApiBase\|\|"https:\/\/barkalmo-ecosystem-api\.onrender\.com"/);
  assert.match(app, /fetch\(new URL\(path,apiBase\)/);
  assert.doesNotMatch(app, /signInWithPassword|signUp\(|createClient\(/);
});

test("Careers candidate and recruiter actions remain on the central recruitment API", () => {
  const app = read("products/careers/source/public/app.js");
  for (const route of [
    "/api/careers/me/profile", "/api/careers/me/cv/upload-url", "/api/careers/me/matches",
    "/api/careers/applications", "/api/careers/me/notifications",
    "/api/admin/careers/applications", "/api/admin/careers/vacancies",
    "/api/admin/careers/updates", "/api/admin/careers/hire-handoffs"
  ]) assert.ok(app.includes(route), "Missing Careers route " + route);
  assert.match(app, /applyFromPublic/);
  assert.match(app, /careers-pending-vacancy/);
});

test("Ordering and Money Market browser clients use relative Ecosystem API paths", () => {
  const ordering = read("products/ordering/source/public/index.html");
  const money = read("products/money-market/source/public/js/app.js");
  assert.match(ordering, /<base href="\/digital\/">/);
  assert.match(ordering, /href="\/digital\/business-commerce\/"/);
  assert.match(ordering, /window\.location\.replace\("\/digital\/business-commerce\/"\)/);
  assert.doesNotMatch(ordering, /API_ROOT/);
  assert.match(money, /API_ROOT\s*=\s*location\.pathname\.startsWith\('\u002fdigital\u002finvestor-platform'\)\s*\?\s*'\u002fdigital\u002finvestor-platform\u002fapi'\s*:\s*'\u002fapi'/);
  assert.match(money, /fetch\(API_ROOT\s*\+\s*p/);
  assert.doesNotMatch(ordering + money, /https:\/\/(?:barkalmo[^/]*\.onrender\.com|money-market[^/]*\.onrender\.com)/i);
});

test("Code Studio managed execution uses the same-origin Ecosystem API", () => {
  const cloud = read("products/code-studio/source/src/lib/cloud.js");
  assert.match(cloud, /\/api\/code-studio\/runtime\/jobs/);
  assert.doesNotMatch(cloud, /https:\/\/barkalmo-ecosystem-api\.onrender\.com/i);
});

test("LMS browser API and relative resources stay beneath the Ecosystem module directory", () => {
  const api = read("products/lms-school/source/public/api.js");
  const page = read("products/lms-school/source/public/index.html");
  assert.match(api, /LMS_API_ROOT\s*=\s*location\.pathname\.startsWith\('\u002fdigital\u002flms-school'\)\s*\?\s*'\u002fdigital\u002flms-school\u002fapi'\s*:\s*'\u002fapi'/);
  assert.match(api, /fetch\(LMS_API_ROOT\s*\+\s*p/);
  assert.match(page, /<base href="\/digital\/lms-school\/">/);
  assert.match(page, /href="barkalmo-ecosystem-theme\.css"/);
});

test("Code Studio desktop installer matrix excludes Android and macOS", () => {
  const workflow = read(".github/workflows/code-studio-installers.yml");
  assert.match(workflow, /platform: windows/);
  assert.match(workflow, /platform: linux/);
  assert.doesNotMatch(workflow, /^  android:/m);
  assert.doesNotMatch(workflow, /macos-latest/);
});

test("Community Hub desktop installer matrix excludes macOS", () => {
  const workflow = read(".github/workflows/community-installers.yml");
  assert.match(workflow, /platform: windows/);
  assert.match(workflow, /platform: linux/);
  assert.doesNotMatch(workflow, /macos-latest/);
});
test("Community browser uses the Ecosystem origin and module-prefixed API and socket paths", () => {
  const page = read("products/community/source/public/index.html");
  assert.match(page, /const COMMUNITY_BACKEND\s*=\s*location\.origin/);
  assert.match(page, /API_BASE_URL\s*=\s*COMMUNITY_BACKEND\s*\+\s*['"]\/digital\/community['"]/);
  assert.match(page, /fetch\(new URL\(centralPath, window\.barkalmoApiBase \|\| location\.origin\)\.href, options\)/);
  assert.match(page, /\/digital\/community\/socket\.io/);
  assert.doesNotMatch(page, /https:\/\/barkalmo-community[^"'\s]*/i);
});
