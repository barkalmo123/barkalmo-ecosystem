import { cp, copyFile, mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { STATIC_MODULE_ALIASES } from "../src/platform/static-module-paths.js";
import { rewriteModuleText } from "../src/platform/module-path-proxy.js";

const TEXT_TYPES = Object.freeze({
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8"
});

const SOURCE_MODULES = Object.freeze({
  careers: "careers",
  community: "community",
  "lms-school": "lms-school",
  ordering: "ordering",
  "investor-platform": "money-market"
});

function rewriteHtmlAssetAttributes(html, prefix) {
  let rewritten = String(html).replace(
    /(\b(?:href|src|action|poster|data-[\w-]+)\s*=\s*["'])\/(?!\/)([^"']*)(["'])/gi,
    (match, start, path, end) => {
      const cleanPath = path.split(/[?#]/, 1)[0];
      if (cleanPath === prefix || cleanPath.startsWith(prefix + "/") || cleanPath === "/digital" || cleanPath.startsWith("/digital/")) return match;
      return start + prefix + "/" + path + end;
    }
  );
  rewritten = rewritten.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, block =>
    block.replace(/<style(\b[^>]*)>([\s\S]*?)<\/style>/i, (whole, attrs, css) =>
      "<style" + attrs + ">" + rewriteModuleText(css, "text/css; charset=utf-8", prefix) + "</style>"
    )
  );
  if (!/<base\b/i.test(rewritten)) {
    rewritten = rewritten.replace(/<head\b[^>]*>/i, head => head + '<base href="' + prefix + '/">');
  }
  return rewritten;
}

async function rewritePackagedFiles(directory, prefix) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      await rewritePackagedFiles(path, prefix);
      continue;
    }
    const extension = extname(entry.name).toLowerCase();
    const contentType = TEXT_TYPES[extension];
    if (extension !== ".html" && !contentType) continue;
    const source = await readFile(path, "utf8");
    const rewritten = extension === ".html" ? rewriteHtmlAssetAttributes(source, prefix) : rewriteModuleText(source, contentType, prefix);
    await writeFile(path, rewritten, "utf8");
  }
}

async function copySharedAssets(distRoot, destination) {
  const assets = join(distRoot, "assets");
  if (existsSync(assets)) await cp(assets, join(destination, "assets"), { recursive: true, force: true });
  for (const filename of ["barkalmo-logo.svg", "favicon.ico", "favicon.svg"]) {
    const source = join(distRoot, filename);
    if (existsSync(source)) await copyFile(source, join(destination, filename));
  }
}

export async function packageFirstPartyModules({
  sourceRoot = resolve("products"),
  publicRoot = resolve("public"),
  distRoot = resolve("dist"),
  moduleAliases = STATIC_MODULE_ALIASES
} = {}) {
  for (const [prefix, sourceEntry] of Object.entries(moduleAliases)) {
    if (prefix === "/digital") continue;
    const moduleId = prefix.slice("/digital/".length);
    const destination = join(distRoot, "digital", moduleId);
    await mkdir(destination, { recursive: true });

    const sourceFolder = SOURCE_MODULES[moduleId];
    if (sourceFolder) {
      const source = join(sourceRoot, sourceFolder, "source", "public");
      if (!existsSync(source)) throw new Error("Missing first-party module source directory: " + source);
      await cp(source, destination, { recursive: true, force: true });
      await copySharedAssets(distRoot, destination);
      const sharedLogo = join(source, "barkalmo-logo.svg");
      if (moduleId === "community" && existsSync(sharedLogo)) {
        await copyFile(sharedLogo, join(destination, "barkalmo-logo.svg"));
      }
      await rewritePackagedFiles(destination, prefix);
      continue;
    }

    const relativeEntry = sourceEntry.startsWith("/") ? sourceEntry.slice(1) : sourceEntry;
    const sourcePath = join(distRoot, relativeEntry);
    if (!existsSync(sourcePath)) {
      throw new Error("Missing built entry for " + prefix + ": " + sourcePath);
    }
    const info = await stat(sourcePath);
    if (info.isDirectory()) {
      // Some module routes are already emitted at their final destination.
      // Copying a directory onto itself throws ERR_FS_CP_EINVAL in Node.
      if (resolve(sourcePath) !== resolve(destination)) {
        await cp(sourcePath, destination, { recursive: true, force: true });
      }
    } else {
      const sourceDirectory = dirname(sourcePath);
      if (relativeEntry.includes("/") && sourceDirectory !== distRoot && existsSync(sourceDirectory)) {
        // Avoid the same self-copy for a file already inside its module directory.
        if (resolve(sourceDirectory) !== resolve(destination)) {
          await cp(sourceDirectory, destination, { recursive: true, force: true });
        }
      } else {
        await copyFile(sourcePath, join(destination, "index.html"));
      }
    }
  }
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
if (invokedPath && import.meta.url === pathToFileURL(invokedPath).href) {
  packageFirstPartyModules().then(() => {
    console.log("Packaged all registered digital module routes under dist/digital/");
  }).catch(error => {
    console.error(error);
    process.exitCode = 1;
  });
}
