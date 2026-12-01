import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const page=fs.readFileSync("public/services/lms-school/index.html","utf8");
const vite=fs.readFileSync("vite.config.js","utf8");
const portal=fs.readFileSync("products/lms-school/source/public/index.html","utf8");
const sso=fs.readFileSync("products/lms-school/source/public/barkalmo-sso.js","utf8");

test("LMS School public entry is part of the production build",()=>{
  assert.match(vite,/"services\/lms-school\/index\.html"/);
});
test("LMS School public entry links directly to the live school registration and portal",()=>{
  assert.match(page,/https:\/\/lms-school\.onrender\.com\/school-onboarding\.html/);
  assert.match(page,/https:\/\/lms-school\.onrender\.com\//);
  assert.doesNotMatch(page,/Integration is pending/);
});
test("LMS School central account sign-in uses the production Barkalmo account centre",()=>{
  assert.match(portal,/https:\/\/barkalmo\.co\.ke\/account\.html/);
  assert.match(sso,/https:\/\/barkalmo\.co\.ke\/account\.html/);
  assert.doesNotMatch(portal,/barkalmo-ecosystem-preview\.onrender\.com/);
  assert.doesNotMatch(sso,/barkalmo-ecosystem-preview\.onrender\.com/);
});
