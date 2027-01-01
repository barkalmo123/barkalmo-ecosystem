import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, access, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { prunePublicPreview } from "../scripts/prune-public-preview.js";

test("public preview retains candidate pages under digital routes and prunes administration pages", async () => {
  const root = await mkdtemp(join(tmpdir(), "barkalmo-preview-"));
  try {
    await mkdir(join(root, "digital", "admin-accounts"), { recursive: true });
    await mkdir(join(root, "digital", "account.html"), { recursive: true });
    await mkdir(join(root, "digital", "candidate-workspace.html"), { recursive: true });
    await mkdir(join(root, "digital", "careers", "recruiter"), { recursive: true });
    await mkdir(join(root, "account.html", "entry"), { recursive: true });
    await mkdir(join(root, "candidate-workspace.html"), { recursive: true });
    await writeFile(join(root, "account.html", "entry", "account.html"), "<html>account</html>");
    await writeFile(join(root, "candidate-workspace.html", "index.html"), "<html>candidate</html>");
    await writeFile(join(root, "admin-accounts.html"), "<html>private admin</html>");
    await writeFile(join(root, "digital", "admin-accounts", "index.html"), "<html>private admin</html>");
    await writeFile(join(root, "digital", "careers", "recruiter", "index.html"), "<html>private recruiter</html>");

    await prunePublicPreview(root);

    assert.equal(await readFile(join(root, "digital", "account.html"), "utf8"), "<html>account</html>");
    assert.equal(await readFile(join(root, "digital", "candidate-workspace.html"), "utf8"), "<html>candidate</html>");
    assert.match(await readFile(join(root, "admin-accounts.html"), "utf8"), /Not found/);
    assert.match(await readFile(join(root, "digital", "admin-accounts", "index.html"), "utf8"), /Not found/);
    assert.match(await readFile(join(root, "digital", "careers", "recruiter", "index.html"), "utf8"), /Not found/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
