import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Careers Academy fallback stays inside the Ecosystem", () => {
  const server = read("products/careers/source/server.js");
  const page = read("products/careers/source/public/index.html");
  assert.match(server, /COURSES_URL\s*=\s*process\.env\.COURSES_URL\s*\|\|\s*"\/digital\/academy\/"?/);
  assert.match(page, /href="\/">Main site/);
  assert.doesNotMatch(server + page, /https:\/\/barkalmo\.co\.ke/i);
});

test("Ordering and Money Market browser clients use relative Ecosystem API paths", () => {
  const ordering = read("products/ordering/source/public/index.html");
  const money = read("products/money-market/source/public/js/app.js");
  assert.match(ordering, /fetch\('\/api'\s*\+/);
  assert.match(money, /fetch\("\/api"\s*\+/);
  assert.doesNotMatch(ordering + money, /https:\/\/(?:barkalmo[^/]*\.onrender\.com|money-market[^/]*\.onrender\.com)/i);
});

test("Code Studio managed execution uses the same-origin Ecosystem API", () => {
  const cloud = read("products/code-studio/source/src/lib/cloud.js");
  assert.match(cloud, /\/api\/code-studio\/runtime\/jobs/);
  assert.doesNotMatch(cloud, /https:\/\/barkalmo-ecosystem-api\.onrender\.com/i);
});

test("Community browser uses the Ecosystem origin and module-prefixed API and socket paths", () => {
  const page = read("products/community/source/public/index.html");
  assert.match(page, /const COMMUNITY_BACKEND\s*=\s*location\.origin/);
  assert.match(page, /API_BASE_URL\s*=\s*COMMUNITY_BACKEND\s*\+\s*[\'"]\/digital\/community[\'"]/);\n  assert.match(page, /fetch\(API_BASE_URL\s*\+\s*[\'"]\/api\//);
  assert.match(page, /\/digital\/community\/socket\.io/);
  assert.doesNotMatch(page, /https:\/\/barkalmo-community[^"'\s]*/i);
});
