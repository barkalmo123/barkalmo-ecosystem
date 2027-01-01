import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../public/digital/index.html", import.meta.url), "utf8");
const currentPaths = [
  "/digital/community/", "/digital/lms-school/", "/digital/careers/", "/digital/code-studio/",
  "/digital/business-commerce/", "/digital/investor-platform/", "/digital/ai/", "/digital/academy/",
  "/digital/hybrid-cyber/", "/digital/website-builder/", "/digital/ecommerce-builder/",
  "/digital/portfolio-builder/", "/digital/creative-studio/", "/digital/cinema-studio/",
  "/digital/cybersecurity/", "/digital/data-analysis-classroom/", "/digital/data-analytics/",
  "/digital/digital-marketing/", "/digital/web-development/", "/digital/software-development/",
  "/digital/professional-services/"
];

test("public Digital directory includes every current customer-facing module", () => {
  for (const path of currentPaths) {
    const local = 'href="' + path + '"';
    const api = 'href="https://barkalmo-ecosystem-api.onrender.com' + path + '"';
    assert.ok(html.includes(local) || html.includes(api), "Missing directory card for " + path);
  }
  assert.equal((html.match(/class="module-card"/g) || []).length, 21);
});

test("public Digital directory removes retired standalone Ordering and Ride Booking cards", () => {
  assert.doesNotMatch(html, /href="\/digital\/ordering\//);
  assert.doesNotMatch(html, /href="\/digital\/rides\//);
  assert.match(html, /Business Commerce/);
});

test("directory clearly marks Investor Platform as paused and excludes private workspaces", () => {
  assert.match(html, /Investor Platform/);
  assert.match(html, /New investment applications, deposits, contributions and loan activity remain disabled/);
  assert.doesNotMatch(html, /href="\/digital\/(?:hr-workspace|payroll|company-finance|admin-accounts)\//);
});

test("directory search filters module cards accessibly", () => {
  assert.match(html, /id="module-search"/);
  assert.match(html, /aria-live="polite"/);
  assert.match(html, /card\.hidden=!match/);
});
