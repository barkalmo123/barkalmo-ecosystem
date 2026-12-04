import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const themePaths = [
  "../products/community/source/public/barkalmo-ecosystem-theme.css",
  "../products/lms-school/source/public/barkalmo-ecosystem-theme.css"
];

test("Community Hub and LMS School use the same Ecosystem theme", async () => {
  const themes = await Promise.all(themePaths.map(path =>
    readFile(new URL(path, import.meta.url), "utf8")
  ));
  assert.equal(themes[0], themes[1], "module theme files must stay visually aligned");
});

test("embedded module themes use Ecosystem brand tokens without remote font dependencies", async () => {
  for (const path of themePaths) {
    const css = await readFile(new URL(path, import.meta.url), "utf8");
    assert.match(css, /--bk-brand-navy:\s*#12345b/i);
    assert.match(css, /--bk-brand-teal:\s*#087f9a/i);
    assert.match(css, /--bk-brand-aqua:\s*#13a7aa/i);
    assert.match(css, /outline:\s*3px solid #075f9b/i);
    assert.match(css, /prefers-reduced-motion:\s*reduce/i);
    assert.doesNotMatch(css, /@import\s+url\s*\(\s*['"]https?:/i);
    assert.doesNotMatch(css, /#(?:7652d6|5536b3|eee8ff)/i);
  }
});
