import fs from "node:fs";
import crypto from "node:crypto";

const base = process.env.BARKALMO_URL || "http://127.0.0.1:3100";
const email = `ci-${crypto.randomBytes(6).toString("hex")}@example.invalid`;
const password = `CI-${crypto.randomBytes(24).toString("base64url")}a9!`;
async function request(method, route, { token, body } = {}) {
  const response = await fetch(base + route, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {})
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await response.text();
  let data;
  try { data = JSON.parse(raw); } catch { data = raw; }
  if (!response.ok) throw new Error(`${method} ${route}: ${response.status} ${JSON.stringify(data)}`);
  return data;
}
const registered = await request("POST", "/auth/register", { body: { email, password, orgName: "CI SDK Test Org" } });
const login = await request("POST", "/auth/login", { body: { email, password } });
const token = login.token;
if (!token) throw new Error("CI setup did not receive an account token");
const project = await request("POST", "/account/projects", { token, body: { name: "CI SDK Test Project" } });
const created = await request("POST", `/account/projects/${project.project.id}/keys`, {
  token, body: { name: "ci-sdk-key", scopes: ["read", "write"] }
});
const apiKey = created.apiKey;
if (!apiKey?.startsWith("bdb_live_")) throw new Error("CI setup did not receive a project API key");
const env = {
  BARKALMO_URL: base,
  BARKALMO_API_KEY: apiKey,
  BARKALMO_EMAIL: email,
  BARKALMO_PASSWORD: password,
  BARKALMO_PROJECT_ID: project.project.id
};
const target = process.env.GITHUB_ENV;
if (!target) throw new Error("GITHUB_ENV is required");
fs.appendFileSync(target, Object.entries(env).map(([k,v]) => `${k}=${v}`).join("\n") + "\n", { mode: 0o600 });
console.log("Created ephemeral CI account, project and scoped API key; credentials are stored only in the job environment.");
