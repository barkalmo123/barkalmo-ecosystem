import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(new URL("../.github/workflows/smoke-test-unified-products.yml", import.meta.url), "utf8");

test("Careers smoke test validates its unified module base path, not a hard-coded host", () => {
  assert.match(workflow, /check_same_digital_path .*\/digital\/careers/);
  assert.match(workflow, /<base href="\/digital\/careers\/">/);
  assert.doesNotMatch(workflow, /grep -q 'https:\/\/barkalmo-ecosystem-api\.onrender\.com\/digital\/careers'/);
});
