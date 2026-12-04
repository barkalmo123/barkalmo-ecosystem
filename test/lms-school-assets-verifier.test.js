import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const verifier = fileURLToPath(new URL("../scripts/verify-lms-school-assets.js", import.meta.url));

function runVerifier(html, assets = []) {
  const cwd = mkdtempSync(join(tmpdir(), "lms-assets-"));
  try {
    const publicDir = join(cwd, "dist", "lms-school");
    mkdirSync(publicDir, { recursive: true });
    writeFileSync(join(publicDir, "index.html"), html);
    for (const asset of assets) {
      const path = join(publicDir, asset);
      mkdirSync(join(path, ".."), { recursive: true });
      writeFileSync(path, "asset");
    }
    return spawnSync(process.execPath, [verifier], { cwd, encoding: "utf8" });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

test("LMS asset verifier ignores runtime template expressions and validates static assets", () => {
  const result = runVerifier(
    '<img src="${user.avatar}"><link rel="stylesheet" href="theme.css">',
    ["theme.css"]
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /1 static local references/);
});

test("LMS asset verifier still fails for a missing static local asset", () => {
  const result = runVerifier('<script src="missing.js"></script>');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Missing packaged LMS School asset: missing.js/);
});
