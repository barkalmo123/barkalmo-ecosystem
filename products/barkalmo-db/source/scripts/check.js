#!/usr/bin/env node
// Syntax-checks every JavaScript, Python and PHP source file in the project.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const skip = new Set(["node_modules", "rollback", "data", ".git", "__pycache__"]);
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p); else files.push(p);
  }
})(root);

let failed = 0, checked = 0;
const run = (label, cmd, args, input) => {
  const r = spawnSync(cmd, args, { encoding: "utf8", input });
  checked++;
  if (r.status !== 0) { failed++; console.error(`FAIL ${label}\n${r.stderr || r.stdout}`); }
};
for (const f of files) {
  const rel = path.relative(root, f);
  if (/\.(js|mjs)$/.test(f)) {
    if (f.includes(`${path.sep}public${path.sep}assets${path.sep}`)) run(rel, process.execPath, ["--input-type=module", "--check"], fs.readFileSync(f)); // browser ES modules
    else run(rel, process.execPath, ["--check", f]);
  }
}
const py = spawnSync("python3", ["--version"]);
if (py.status === 0) {
  for (const f of files.filter(f => f.endsWith(".py"))) run(path.relative(root, f), "python3", ["-m", "py_compile", f]);
} else console.warn("SKIPPED python checks: python3 not found");
const php = spawnSync("php", ["--version"]);
if (php.status === 0) {
  for (const f of files.filter(f => f.endsWith(".php"))) run(path.relative(root, f), "php", ["-l", f]);
} else console.warn(`SKIPPED PHP lint (${files.filter(f => f.endsWith(".php")).length} files): php is not installed in this environment`);
for (const f of files.filter(f => f.endsWith(".json") && !f.includes("rollback"))) {
  checked++;
  try { JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { failed++; console.error(`FAIL ${path.relative(root, f)}: ${e.message}`); }
}
console.log(`${checked - failed}/${checked} checks passed`);
process.exit(failed ? 1 : 0);
