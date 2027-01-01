import { copyFile, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const PRIVATE_HTML = /^(?:admin(?:-[a-z0-9-]+)?|hr-[a-z0-9-]+|finance-dashboard|employee-dashboard|merchant-finance-operations|hybrid-cyber-(?:admin|operations|care-admin|content-admin)|customer-care-admin|academy-(?:operations|enrolments|sessions|billing|finance|billing-admin)|admin-ride-(?:drivers|operations))\.html$/i;
const PRIVATE_ROOT_ENTRIES = Object.freeze(["careers/recruiter"]);
const PRIVATE_NOT_FOUND_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Not found | Barkalmo</title></head><body><main><h1>Not found</h1><p>This page is not available in the public preview.</p><a href="/digital/">Return to Barkalmo Digital</a></main></body></html>`;
const PRIVATE_DIGITAL_ENTRIES = Object.freeze([
  "careers/recruiter",
  "admin-control-centre", "team-operations", "admin-accounts", "admin-permissions",
  "admin-audit", "admin-organization", "admin-employees", "admin-departments",
  "admin-employee-lifecycle", "admin-workforce", "admin-module-availability.html",
  "hr-workspace", "payroll", "company-finance", "employee-self-service"
]);

async function findHtmlEntry(path) {
  let entries;
  try {
    entries = await readdir(path, { withFileTypes: true });
  } catch (error) {
    if (error?.code === "ENOTDIR") return path;
    throw error;
  }
  const html = entries.find(entry => entry.isFile() && /\.html$/i.test(entry.name));
  if (html) return join(path, html.name);
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const nested = await findHtmlEntry(join(path, entry.name));
    if (nested) return nested;
  }
  return null;
}

export async function prunePublicPreview(distRoot = resolve("dist")) {
  if (!existsSync(distRoot)) throw new Error("Public preview build directory does not exist: " + distRoot);
  const removed = [];
  const privateRootPages = [];
  for (const name of await readdir(distRoot)) {
    if (PRIVATE_HTML.test(name)) {
      await rm(join(distRoot, name), { recursive: true, force: true });
      removed.push(name);
      privateRootPages.push(name);
    }
  }
  for (const entry of PRIVATE_ROOT_ENTRIES) {
    await rm(join(distRoot, entry), { recursive: true, force: true });
    removed.push(entry);
  }
  // The Careers recruiter workspace is also emitted at the legacy root alias.
  const legacyRecruiter = join(distRoot, "careers", "recruiter");
  await rm(legacyRecruiter, { recursive: true, force: true });
  removed.push("careers/recruiter");
  const digitalRoot = join(distRoot, "digital");
  for (const entry of PRIVATE_DIGITAL_ENTRIES) {
    const target = join(digitalRoot, entry);
    await rm(target, { recursive: true, force: true });
    removed.push("digital/" + entry);
  }
  // Keep explicit not-found shells at private paths so static-host fallbacks
  // cannot reveal an administrator page when a route is requested directly.
  for (const page of privateRootPages) {
    await writeFile(join(distRoot, page), PRIVATE_NOT_FOUND_HTML, "utf8");
  }
  for (const entry of PRIVATE_DIGITAL_ENTRIES) {
    const target = join(digitalRoot, entry);
    if (entry.toLowerCase().endsWith(".html")) {
      await writeFile(target, PRIVATE_NOT_FOUND_HTML, "utf8");
    } else {
      await mkdir(target, { recursive: true });
      await writeFile(join(target, "index.html"), PRIVATE_NOT_FOUND_HTML, "utf8");
    }
  }
  // Static preview hosting does not run the API server route resolver. Publish
  // explicit candidate-facing aliases so these pages work under /digital/.
  await mkdir(digitalRoot, { recursive: true });
  for (const page of ["account.html", "candidate-workspace.html"]) {
    const source = join(distRoot, page);
    if (!existsSync(source)) throw new Error("Required public preview page is missing: " + page);
    const sourceFile = await findHtmlEntry(source);
    if (!sourceFile || !existsSync(sourceFile)) throw new Error("Required public preview page entry is missing: " + page);
    const destination = join(digitalRoot, page);
    // The module packager may already have created a same-named directory.
    // Replace it with the actual `.html` file required by static hosting.
    await rm(destination, { recursive: true, force: true });
    await copyFile(sourceFile, destination);
  }
  return removed;
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
if (invokedPath && import.meta.url === pathToFileURL(invokedPath).href) {
  prunePublicPreview(process.argv[2] ? resolve(process.argv[2]) : resolve("dist"))
    .then(removed => console.log("Pruned " + removed.length + " private page paths from public preview output."))
    .catch(error => { console.error(error); process.exitCode = 1; });
}
