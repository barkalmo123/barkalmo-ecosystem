import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prunePublicPreview } from "../scripts/prune-public-preview.js";

test("public preview pruning removes private admin and HR HTML and aliases only", async () => {
  const root = await mkdtemp(join(tmpdir(), "barkalmo-preview-"));
  try {
    await mkdir(join(root, "digital", "admin-control-centre"), { recursive: true });
    await mkdir(join(root, "digital", "careers", "recruiter"), { recursive: true });
    await mkdir(join(root, "digital", "cinema-studio"), { recursive: true });
    await writeFile(join(root, "admin-dashboard.html"), "private");
    await writeFile(join(root, "hr-workspace.html"), "private");
    await writeFile(join(root, "digital", "admin-control-centre", "index.html"), "private");
    await writeFile(join(root, "digital", "careers", "recruiter", "index.html"), "private");
    await writeFile(join(root, "digital", "cinema-studio", "index.html"), "public");
    await writeFile(join(root, "index.html"), "public");
    await writeFile(join(root, "account.html"), "account");
    await writeFile(join(root, "candidate-workspace.html"), "candidate");
    const removed = await prunePublicPreview(root);
    assert.ok(removed.includes("admin-dashboard.html"));
    assert.ok(removed.includes("hr-workspace.html"));
    assert.ok(removed.includes("digital/careers/recruiter"));
    assert.match(await readFile(join(root, "admin-dashboard.html"), "utf8"), /Not found/);
    assert.match(await readFile(join(root, "digital", "admin-control-centre", "index.html"), "utf8"), /Not found/);
    assert.match(await readFile(join(root, "digital", "careers", "recruiter", "index.html"), "utf8"), /Not found/);
    assert.equal(await readFile(join(root, "digital", "cinema-studio", "index.html"), "utf8"), "public");
    assert.equal(await readFile(join(root, "index.html"), "utf8"), "public");
    assert.equal(await readFile(join(root, "digital", "account.html"), "utf8"), "account");
    assert.equal(await readFile(join(root, "digital", "candidate-workspace.html"), "utf8"), "candidate");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
