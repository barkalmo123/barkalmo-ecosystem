import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const catalogue=JSON.parse(readFileSync(new URL("../config/website-templates.example.json",import.meta.url),"utf8"));

test("website template catalogue has unique named templates", () => {
  assert.equal(catalogue.schemaVersion, "1.0.0");
  assert.ok(catalogue.templates.length >= 3);
  const ids = catalogue.templates.map(template => template.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const template of catalogue.templates) {
    assert.ok(template.name);
    assert.ok(template.category);
    assert.ok(template.html.includes("{{headline}}"));
    assert.ok(template.html.includes("{{description}}"));
    assert.ok(template.contentFields.headline);
    assert.ok(template.contentFields.description);
    assert.ok(template.contentFields.button);
    assert.equal(typeof template.css, "string");
    assert.equal(typeof template.js, "string");
  }
});

test("starter templates include business, portfolio and landing page categories", () => {
  const categories = new Set(catalogue.templates.map(template => template.category));
  assert.ok(categories.has("Business"));
  assert.ok(categories.has("Portfolio"));
  assert.ok(categories.has("Landing page"));
});
