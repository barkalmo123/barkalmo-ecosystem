import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolveStaticModulePath } from "../src/platform/static-module-paths.js";

test("Code Studio is served from the first-party Ecosystem directory", () => {
  assert.deepEqual(resolveStaticModulePath("/digital/code-studio/"), {
    prefix: "/digital/code-studio",
    kind: "entry",
    targetPath: "/digital/code-studio/index.html",
    entryPath: "/digital/code-studio/index.html",
    suffix: "/",
    moduleId: "code-studio"
  });
  const assets = resolveStaticModulePath("/digital/code-studio/assets/index.js");
  assert.equal(assets.kind, "file");
  assert.equal(assets.targetPath, "/digital/code-studio/assets/index.js");
});

test("Code Studio cloud execution uses the same-origin Ecosystem API, not a module host", async () => {
  const source = await readFile(new URL("../products/code-studio/source/src/lib/cloud.js", import.meta.url), "utf8");
  assert.match(source, /fetch\(RUNTIME_API_BASE\+path/);
  assert.match(source, /const RUNTIME_API_BASE=""/);
  assert.match(source, /credentials:"same-origin"/);
  assert.match(source, /\/api\/code-studio\/runtime\/jobs/);
  assert.doesNotMatch(source, /https:\/\/barkalmo-ecosystem-api\.onrender\.com/);
  assert.doesNotMatch(source, /https:\/\/[^"']+\.onrender\.com/);
});
