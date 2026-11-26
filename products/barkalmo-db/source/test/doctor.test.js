import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runDoctor } from "../scripts/doctor.js";
import { startFakeSmtp } from "./helpers/fake-smtp.js";
import { startMockProvider } from "./helpers/mock-oauth.js";
import { startMockAnthropic, text } from "./helpers/mock-anthropic.js";

const GOOD = { JWT_SECRET: "j".repeat(40), ADMIN_EMAIL: "admin@barkalmo.test", ADMIN_PASSWORD: "AdminPassword-12345" };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "bdb-doc-"));
const by = (res, re) => res.results.find(r => re.test(r.title));

test("doctor verifies SMTP login, Google/GitHub client credentials and can send a real test email", async () => {
  const smtp = await startFakeSmtp({ auth: { user: "mailer", pass: "s3cret" } });
  const mock = await startMockProvider();
  const dir = tmp();
  try {
    const env = { ...GOOD, DATA_DIR: dir, PUBLIC_URL: "http://localhost:3000", MAIL_TRANSPORT: "smtp", MAIL_FROM: "Barkalmo DB <no-reply@barkalmo.test>", SMTP_HOST: "127.0.0.1", SMTP_PORT: String(smtp.port), SMTP_USER: "mailer", SMTP_PASS: "s3cret",
      GOOGLE_CLIENT_ID: "g-client", GOOGLE_CLIENT_SECRET: "g-secret", GITHUB_CLIENT_ID: "gh-client", GITHUB_CLIENT_SECRET: "WRONG-SECRET" };
    const r = await runDoctor({ env, oauthEndpoints: mock.endpoints, sendTest: "me@example.com" });
    assert.equal(by(r, /^SMTP /).level, "PASS"); assert.match(by(r, /^SMTP /).detail, /login accepted/);
    assert.equal(by(r, /Google client credentials/).level, "PASS");
    assert.equal(by(r, /GitHub client credentials/).level, "FAIL"); assert.match(by(r, /GitHub client credentials/).detail, /incorrect_client_credentials/);
    assert.equal(by(r, /Test email/).level, "PASS");
    assert.equal(smtp.messages.at(-1).to[0], "me@example.com");
    assert.equal(r.failed, 1);
    assert.match(by(r, /Google redirect URI/).detail, /http:\/\/localhost:3000\/auth\/google\/callback/);
    // wrong SMTP password is a FAIL, and offline mode skips network probes
    const bad = await runDoctor({ env: { ...env, SMTP_PASS: "nope", GITHUB_CLIENT_SECRET: "gh-secret" }, oauthEndpoints: mock.endpoints });
    assert.equal(by(bad, /^SMTP /).level, "FAIL"); assert.match(by(bad, /^SMTP /).detail, /535/);
    assert.equal(by(bad, /GitHub client credentials/).level, "PASS");
    const off = await runDoctor({ env: { ...env, SMTP_PASS: "nope" }, offline: true });
    assert.equal(by(off, /SMTP login/).level, "INFO"); assert.equal(off.results.some(x => /client credentials/.test(x.title)), false);
    // an unreachable provider is a warning (could be a network restriction), not a failure
    const down = await runDoctor({ env: { ...env, GITHUB_CLIENT_SECRET: "gh-secret" }, oauthEndpoints: { google: { tokenUrl: "http://127.0.0.1:1/token" }, github: mock.endpoints.github } });
    assert.equal(by(down, /Google client credentials/).level, "WARN");
  } finally { await smtp.close(); await mock.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test("doctor flags every blocking production mistake", async () => {
  const dir = tmp();
  try {
    const prod = { ...GOOD, DATA_DIR: dir, NODE_ENV: "production" };
    let r = await runDoctor({ env: { ...prod, PUBLIC_URL: "http://db.example.com", MAIL_TRANSPORT: "console" }, offline: true });
    assert.equal(by(r, /^PUBLIC_URL/).level, "FAIL"); assert.equal(by(r, /Mail transport: console/).level, "FAIL");
    assert.equal(by(r, /TRUST_PROXY_HOPS/).level, "WARN"); assert.equal(by(r, /CORS_ORIGINS/).level, "WARN");
    r = await runDoctor({ env: { ...prod, PUBLIC_URL: "https://db.example.com", MAIL_TRANSPORT: "resend", RESEND_API_KEY: "re_abc", MAIL_FROM: "Barkalmo DB <no-reply@db.example.com>", TRUST_PROXY_HOPS: "1", CORS_ORIGINS: "https://app.example.com" }, offline: true });
    assert.equal(r.failed, 0, JSON.stringify(r.results.filter(x => x.level === "FAIL")));
    r = await runDoctor({ env: { ...prod, PUBLIC_URL: "https://db.example.com", MAIL_TRANSPORT: "resend", RESEND_API_KEY: "wrong", MAIL_FROM: "Barkalmo DB <no-reply@localhost.localdomain>" }, offline: true });
    assert.equal(by(r, /RESEND_API_KEY/).level, "FAIL"); assert.equal(by(r, /MAIL_FROM/).level, "FAIL");
    r = await runDoctor({ env: { JWT_SECRET: "replace-with-at-least-32-random-characters", ADMIN_EMAIL: "a@b.co", ADMIN_PASSWORD: "ChangeThis-Immediately-123!", DATA_DIR: dir }, offline: true });
    assert.equal(by(r, /JWT_SECRET/).level, "FAIL"); assert.equal(by(r, /ADMIN_PASSWORD/).level, "FAIL");
    r = await runDoctor({ env: { ...GOOD, DATA_DIR: dir, GOOGLE_CLIENT_ID: "only-id" }, offline: true });
    assert.equal(by(r, /Google sign-in/).level, "FAIL");
    const legacy = path.join(dir, "v02"); fs.mkdirSync(legacy); fs.writeFileSync(path.join(legacy, "engine.wal"), "");
    r = await runDoctor({ env: { ...GOOD, DATA_DIR: legacy }, offline: true });
    assert.equal(by(r, /DATA_DIR/).level, "FAIL"); assert.match(by(r, /DATA_DIR/).detail, /MIGRATION/);
    assert.deepEqual(fs.readdirSync(legacy), ["engine.wal"], "doctor must not modify a v0.2 directory");
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("doctor validates the Anthropic key and model name, and the Barkalmo platform credentials (explicit endpoints or discovery)", async () => {
  const claude = await startMockAnthropic(); const mock = await startMockProvider(); const dir = tmp();
  try {
    const env = { ...GOOD, DATA_DIR: dir, ANTHROPIC_API_KEY: claude.apiKey, ANTHROPIC_BASE_URL: claude.url, AI_MODEL: "claude-test", PUBLIC_URL: "http://localhost:3000" };
    claude.queue.push(text("ok"));
    let r = await runDoctor({ env });
    assert.equal(by(r, /ANTHROPIC_API_KEY and AI_MODEL/).level, "PASS");
    r = await runDoctor({ env: { ...env, ANTHROPIC_API_KEY: "sk-ant-wrong" } }); assert.equal(by(r, /^ANTHROPIC_API_KEY$/).level, "FAIL");
    r = await runDoctor({ env: { ...env, AI_MODEL: "no-such-model" } }); assert.equal(by(r, /^AI_MODEL$/).level, "FAIL");
    assert.equal((await runDoctor({ env, offline: true })).results.some(x => /ANTHROPIC_API_KEY and/.test(x.title)), false);
    assert.equal(by(await runDoctor({ env: { ...GOOD, DATA_DIR: dir } }), /^AI assistant$/).level, "INFO");   // optional feature
    // Barkalmo platform: explicit endpoints
    const b = { ...GOOD, DATA_DIR: dir, PUBLIC_URL: "http://localhost:3000", BARKALMO_SSO_CLIENT_ID: "b-client", BARKALMO_SSO_CLIENT_SECRET: "b-secret", BARKALMO_SSO_AUTH_URL: mock.barkalmoExplicit.authUrl, BARKALMO_SSO_TOKEN_URL: mock.barkalmoExplicit.tokenUrl };
    r = await runDoctor({ env: b }); assert.equal(by(r, /Barkalmo Digital Platform client credentials/).level, "PASS");
    assert.match(by(r, /Barkalmo Digital Platform redirect URI/).detail, /\/auth\/barkalmo\/callback/);
    r = await runDoctor({ env: { ...b, BARKALMO_SSO_CLIENT_SECRET: "wrong" } }); assert.equal(by(r, /Barkalmo Digital Platform client credentials/).level, "FAIL");
    // only the issuer is configured: discovery is exercised
    const d = { ...b, BARKALMO_SSO_AUTH_URL: "", BARKALMO_SSO_TOKEN_URL: "", BARKALMO_SSO_ISSUER: mock.barkalmoIssuer };
    r = await runDoctor({ env: d }); assert.equal(by(r, /OpenID discovery/).level, "PASS"); assert.equal(by(r, /Barkalmo Digital Platform client credentials/).level, "PASS");
    r = await runDoctor({ env: { ...b, BARKALMO_SSO_AUTH_URL: "", BARKALMO_SSO_TOKEN_URL: "" } }); assert.equal(by(r, /Barkalmo Digital Platform sign-in/).level, "FAIL");
  } finally { await claude.close(); await mock.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
