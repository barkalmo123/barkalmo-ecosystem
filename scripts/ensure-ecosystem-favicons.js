import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve("dist");
const excluded = new Set(["family-system", "barkalmo-db", "money-market"]);
let updated = 0;
let preserved = 0;

async function walk(dir) {
  let entries;
  try { entries = await readdir(dir, { withFileTypes: true }); }
  catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }

  for (const entry of entries) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!excluded.has(entry.name)) await walk(file);
      continue;
    }
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith(".html")) continue;

    let html = await readFile(file, "utf8");
    // Keep an explicit service/product icon whenever one is already configured.
    if (/<link\\b(?=[^>]*\\brel\\s*=\\s*["'][^"']*(?:^|\\s)(?:icon|shortcut icon|apple-touch-icon)(?:\\s|$)[^"']*["'])[^>]*>/i.test(html)) {
      preserved++;
      continue;
    }
    if (!/<head\\b[^>]*>/i.test(html)) continue;

    html = html.replace(/<head\\b[^>]*>/i, match =>
      match + '\\n<link rel="icon" type="image/svg+xml" href="/favicon.svg">\\n<link rel="shortcut icon" href="/favicon.svg">');
    await writeFile(file, html, "utf8");
    updated++;
  }
}

await walk(root);
console.log(`Ecosystem favicon fallback: added to ${updated} HTML pages; preserved ${preserved} existing service icons.`);
