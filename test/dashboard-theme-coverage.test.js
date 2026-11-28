import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dashboardPage = /^(?:admin-|.*dashboard.*|.*workspace.*|.*portal.*|finance-|hr-|employee-|team-|payroll-|merchant-|customer-care|hybrid-cyber|professional-services|academy-(?:billing|certificate|enrolments|finance|operations|sessions)|lms-schools|website-publications|account-security|account\\.html|builder\\.html|studio\\.html|service-request\\.html)/i;

test("all first-party dashboard pages load the shared Barkalmo dashboard theme", () => {
  const root = process.cwd();
  const pages = readdirSync(root).filter(name => name.endsWith(".html") && dashboardPage.test(name));
  assert.ok(pages.length >= 35, "dashboard coverage should include the current first-party workspace set");
  const missing = pages.filter(name => !readFileSync(join(root, name), "utf8").includes('href="/src/dashboard-theme.css"'));
  assert.deepEqual(missing, [], "every dashboard must inherit the shared layout and component styling");
});

test("shared dashboard theme preserves the existing Barkalmo brand palette", () => {
  const css = readFileSync(join(process.cwd(), "src/dashboard-theme.css"), "utf8");
  for (const token of ["--bk-bg:", "--bk-surface:", "--bk-ink:", "--bk-purple:", "--bk-line:"]) {
    assert.ok(css.includes(token), `missing established brand token: ${token}`);
  }
  assert.match(css, /Shared dashboard composition layer/);
  assert.match(css, /backdrop-filter:blur/);
});
