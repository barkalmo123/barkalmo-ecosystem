import { cp, copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { rewriteModuleText } from "../src/platform/module-path-proxy.js";

const TEXT_TYPES = Object.freeze({
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8"
});

async function rewritePackagedFiles(directory, prefix) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      await rewritePackagedFiles(path, prefix);
      continue;
    }
    const contentType = TEXT_TYPES[extname(entry.name).toLowerCase()];
    if (!contentType) continue;
    const source = await readFile(path, "utf8");
    await writeFile(path, rewriteModuleText(source, contentType, prefix), "utf8");
  }
}

export async function packageFirstPartyModules({
  sourceRoot = resolve("products"),
  publicRoot = resolve("public"),
  distRoot = resolve("dist")
} = {}) {
  const modules = [
    { id: "lms-school", source: join(sourceRoot, "lms-school", "source", "public") },
    { id: "community", source: join(sourceRoot, "community", "source", "public") }
  ];

  for (const module of modules) {
    if (!existsSync(module.source)) {
      throw new Error("Missing first-party module source directory: " + module.source);
    }
    const destination = join(distRoot, "digital", module.id);
    await mkdir(dirname(destination), { recursive: true });
    await cp(module.source, destination, { recursive: true, force: true });
    await rewritePackagedFiles(destination, "/digital/" + module.id);
    if (module.id === "community") {
      const sharedLogo = join(publicRoot, "barkalmo-logo.svg");
      if (existsSync(sharedLogo)) {
        await copyFile(sharedLogo, join(destination, "barkalmo-logo.svg"));
      }
    }
  }
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
if (invokedPath && import.meta.url === pathToFileURL(invokedPath).href) {
  packageFirstPartyModules().then(() => {
    console.log("Packaged LMS School and Community under dist/digital/");
  }).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
