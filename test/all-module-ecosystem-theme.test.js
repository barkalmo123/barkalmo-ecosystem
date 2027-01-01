// Contract includes module-relative LMS theme loading for the /digital/lms-school base path.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const modules = [
  {
    name: "Careers",
    entry: "products/careers/source/public/index.html",
    theme: "products/careers/source/public/barkalmo-ecosystem-theme.css",
    reference: "/barkalmo-ecosystem-theme.css",
  },
  {
    name: "Ordering and Rides",
    entry: "products/ordering/source/public/index.html",
    theme: "products/ordering/source/public/barkalmo-ecosystem-theme.css",
    reference: "/barkalmo-ecosystem-theme.css",
  },
  {
    name: "Money Market",
    entry: "products/money-market/source/public/index.html",
    theme: "products/money-market/source/public/barkalmo-ecosystem-theme.css",
    reference: "/barkalmo-ecosystem-theme.css",
  },
  {
    name: "Community Hub",
    entry: "products/community/source/public/index.html",
    theme: "products/community/source/public/barkalmo-ecosystem-theme.css",
    reference: "/barkalmo-ecosystem-theme.css",
  },
  {
    name: "LMS School",
    entry: "products/lms-school/source/public/index.html",
    theme: "products/lms-school/source/public/barkalmo-ecosystem-theme.css",
    reference: "href=\"barkalmo-ecosystem-theme.css\"",
  },
];

for (const module of modules) {
  test(`${module.name} loads the first-party Ecosystem theme`, () => {
    assert.ok(read(module.entry).includes(module.reference), `${module.name} entry must load its shared theme`);
    const theme = read(module.theme).toLowerCase();
    for (const token of ["#12345b", "#087f9a", "#13a7aa"]) {
      assert.ok(theme.includes(token), `${module.name} theme is missing ${token}`);
    }
  });
}

test("Code Studio imports the shared Ecosystem theme into its application bundle", () => {
  const app = read("products/code-studio/source/src/App.jsx");
  const theme = read("products/code-studio/source/src/ecosystem-theme.css").toLowerCase();
  assert.ok(app.includes('ecosystem-theme.css'));
  for (const token of ["#12345b", "#087f9a", "#13a7aa"]) {
    assert.ok(theme.includes(token), `Code Studio theme is missing ${token}`);
  }
});

test("Ordering alias uses the Ecosystem theme and redirects to unified Business Commerce", () => {
  const html = read("products/ordering/source/public/index.html");
  assert.match(html, /barkalmo-ecosystem-theme\.css/);
  assert.match(html, /background:#087f9a/i);
  assert.match(html, /window\.location\.replace\("\/digital\/business-commerce\/"\)/);
});

test("Careers and Money Market do not require remote Google Fonts", () => {
  for (const path of [
    "products/careers/source/public/index.html",
    "products/money-market/source/public/index.html",
  ]) {
    assert.doesNotMatch(read(path), /fonts\.googleapis\.com|fonts\.gstatic\.com/i, path);
  }
});
