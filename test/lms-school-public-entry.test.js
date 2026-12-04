import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const page=fs.readFileSync("public/services/lms-school/index.html","utf8");
const portal=fs.readFileSync("products/lms-school/source/public/index.html","utf8");
const sso=fs.readFileSync("products/lms-school/source/public/barkalmo-sso.js","utf8");

test("LMS School public entry is a static page in the Vite public directory",()=>{
  assert.ok(fs.existsSync("public/services/lms-school/index.html"));
});
test("LMS School public entry uses the unified Barkalmo directory for registration and portal",()=>{
  assert.match(page,/href="\/digital\/lms-school\/school-onboarding\.html"/);
  assert.match(page,/href="\/digital\/lms-school\/"/);
  assert.doesNotMatch(page,/https:\/\/lms-school\.onrender\.com/i);
  assert.doesNotMatch(page,/Integration is pending/);
});
test("LMS School central account sign-in stays on the current ecosystem origin",()=>{
  assert.ok(portal.includes('name="barkalmo-account-centre" content="../../account.html"'));
  assert.match(sso,/\|\|"\/account\.html"/);
  assert.match(sso,/new URL\(accountCentre,window.location.origin\)/);
  assert.doesNotMatch(portal,/barkalmo-ecosystem-api\.onrender\.com\/digital\/account\.html/);
  assert.doesNotMatch(sso,/barkalmo-ecosystem-api\.onrender\.com\/digital\/account\.html/);
});
