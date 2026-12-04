import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { packageFirstPartyModules } from "../scripts/package-first-party-modules.js";

test("LMS School and Community are emitted beneath their public /digital directories", async () => {
  const root = await mkdtemp(join(tmpdir(), "barkalmo-module-package-"));
  try {
    const products = join(root, "products");
    const publicRoot = join(root, "public");
    const dist = join(root, "dist");
    const builtService = join(dist, "services", "cybersecurity");
    const lms = join(products, "lms-school", "source", "public");
    const community = join(products, "community", "source", "public");
    await mkdir(lms, { recursive: true });
    await mkdir(community, { recursive: true });
    await mkdir(publicRoot, { recursive: true });
    await mkdir(builtService, { recursive: true });
    await writeFile(join(builtService, "index.html"), "<!doctype html><title>Cybersecurity service</title>");
    await writeFile(join(lms, "index.html"), '<html><head><base href="/digital/lms-school/"><link href="/theme.css"></head><body><script src="/api.js"></script></body></html>');
    await writeFile(join(lms, "theme.css"), "body{background:url('/school-bg.png')}");
    await writeFile(join(community, "index.html"), '<html><head><link rel="manifest" href="/manifest.webmanifest"><link href="/barkalmo-ecosystem-theme.css"></head><body><script src="/sw.js"></script></body></html>');
    await writeFile(join(community, "manifest.webmanifest"), '{"start_url":"/digital/community/","icons":[{"src":"/barkalmo-logo.svg"}]}');
    await writeFile(join(community, "sw.js"), "const SHELL=['/digital/community/'];");
    await writeFile(join(community, "app.js"), "const apiPath = '/api/groups';");
    await writeFile(join(community, "barkalmo-logo.svg"), "<svg/>");

    await packageFirstPartyModules({ sourceRoot: products, publicRoot, distRoot: dist, moduleAliases: { "/digital/lms-school": "/unused-lms-entry", "/digital/community": "/unused-community-entry", "/digital/cybersecurity": "/services/cybersecurity/index.html" } });

    const serviceHtml = await readFile(join(dist, "digital", "cybersecurity", "index.html"), "utf8");
    assert.match(serviceHtml, /Cybersecurity service/);
    const lmsHtml = await readFile(join(dist, "digital", "lms-school", "index.html"), "utf8");
    assert.match(lmsHtml, /href="\/digital\/lms-school\/theme\.css"/);
    assert.match(lmsHtml, /src="\/digital\/lms-school\/api\.js"/);
    const communityHtml = await readFile(join(dist, "digital", "community", "index.html"), "utf8");
    assert.match(communityHtml, /href="\/digital\/community\/manifest\.webmanifest"/);
    assert.match(communityHtml, /href="\/digital\/community\/barkalmo-ecosystem-theme\.css"/);
    assert.match(communityHtml, /src="\/digital\/community\/sw\.js"/);
    const manifest = await readFile(join(dist, "digital", "community", "manifest.webmanifest"), "utf8");
    assert.match(manifest, /"src":"\/digital\/community\/barkalmo-logo\.svg"/);
    await readFile(join(dist, "digital", "community", "barkalmo-logo.svg"), "utf8");
    const communityJs = await readFile(join(dist, "digital", "community", "app.js"), "utf8");
    assert.equal(communityJs, "const apiPath = '/api/groups';", "module JavaScript must not be rewritten independently of its API base");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("packager fails closed when a required module source is missing", async () => {
  const root = await mkdtemp(join(tmpdir(), "barkalmo-module-package-missing-"));
  try {
    await assert.rejects(
      packageFirstPartyModules({ sourceRoot: join(root, "products"), publicRoot: join(root, "public"), distRoot: join(root, "dist"), moduleAliases: { "/digital/lms-school": "/unused-lms-entry" } }),
      /Missing first-party module source directory/
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
