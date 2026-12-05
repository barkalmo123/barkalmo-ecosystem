import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Careers Academy fallback stays inside the Ecosystem", () => {
  const server = read("products/careers/source/server.js");
  const page = read("products/careers/source/public/index.html");
  assert.match(server, /COURSES_URL\s*=\s*process\.env\.COURSES_URL\s*\|\|\s*"\/digital\/academy\/"?/);
  assert.match(page, /href="\/">Main site/);
  assert.doesNotMatch(page, /https:\/\/barkalmo\.co\.ke/i);
});

test("Careers browser API requests stay under its Ecosystem module directory", () => {
  const app = read("products/careers/source/public/app.js");
  assert.match(app, /CAREERS_API_PREFIX\s*=\s*location\.pathname\.startsWith\("\/digital\/careers"\)\s*\?\s*"\/digital\/careers"\s*:\s*""/);
  assert.match(app, /url\.startsWith\("\/api\/"\)\s*\?\s*CAREERS_API_PREFIX\s*\+\s*url/);
  assert.match(app, /fetch\(targetUrl/);
});

test("Careers vacancy links remain inside the Ecosystem module directory", () => {
  const app = read("products/careers/source/public/app.js");
  assert.match(app, /const CAREERS_PATH_PREFIX = location\.pathname\.startsWith\("\/digital\/careers"\) \? "\/digital\/careers" : ""/);
  assert.match(app, /const careersPath = path => CAREERS_PATH_PREFIX \+ path/);
  assert.match(app, /location\.origin\}\$\{careersPath\(\x60\/jobs\/\$\{encodeURIComponent\(id\)\}\x60\)\}/);
  assert.match(app, /href="\$\{careersPath\(\x60\/jobs\/\$\{encodeURIComponent\(j\.id\)\}\x60\)\}"/);
});

test("Ordering and Money Market browser clients use relative Ecosystem API paths", () => {
  const ordering = read("products/ordering/source/public/index.html");
  const money = read("products/money-market/source/public/js/app.js");
  assert.match(ordering, /API_ROOT\s*=\s*location\.pathname\.startsWith\('\/digital\/ordering'\)\s*\?\s*'\/digital\/ordering\/api'\s*:\s*'\/api'/);
  assert.match(ordering, /fetch\(API_ROOT\s*\+\s*p/);
  assert.match(money, /API_ROOT\s*=\s*location\.pathname\.startsWith\('\/digital\/investor-platform'\)\s*\?\s*'\/digital\/investor-platform\/api'\s*:\s*'\/api'/);
  assert.match(money, /fetch\(API_ROOT\s*\+\s*p/);
  assert.match(money, /fetch\(`\$\{API_ROOT\}\/ops\/export/);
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
  assert.match(api, /LMS_API_ROOT\s*=\s*location\.pathname\.startsWith\('\/digital\/lms-school'\)\s*\?\s*'\/digital\/lms-school\/api'\s*:\s*'\/api'/);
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
  assert.match(page, /API_BASE_URL\s*=\s*COMMUNITY_BACKEND\s*\+\s*[\'"]\/digital\/community[\'"]/);
  assert.match(page, /fetch\(new URL\(centralPath, window\.barkalmoApiBase \|\| location\.origin\)\.href, options\)/);
  assert.match(page, /\/digital\/community\/socket\.io/);
  assert.doesNotMatch(page, /https:\/\/barkalmo-community[^"'\s]*/i);
});
