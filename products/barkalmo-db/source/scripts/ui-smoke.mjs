import { createRequire } from "node:module";
// Playwright is an optional dev tool (not a project dependency). PLAYWRIGHT_DIR = a node_modules folder containing it.
const require = createRequire((process.env.PLAYWRIGHT_DIR || "/opt/npm-tools/node_modules") + "/");
const { chromium } = require("playwright");
import fs from "node:fs"; import os from "node:os"; import path from "node:path";
import { createApp } from "../src/server.js";
import { startMockProvider } from "../test/helpers/mock-oauth.js";
import { startMockAnthropic, text, toolUse } from "../test/helpers/mock-anthropic.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bdb-ui-"));
const mock = await startMockProvider();   // local stand-in for Google/GitHub/Barkalmo (no internet needed)
const anthropic = await startMockAnthropic();   // local stand-in for the AI provider
const app = createApp({ dataDir: dir, jwtSecret: "j".repeat(40), adminEmail: "admin@barkalmo.test", adminPassword: "AdminPassword-12345", silent: true, minFreeBytes: 0, registrationMode: "approval",
  requireEmailConfirmation: true, mail: { transport: "memory", from: "Barkalmo DB <no-reply@barkalmo.test>" }, oauth: { ...mock.credentials, barkalmo: { ...mock.barkalmoCredentials, ...mock.barkalmoExplicit } }, oauthEndpoints: mock.endpoints, allowInsecureOauthEndpoints: true,
  ai: { apiKey: anthropic.apiKey, baseUrl: anthropic.url, model: "claude-test", maxTokens: 512 } });
