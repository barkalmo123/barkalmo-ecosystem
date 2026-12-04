import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve, sep } from "node:path";

const root = resolve("dist/lms-school");
const entry = resolve(root, "index.html");
assert.ok(existsSync(entry), "LMS School portal entry must be packaged at dist/lms-school/index.html");

const html = readFileSync(entry, "utf8");
const references = [...html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)]
  .map(match => match[1])
  // Inline application templates may contain runtime expressions such as ${user.avatar};
  // these are not build-time asset paths and must be resolved by the running application.
  .filter(value => value && !/\$\{[^}]*\}|\{\{[^}]*\}\}/.test(value))
  .filter(value => !/^(?:[a-z]+:|\/|#)/i.test(value));

for (const reference of references) {
  const pathname = decodeURIComponent(reference.split(/[?#]/, 1)[0]);
  if (!pathname) continue;
  const target = resolve(root, pathname);
  assert.ok(target === root || target.startsWith(root + sep), "LMS asset escapes its packaged directory: " + reference);
  assert.ok(existsSync(target), "Missing packaged LMS School asset: " + reference);
}

console.log("LMS School public assets verified:", references.length, "static local references");
