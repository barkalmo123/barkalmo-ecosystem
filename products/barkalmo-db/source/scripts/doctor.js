#!/usr/bin/env node
/**
 * Pre-deployment checklist. Reads the same environment variables as the server and verifies, with REAL credentials:
 *   - secrets, PUBLIC_URL, data directory, memory, proxy settings
 *   - SMTP login (connects, negotiates TLS, authenticates; sends nothing) or Resend key format
 *   - Google / GitHub client ID + secret (the provider's token endpoint tells us whether they are accepted)
 *   - optionally sends a real test email:  --send-test you@example.com
 *
 *   npm run doctor            (or)   node scripts/doctor.js [--send-test addr] [--offline]
 * Run it locally with your production variables, or in the Render shell. Exit code 1 when anything FAILS.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadConfig } from "../src/server.js";
import { createMailer, smtpProbe } from "../src/mailer.js";
import { PROVIDERS } from "../src/oauth.js";
import { containerMemoryLimit } from "../src/sysinfo.js";

const PLACEHOLDERS = ["ChangeThis-Immediately-123!", "replace-with-at-least-32-random-characters"];

export async function runDoctor({ env = process.env, offline = false, sendTest = null, oauthEndpoints = {}, fetchImpl = fetch } = {}) {
  const results = [];
  const add = (level, title, detail = "") => results.push({ level, title, detail });
  let cfg;
  try { cfg = loadConfig(env); } catch (e) { add("FAIL", "Configuration could not be read", e.message); return finish(); }
  const prod = cfg.production;

  // runtime
  const major = Number(process.versions.node.split(".")[0]);
  add(major >= 20 ? "PASS" : "FAIL", `Node.js ${process.version}`, major >= 20 ? "" : "Node 20 or newer is required");

  // secrets
  if (!cfg.jwtSecret || cfg.jwtSecret.length < 32) add("FAIL", "JWT_SECRET", "must be at least 32 random characters (openssl rand -base64 48)");
  else if (PLACEHOLDERS.includes(cfg.jwtSecret)) add("FAIL", "JWT_SECRET", "still the example value from .env.example");
  else add("PASS", "JWT_SECRET", "set");
  if (!cfg.adminEmail) add("FAIL", "ADMIN_EMAIL", "not set");
  if (!cfg.adminPassword || cfg.adminPassword.length < 14) add("FAIL", "ADMIN_PASSWORD", "must be at least 14 characters");
  else if (PLACEHOLDERS.includes(cfg.adminPassword)) add("FAIL", "ADMIN_PASSWORD", "still the example value from .env.example");
  else add("PASS", "ADMIN_PASSWORD", "set");

  // URL
  const publicUrl = cfg.publicUrl || `http://localhost:${cfg.port}`;
  if (prod && !/^https:\/\//.test(cfg.publicUrl)) add("FAIL", "PUBLIC_URL", "must be an https URL in production (e.g. https://db.barkalmo.co.ke)");
  else if (prod && /localhost|127\.0\.0\.1/.test(cfg.publicUrl)) add("FAIL", "PUBLIC_URL", "points at localhost");
  else add("PASS", "PUBLIC_URL", publicUrl + (!env.PUBLIC_URL && env.RENDER_EXTERNAL_URL ? "  (from RENDER_EXTERNAL_URL; set PUBLIC_URL once your custom domain is attached)" : ""));
  if (prod && cfg.corsOrigins.length === 0) add("WARN", "CORS_ORIGINS", "empty: browsers on any website may call the API. Set it to your app origins.");
  if (prod && !cfg.trustProxyHops) add("WARN", "TRUST_PROXY_HOPS", "0. Behind Render's proxy set it to 1, then open Admin → Overview → Deployment checks to confirm the app sees real client addresses.");
  add("INFO", "Registration", `REGISTRATION_MODE=${cfg.registrationMode}, email confirmation ${cfg.requireEmailConfirmation ? "required" : "OFF (not for production)"}`);
  if (prod && !cfg.requireEmailConfirmation) add("WARN", "REQUIRE_EMAIL_CONFIRMATION", "is false in production");

  // data directory
  try {
    fs.mkdirSync(cfg.dataDir, { recursive: true });
    const probe = path.join(cfg.dataDir, `.doctor-${process.pid}`); fs.writeFileSync(probe, "x"); fs.rmSync(probe);
    const legacy = fs.existsSync(path.join(cfg.dataDir, "engine.wal")) && !fs.existsSync(path.join(cfg.dataDir, "wal"));
    if (legacy) add("FAIL", `DATA_DIR ${cfg.dataDir}`, "contains a v0.2 engine.wal. Use a NEW directory (e.g. /var/data/v0.3) and see MIGRATION-v0.2-to-v0.3.md");
    else {
      let free = ""; try { const s = fs.statfsSync(cfg.dataDir); free = `, ${(Number(s.bavail) * Number(s.bsize) / 1e9).toFixed(1)} GB free`; } catch { /* optional */ }
      add("PASS", `DATA_DIR ${cfg.dataDir}`, `writable${free}`);
    }
    if (prod && !/^\/var\/data/.test(path.resolve(cfg.dataDir)) && env.RENDER) add("WARN", "DATA_DIR", "is not under the Render disk mount path (/var/data): data would be lost on every deploy");
  } catch (e) { add("FAIL", `DATA_DIR ${cfg.dataDir}`, `not writable: ${e.message}`); }

  // memory
  const limit = containerMemoryLimit();
  add("INFO", "Memory", `${limit ? `container limit ${(limit / 1048576).toFixed(0)} MB; ` : "no container limit detected; "}documents are held in RAM (about 20-30x their JSON size). Writes are refused above ${cfg.maxMemoryMb ? cfg.maxMemoryMb + " MB (MAX_MEMORY_MB)" : limit && cfg.memoryGuard !== "off" ? Math.floor(limit * 0.85 / 1048576) + " MB (85% of the limit)" : "(no guard configured)"}.`);

  // mail
  const t = cfg.mail.transport;
  if (t === "console") add(prod && cfg.requireEmailConfirmation ? "FAIL" : "WARN", "Mail transport: console", "emails are only printed in the terminal. Configure MAIL_TRANSPORT=smtp or resend for real users.");
  else if (/localhost\.localdomain/.test(cfg.mail.from)) add(prod ? "FAIL" : "WARN", "MAIL_FROM", "is the placeholder address; use an address on a domain verified with your email provider");
  else add("PASS", `MAIL_FROM`, cfg.mail.from);
  if (t === "smtp") {
    if (!cfg.mail.smtp.host) add("FAIL", "SMTP_HOST", "not set");
    else if (offline) add("INFO", "SMTP login", "skipped (--offline)");
    else try { const r = await smtpProbe(cfg.mail.smtp); add("PASS", `SMTP ${cfg.mail.smtp.host}:${cfg.mail.smtp.port}`, `connected${r.tls ? " over TLS" : " (no TLS)"}${r.authenticated ? ", login accepted" : ", no login configured"}`); }
    catch (e) { add("FAIL", `SMTP ${cfg.mail.smtp.host}:${cfg.mail.smtp.port}`, `${e.message}. Check host/port/credentials; if the host blocks outbound SMTP use MAIL_TRANSPORT=resend.`); }
  } else if (t === "resend") {
    if (!/^re_/.test(cfg.mail.resend.apiKey ?? "")) add("FAIL", "RESEND_API_KEY", "missing or not in the expected 're_…' format");
    else add("PASS", "RESEND_API_KEY", "present (validated by sending a test email: --send-test you@example.com)");
  }
  if (sendTest) {
    try { await createMailer({ ...cfg.mail, production: prod }).send({ to: sendTest, subject: "Barkalmo DB test email", text: "If you can read this, outgoing email works.", html: "<p>If you can read this, outgoing email works.</p>" }); add("PASS", `Test email to ${sendTest}`, "accepted by the provider; now check the inbox (and spam folder)"); }
    catch (e) { add("FAIL", `Test email to ${sendTest}`, e.message); }
  }

  // OAuth providers: bad client credentials are rejected by the token endpoint before the (fake) code is even looked at
  for (const [id, c] of Object.entries(cfg.oauth)) {
    if (!c.clientId && !c.clientSecret) { add("INFO", `${PROVIDERS[id].label} sign-in`, "not configured (button hidden)"); continue; }
    if (!c.clientId || !c.clientSecret) { add("FAIL", `${PROVIDERS[id].label} sign-in`, "client ID and secret must both be set"); continue; }
    const callback = `${publicUrl}/auth/${id}/callback`;
    add("INFO", `${PROVIDERS[id].label} redirect URI`, `register exactly: ${callback}`);
    if (offline) continue;
    const def = { ...PROVIDERS[id], ...(id === "barkalmo" ? Object.fromEntries(["issuer", "authUrl", "tokenUrl", "userinfoUrl"].filter(k => c[k]).map(k => [k, c[k]])) : {}), ...(oauthEndpoints[id] ?? {}) };
    if (id === "barkalmo") {
      if (!def.issuer && !(def.authUrl && def.tokenUrl)) { add("FAIL", "Barkalmo Digital Platform sign-in", "set BARKALMO_SSO_ISSUER (OpenID discovery) or both BARKALMO_SSO_AUTH_URL and BARKALMO_SSO_TOKEN_URL"); continue; }
      if (!def.tokenUrl) {
        try { const d = await (await fetchImpl(`${def.issuer.replace(/\/+$/, "")}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(10_000) })).json(); def.tokenUrl = d.token_endpoint; add(d.token_endpoint ? "PASS" : "FAIL", "Barkalmo OpenID discovery", d.token_endpoint ? `found token endpoint ${d.token_endpoint}` : "the issuer's discovery document has no token_endpoint"); }
        catch (e) { add("FAIL", "Barkalmo OpenID discovery", `could not read ${def.issuer}/.well-known/openid-configuration: ${e.message}`); continue; }
        if (!def.tokenUrl) continue;
      }
    }
    try {
      const res = await fetchImpl(def.tokenUrl, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
        body: new URLSearchParams({ grant_type: "authorization_code", code: "doctor-check-not-a-real-code", redirect_uri: callback, client_id: c.clientId, client_secret: c.clientSecret, code_verifier: "x".repeat(43) }).toString(), signal: AbortSignal.timeout(10_000) });
      const body = await res.json().catch(() => ({}));
      const err = body.error;
      if (err === "invalid_client" || err === "incorrect_client_credentials") add("FAIL", `${PROVIDERS[id].label} client credentials`, `rejected by ${PROVIDERS[id].label} (${err}). Re-copy the client ID and secret.`);
      else if (["invalid_grant", "bad_verification_code", "redirect_uri_mismatch", "invalid_request", "unauthorized_client"].includes(err)) add("PASS", `${PROVIDERS[id].label} client credentials`, `accepted by ${PROVIDERS[id].label} (it only rejected the fake code, as expected)`);
      else add("WARN", `${PROVIDERS[id].label} client credentials`, `unexpected response (${res.status} ${err ?? "no error field"}); verify by signing in once with a real account`);
    } catch (e) { add("WARN", `${PROVIDERS[id].label} client credentials`, `could not reach ${PROVIDERS[id].label}: ${e.message}`); }
  }
  // AI assistant: a 1-token call validates both the API key and the model name (costs a fraction of a cent)
  if (cfg.ai.apiKey) {
    add("INFO", "AI assistant", `model ${cfg.ai.model}, ${cfg.ai.baseUrl}`);
    if (prod && !/^https:\/\//.test(cfg.ai.baseUrl)) add("FAIL", "ANTHROPIC_BASE_URL", "must be https in production");
    if (offline) add("INFO", "AI key check", "skipped (--offline)");
    else try {
      const res = await fetchImpl(`${cfg.ai.baseUrl.replace(/\/+$/, "")}/v1/messages`, { method: "POST", headers: { "x-api-key": cfg.ai.apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: JSON.stringify({ model: cfg.ai.model, max_tokens: 1, messages: [{ role: "user", content: "ping" }] }), signal: AbortSignal.timeout(20_000) });
      const body = await res.json().catch(() => ({}));
      if (res.ok) add("PASS", "ANTHROPIC_API_KEY and AI_MODEL", `the provider accepted the key and the model name "${cfg.ai.model}"`);
      else if (res.status === 401 || res.status === 403) add("FAIL", "ANTHROPIC_API_KEY", `rejected by the provider (${res.status}). Create a new key in the Anthropic Console.`);
      else if (res.status === 404 || (res.status === 400 && /model/i.test(JSON.stringify(body)))) add("FAIL", "AI_MODEL", `the provider does not know the model "${cfg.ai.model}". Set AI_MODEL to a model available to your account.`);
      else add("WARN", "AI key check", `unexpected response ${res.status}: ${JSON.stringify(body).slice(0, 160)}`);
    } catch (e) { add("WARN", "AI key check", `could not reach the provider: ${e.message}`); }
  } else add("INFO", "AI assistant", "not configured (ANTHROPIC_API_KEY unset): the assistant panel shows as unavailable");
  return finish();

  function finish() { return { results, failed: results.filter(r => r.level === "FAIL").length, warnings: results.filter(r => r.level === "WARN").length }; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const a = process.argv.slice(2);
  const sendTest = a.includes("--send-test") ? a[a.indexOf("--send-test") + 1] : null;
  const { results, failed, warnings } = await runDoctor({ offline: a.includes("--offline"), sendTest });
  const icon = { PASS: "✔ PASS", FAIL: "✘ FAIL", WARN: "! WARN", INFO: "· info" };
  for (const r of results) console.log(`${icon[r.level]}  ${r.title}${r.detail ? ` — ${r.detail}` : ""}`);
  console.log(`\n${failed ? `${failed} problem(s) must be fixed before deploying.` : "No blocking problems found."}${warnings ? ` ${warnings} warning(s) worth reviewing.` : ""}`);
  console.log("Note: Google/GitHub sign-in itself still needs one manual test with a real account after deployment.");
  process.exit(failed ? 1 : 0);
}
