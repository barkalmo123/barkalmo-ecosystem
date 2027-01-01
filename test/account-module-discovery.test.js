import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const page = read("account.html");
const portal = read("src/auth/account-portal.js");
const auth = read("src/auth/supabase-browser.js");
const vite = read("vite.config.js");

test("central account preview links point to current public module destinations", () => {
  const paths = [
    "/digital/hybrid-cyber/", "/digital/careers/", "/digital/business-commerce/",
    "/digital/website-builder/", "/digital/ai/", "/digital/"
  ];
  for (const path of paths) {
    const local = 'href="' + path + '"';
    const api = 'href="https://barkalmo-ecosystem-api.onrender.com' + path + '"';
    assert.ok(page.includes(local) || page.includes(api), "Missing account preview link " + path);
  }
  assert.doesNotMatch(page, /Business E-shops|\/digital\/portal\.html|\/services\/business-eshops\//);
});

test("central account page loads the configured Supabase auth bridge", () => {
  assert.match(page, /src="\/src\/auth\/account-portal\.js"/);
  assert.match(portal, /import "\.\/supabase-browser\.js"/);
  assert.match(portal, /signInWithPassword/);
  assert.match(portal, /signUp/);
  assert.match(portal, /continueAfterAuthentication/);
  assert.match(auth, /VITE_SUPABASE_URL/);
  assert.match(auth, /VITE_SUPABASE_PUBLISHABLE_KEY/);
  for (const entry of ["account.html", "login.html", "workspace.html", "candidate-workspace.html"]) assert.ok(vite.includes('"' + entry + '"'), "Missing Vite page entry " + entry);
});

test("central account supports Careers return and product sign-in", () => {
  assert.match(portal, /"careers"/);
  assert.match(portal, /returnTo/);
  assert.match(portal, /\/api\/sso\/authorize/);
  assert.match(portal, /Preview services freely, then sign in or create your free account/);
});