const port = await app.listen(0); const base = `http://127.0.0.1:${port}`; app.config.publicUrl = base;
const tokenIn = (kind) => new RegExp(`#/${kind}/([\\w-]+)`).exec(app.mailer.outbox.at(-1).text)[1];
const browser = await chromium.launch();
const errors = [];
const watch = page => { page.on("pageerror", e => errors.push("pageerror: " + e.message)); page.on("console", m => { if (["error", "warning"].includes(m.type())) errors.push(`console.${m.type()}: ${m.text()}`); }); };
const results = [];
const ok = (name, cond) => { results.push([name, !!cond]); console.log(cond ? "PASS" : "FAIL", name); };
try {
  // ---- customer portal ----
  const ctx = await browser.newContext(); const p = await ctx.newPage(); watch(p);
  await p.goto(base + "/portal");
  await p.waitForSelector("text=Continue with Google");
  ok("portal: sign-in page offers Google and GitHub (configured providers only)", await p.locator("text=Continue with GitHub").count() === 1);
  await p.click("text=Create an account");
  await p.fill('input[placeholder="Organization name"]', "Portal Test Co");
  await p.fill('input[type=email]', "dev@example.com"); await p.fill('input[type=password]', "correct-horse-battery");
  await p.click("button:has-text('Create account')");
  await p.waitForSelector("h2:has-text('Check your email')");
  ok("portal: sign-up shows 'Check your email' (no automatic sign-in)", app.mailer.outbox.length === 1 && app.mailer.outbox[0].to === "dev@example.com");

  // signing in before confirming is refused with a clear path forward
  await p.click("text=Back to sign in");
  await p.fill('input[type=email]', "dev@example.com"); await p.fill('input[type=password]', "correct-horse-battery");
  await p.click("button:has-text('Sign in')");
  await p.waitForSelector("text=Confirm your email to sign in");
  ok("portal: unconfirmed email cannot sign in; confirmation screen offered", true);
  await p.click("text=Resend confirmation email"); await p.waitForSelector("text=new confirmation email is on its way");
  ok("portal: resend confirmation sends a fresh email", app.mailer.outbox.length === 2);

  // follow the link from the (latest) email
  await p.goto(base + "/portal#/confirm/" + tokenIn("confirm"));
  await p.waitForSelector("h2:has-text('Email confirmed')");
  ok("portal: the emailed confirmation link confirms the address", true);
  await p.click("text=Continue to sign in");
  await p.fill('input[type=email]', "dev@example.com"); await p.fill('input[type=password]', "correct-horse-battery");
  await p.click("button:has-text('Sign in')");
  await p.waitForSelector("text=awaiting administrator approval");
  ok("portal: after confirming, sign-in works (organization still pending approval)", true);

  // ---- admin dashboard ----
  const a = await ctx.newPage(); watch(a);
  await a.goto(base + "/");
  await a.fill('input[type=email]', "admin@barkalmo.test"); await a.fill('input[type=password]', "AdminPassword-12345"); await a.click("text=Sign in");
  await a.waitForSelector("text=organization(s) waiting for approval");
  ok("admin: overview shows pending-approval notice", true);
  ok("admin: engine stat cards render", await a.locator(".stat").count() >= 8);
  await a.click("nav.tabs >> text=Organizations");
  await a.waitForSelector("text=Portal Test Co");
  await a.click("text=Approve / activate"); await a.waitForSelector("text=Organization active");
  ok("admin: approve organization", true);

  // portal: now create project + key + revoke
  await p.reload(); await p.waitForSelector("text=Create project");
  await p.fill('input[placeholder="New project name"]', "UI Project"); await p.click("text=Create project");
  await p.waitForSelector("text=UI Project"); await p.click("text=Open");
  await p.waitForSelector("text=API keys");
  await p.fill('input[placeholder^="Key name"]', "ui-key"); await p.click("button:has-text('Create key')");
  await p.waitForSelector(".keybox");
  const key = (await p.textContent(".keybox")).trim();
  ok("portal: new key shown once and has bdb_live_ prefix", key.startsWith("bdb_live_"));
  const r1 = await fetch(base + "/v1/collections", { headers: { "x-api-key": key } });
  ok("portal-created key works against the API", r1.status === 200);
  p.once("dialog", d => d.accept());
  await p.click("button:has-text('Revoke')"); await p.waitForSelector("text=Key revoked");
  await p.waitForTimeout(300);
  const r2 = await fetch(base + "/v1/collections", { headers: { "x-api-key": key } });
  ok("portal: revoke makes the key fail immediately (401)", r2.status === 401);

  // portal console
  await p.fill("textarea.editor", "INSERT INTO t VALUES {\"a\":1}"); await p.click("button:has-text('Run (Ctrl+Enter)')");
  await p.waitForSelector("text=affected"); ok("portal console: INSERT works for owner", true);
  await p.fill("textarea.editor", "SELECT * FROM t"); await p.click("button:has-text('Run (Ctrl+Enter)')"); await p.waitForSelector("table");
  ok("portal console: SELECT renders a table", await p.locator("table td:has-text('1')").count() > 0);

  // admin storage tab + console + audit
  await a.click("nav.tabs >> text=Storage & recovery"); await a.waitForSelector("text=Write-ahead log");
  await a.click("button:has-text('Create snapshot now')"); await a.waitForSelector("text=Snapshot created");
  ok("admin: snapshot from dashboard", true);
  await a.click("button:has-text('Verify WAL')"); await a.waitForSelector("text=Integrity check");
  ok("admin: integrity check runs", (await a.textContent("pre")).includes('"ok": true'));
  await a.click("nav.tabs >> text=Query console");
  await a.waitForSelector("select option", { state: "attached" });
  await a.fill("textarea", "SHOW COLLECTIONS"); await a.click("button:has-text('Run (Ctrl+Enter)')"); await a.waitForSelector("text=row(s)");
  ok("admin: console executes", true);
  await a.click("nav.tabs >> text=Audit log"); await a.waitForSelector("text=key.revoke");
  ok("admin: audit log shows key.revoke", true);
  // ---- refresh / navigation persistence ----
  const hashOf = pg => new URL(pg.url()).hash;
  const projectHash = hashOf(p);
  ok("portal: project page has its own URL (#/projects/<id>)", /^#\/projects\/prj_/.test(projectHash));
  await p.reload(); await p.waitForSelector("text=API keys");
  ok("portal: REFRESH on a project page stays signed in and on the same project", hashOf(p) === projectHash && await p.locator("text=Usage history").count() > 0);
  await p.click("nav.tabs >> text=Team"); await p.waitForSelector("text=Add member");
  await p.reload(); await p.waitForSelector("text=Add member");
  ok("portal: REFRESH on the Team tab stays on Team", hashOf(p) === "#/team");
  await p.goBack(); await p.waitForSelector("text=API keys");
  ok("portal: Back button returns to the project page", hashOf(p) === projectHash);
  await p.click("text=← All projects"); await p.waitForSelector("text=New project name", { state: "attached" }).catch(() => {});
  await p.waitForSelector("table");
  ok("portal: 'All projects' navigates to the list", hashOf(p) === "#/projects");

  // transient server error while loading the account must NOT sign the user out
  await p.goto(base + "/portal#/team"); await p.waitForSelector("text=Add member");
  let failOnce = true;
  await p.route("**/account/me", route => { if (failOnce) { failOnce = false; route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"temporary glitch"}' }); } else route.continue(); });
  await p.reload(); await p.waitForSelector("text=Your session is still active");
  const stillHasToken = await p.evaluate(() => !!sessionStorage.getItem("bdb_user_token"));
  ok("portal: a 500 while loading shows a retry screen and keeps the session", stillHasToken);
  await p.click("button:has-text('Try again')"); await p.waitForSelector("text=Add member");
  ok("portal: Try again recovers on the same page (Team)", hashOf(p) === "#/team");
  await p.unroute("**/account/me");

  // expired token => clean login screen with an explanation
  const fresh = await ctx.newPage(); watch(fresh);
  await fresh.goto(base + "/portal");
  await fresh.evaluate(() => { const b = btoa(JSON.stringify({ exp: 1 })).replace(/=/g, ""); sessionStorage.setItem("bdb_user_token", "x." + b + ".y"); });
  await fresh.reload(); await fresh.waitForSelector("text=session expired");
  ok("portal: an expired token shows the sign-in screen with an explanation", true);

  // deep link survives the login step
  const deep = await browser.newContext(); const dp = await deep.newPage(); watch(dp);
  await dp.goto(base + "/portal#/account");
  await dp.fill('input[type=email]', "dev@example.com"); await dp.fill('input[type=password]', "correct-horse-battery"); await dp.click("button:has-text('Sign in')");
  await dp.waitForSelector("text=Change password");
  ok("portal: a deep link (#/account) opens the right page right after sign-in", hashOf(dp) === "#/account");
  await deep.close();

  // admin: refresh on tabs and on an opened project
  await a.click("nav.tabs >> text=Storage & recovery"); await a.waitForSelector("text=Write-ahead log");
  await a.reload(); await a.waitForSelector("text=Write-ahead log");
  ok("admin: REFRESH on Storage & recovery stays signed in on that tab", hashOf(a) === "#/storage");
  await a.click("nav.tabs >> text=Projects & keys"); await a.waitForSelector("text=Open");
  await a.click("button:has-text('Open')"); await a.waitForSelector("text=Usage history");
  const adminProjectHash = hashOf(a);
  ok("admin: an opened project has its own URL", /^#\/projects\/prj_/.test(adminProjectHash));
  await a.reload(); await a.waitForSelector("text=Usage history");
  ok("admin: REFRESH on an opened project stays on that project", hashOf(a) === adminProjectHash);
  await a.goBack(); await a.waitForSelector("text=Write-ahead log").catch(() => {});
  ok("admin: Back button works between pages", hashOf(a) !== adminProjectHash);

  // ---- Google sign-in, end to end through the browser ----
  const g = await browser.newContext(); const gp = await g.newPage(); watch(gp);
  await gp.goto(base + "/portal"); await gp.waitForSelector("text=Continue with Google");
  await gp.click("button:has-text('Continue with Google')");
  await gp.waitForSelector("text=awaiting administrator approval");
  ok("Google: 'Continue with Google' signs a brand-new user in and lands on the portal", hashOf(gp) === "#/projects");
  ok("Google: no token or one-time code is left in the address bar", !/oauth/.test(gp.url()));
  await gp.reload(); await gp.waitForSelector("text=awaiting administrator approval");
  ok("Google: refresh keeps the session", true);
  await gp.click("nav.tabs >> text=Account"); await gp.waitForSelector("text=Sign-in methods");
  ok("Google: Account page shows Google and the confirmed email", (await gp.textContent("main")).includes("Google") && (await gp.textContent("main")).includes("email confirmed"));
  await g.close();

  // OAuth failure is explained, not a blank page
  mock.deny = true;
  const d = await browser.newContext(); const dpg = await d.newPage(); watch(dpg);
  await dpg.goto(base + "/portal"); await dpg.click("button:has-text('Continue with GitHub')");
  await dpg.waitForSelector("text=You cancelled the sign-in");
  ok("OAuth: a cancelled provider sign-in shows a friendly message on the sign-in page", true);
  mock.deny = false; await d.close();

  // ---- forgot / reset password through the UI ----
  const f = await browser.newContext(); const fp = await f.newPage(); watch(fp);
  await fp.goto(base + "/portal"); await fp.click("text=Forgot password?");
  await fp.fill('input[type=email]', "dev@example.com"); await fp.click("button:has-text('Send reset link')");
  await fp.waitForSelector("text=we sent a password reset link");
  await fp.goto(base + "/portal#/reset/" + tokenIn("reset")); await fp.waitForSelector("h2:has-text('Choose a new password')");
  await fp.fill('input[type=password]', "brand-new-password-9"); await fp.click("button:has-text('Set password')");
  await fp.waitForSelector("text=Password updated"); await fp.click("text=Continue to sign in");
  await fp.fill('input[type=email]', "dev@example.com"); await fp.fill('input[type=password]', "brand-new-password-9"); await fp.click("button:has-text('Sign in')");
  await fp.waitForSelector("text=Create project, Projects, Team", { state: "attached", timeout: 3000 }).catch(() => {});
  await fp.waitForSelector("nav.tabs");
  ok("portal: forgot-password -> emailed link -> new password -> signed in", true);
  await f.close();

  // admin: members panel shows confirmation state and sign-in methods
  await a.click("nav.tabs >> text=Organizations"); await a.waitForSelector("text=Portal Test Co");
  await a.click("button:has-text('Members'):near(:text('Portal Test Co'))").catch(async () => { await a.locator("button:has-text('Members')").first().click(); });
  await a.waitForSelector("text=Members of");
  ok("admin: members panel lists confirmation status", (await a.textContent("main")).includes("confirmed"));

  // ---- admin: deployment checks, memory stat, backup download ----
  await a.click("nav.tabs >> text=Overview"); await a.waitForSelector("#deploy-checks");
  ok("admin: Overview shows the Deployment checks card", (await a.textContent("#deploy-checks")).includes("mail: memory"));
  ok("admin: Overview shows the memory stat", (await a.textContent("main")).includes("Memory (RSS)"));
  await a.click("nav.tabs >> text=Storage & recovery"); await a.waitForSelector("text=Write-ahead log");
  const [download] = await Promise.all([a.waitForEvent("download"), a.click("button:has-text('Snapshot & download backup')")]);
  const dlPath = await download.path();
  ok("admin: 'Snapshot & download backup' delivers a .tar backup file", /snap-\d{12}\.tar$/.test(download.suggestedFilename()) && fs.statSync(dlPath).size > 1024);
  const { restoreBackup } = await import("./restore-from-backup.js");
  const restoredDir = path.join(os.tmpdir(), "bdb-ui-restore-" + Date.now());
  const restored = restoreBackup({ backup: dlPath, to: restoredDir });
  ok("admin: the downloaded backup restores and verifies", restored.verified && restored.documents > 0);
  fs.rmSync(restoredDir, { recursive: true, force: true });

  // ---- Barkalmo Digital Platform sign-in + member perk ----
  const bctx = await browser.newContext(); const bp = await bctx.newPage(); watch(bp);
  mock.barkalmo.sub = "b-ui-1"; mock.barkalmo.email = "member@example.com"; mock.barkalmo.courses = 2;
  await bp.goto(base + "/portal"); await bp.waitForSelector("text=Continue with Barkalmo Digital Platform");
  ok("Barkalmo: sign-in page offers the platform first and advertises the free storage", (await bp.textContent(".perk")).includes("free database storage") && (await bp.textContent(".perk")).includes("500"));
  await bp.click("button:has-text('Continue with Barkalmo Digital Platform')");
  await bp.waitForSelector("nav.tabs"); await bp.click("nav.tabs >> text=Account"); await bp.waitForSelector("text=Barkalmo Digital Platform member");
  const acctText = await bp.textContent("main");
  ok("Barkalmo: member sees free storage (500 MB + 2 courses x 50 MB) and course count", acctText.includes("600") && acctText.includes("Courses enrolled: 2"));
  ok("Barkalmo: Account links to the platform's courses", await bp.locator("a:has-text('Browse and enroll in courses')").count() === 1);
  await bctx.close();

  // ---- SQL console: scripts, history, saved queries ----
  // the password was reset earlier in this script, which (by design) ended this tab's old session: sign in again
  await p.goto(base + "/portal#/projects"); await p.waitForSelector("button:has-text('Sign in')");
  await p.fill('input[type=email]', "dev@example.com"); await p.fill('input[type=password]', "brand-new-password-9"); await p.click("button:has-text('Sign in')");
  ok("portal: a password reset signs out the older session (and sign-in works again)", await p.waitForSelector("text=UI Project").then(() => true));
  await p.click("text=Open"); await p.waitForSelector("text=SQL console");
  await p.fill("textarea.editor", "INSERT INTO items VALUES {\"_id\":\"i1\",\"name\":\"Pen\"}; INSERT INTO items VALUES {\"_id\":\"i2\",\"name\":\"Book; with semicolon\"}; SELECT * FROM items ORDER BY _id");
  await p.click("button:has-text('Run (Ctrl+Enter)')"); await p.waitForSelector("text=3 statement(s)");
  ok("console: a three-statement script runs and reports each statement", (await p.textContent("main")).includes("3 ran, 0 failed") || (await p.textContent("main")).includes("3 statement(s): 3 ran"));
  ok("console: history lists the statements that were run", await p.locator("select option:has-text('INSERT INTO items')").count() > 0);
  p.once("dialog", d => d.accept("my items query"));
  await p.click("button:has-text('Save')"); await p.waitForSelector("select option:has-text('my items query')", { state: "attached" });
  ok("console: a query can be saved and appears in Saved queries", true);

  // ---- AI assistant: consent, answer with SQL, approval flow, error fixing, diagnosis ----
  await p.waitForSelector("text=I understand");
  ok("AI: the assistant asks for consent before anything is sent", anthropic.requests.length === 0);
  await p.click("button:has-text('I understand')"); await p.waitForSelector("text=Ask before every change", { state: "attached" });
  anthropic.queue.push(text("Try this:\n```sql\nSELECT name FROM items WHERE _id = 'i1'\n```"));
  await p.fill("textarea[placeholder^='Ask anything']", "show me the pen"); await p.click("button:has-text('Send (Ctrl+Enter)')");
  await p.waitForSelector("pre.sql"); await p.click("button:has-text('Use in editor')");
  ok("AI: an answer with SQL can be copied into the editor", (await p.inputValue("textarea.editor")).includes("SELECT name FROM items"));
  anthropic.queue.push(toolUse("run_sql_write", { sql: "INSERT INTO items VALUES {\"_id\":\"i3\",\"name\":\"Ruler\"}", reason: "you asked me to add a ruler" }, "I will add it."), text("The ruler was added."));
  await p.fill("textarea[placeholder^='Ask anything']", "add a ruler item"); await p.click("button:has-text('Send (Ctrl+Enter)')");
  await p.waitForSelector(".approval");
  const dbItem = () => app.engine.find("_sys", "projects", { limit: 5 }).length && [...app.engine.iterate(app.engine.find("_sys", "projects", { limit: 1 })[0]._id, "items")].some(([id]) => id === "i3");
  ok("AI: a change shows an approval card with the exact SQL and is NOT executed yet", (await p.textContent(".approval")).includes("Ruler") && !dbItem());
  await p.click("button:has-text('Approve and run')"); await p.waitForSelector("text=The ruler was added");
  ok("AI: after approval the change runs and the assistant continues", dbItem());
  // a failing statement offers one-click help
  anthropic.queue.push(text("Barkalmo has no GROUP BY; use COUNT(*) per value instead."));
  await p.fill("textarea.editor", "SELECT name, COUNT(*) FROM items GROUP BY name"); await p.click("button:has-text('Run (Ctrl+Enter)')");
  await p.waitForSelector("button:has-text('Ask the AI to fix this')"); await p.click("button:has-text('Ask the AI to fix this')");
  await p.waitForSelector("text=no GROUP BY");
  ok("AI: 'Ask the AI to fix this' sends the failing statement and error", JSON.stringify(anthropic.requests.at(-1).body.messages).includes("GROUP BY"));
  // whole-project diagnosis from the health card
  anthropic.queue.push(toolUse("get_project_health", {}), text("Your project looks healthy."));
  await p.click("button:has-text('Ask the AI to diagnose')"); await p.waitForSelector("text=Your project looks healthy");
  ok("AI: 'Ask the AI to diagnose' uses the health tool", anthropic.toolResults().some(r => /recentErrorGroups/.test(r.content)));
  await p.click("button:has-text('Check project health')"); await p.waitForSelector("text=Clients calling with your keys");
  ok("portal: the project health card renders", true);
  await p.reload(); await p.waitForSelector("text=Your project looks healthy");
  ok("AI: the conversation survives a page refresh", true);

  // strict CSP must not have blocked anything
  const cspProblems = errors.filter(e => /Content Security Policy|Refused to/.test(e));
  ok("no CSP violations in either dashboard", cspProblems.length === 0);
  if (errors.length) console.log("browser messages:", errors);
  ok("no uncaught page errors", !errors.some(e => e.startsWith("pageerror")));
} catch (e) { console.log("FAIL harness:", e.message); results.push(["harness", false]); }
finally { await browser.close(); await app.stop(); await mock.close(); await anthropic.close(); fs.rmSync(dir, { recursive: true, force: true }); }
const failed = results.filter(r => !r[1]).length;
console.log(`\n${results.length - failed}/${results.length} UI checks passed`);
process.exit(failed ? 1 : 0);
