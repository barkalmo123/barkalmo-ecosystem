export function createPlatformPostgresPool({Pool,env=process.env}={}) {
  if (typeof Pool !== "function") throw new TypeError("node-postgres Pool is required.");
  const connectionString = env.BARKALMO_DATABASE_URL;
  if (typeof connectionString !== "string" || !connectionString.trim()) throw new Error("BARKALMO_DATABASE_URL is required.");
  let parsed;
  try { parsed = new URL(connectionString); } catch { throw new Error("BARKALMO_DATABASE_URL must be a PostgreSQL URL."); }
  if (!["postgres:", "postgresql:"].includes(parsed.protocol) || !parsed.hostname || parsed.pathname !== "/postgres") throw new Error("BARKALMO_DATABASE_URL is invalid.");
  if (["disable", "allow", "prefer"].includes(parsed.searchParams.get("sslmode"))) throw new Error("Database TLS is mandatory.");
  parsed.searchParams.delete("sslmode");
  const ssl = { rejectUnauthorized: true };
  if (env.BARKALMO_DATABASE_SSL_CA) ssl.ca = env.BARKALMO_DATABASE_SSL_CA;
  const pool = new Pool({ connectionString: parsed.toString(), ssl, max: 3, idleTimeoutMillis: 30000, connectionTimeoutMillis: 10000, allowExitOnIdle: false });
  pool.on?.("error", () => {});
  return pool;
}
export async function checkDatabaseReadiness(pool) {
  if (!pool || typeof pool.query !== "function") throw new TypeError("Database pool is required.");
  const result = await pool.query(`select
    to_regclass('identity_private.accounts') is not null as identity_accounts,
    to_regclass('identity_private.external_identities') is not null as external_identities,
    to_regclass('access_private.roles') is not null as access_roles,
    to_regclass('access_private.role_assignments') is not null as access_role_assignments,
    to_regclass('access_private.role_capabilities') is not null as access_role_capabilities,
    to_regclass('access_private.rate_limit_buckets') is not null as rate_limit_buckets`);
  const row = result.rows?.[0] ?? {};
  const required = ["identity_accounts", "external_identities", "access_roles", "access_role_assignments", "access_role_capabilities", "rate_limit_buckets"];
  const missing = required.filter(key => row[key] !== true);
  if (missing.length) throw Object.assign(new Error("Required identity/access database objects are missing."), { code: "SCHEMA_NOT_READY", missing });
  return Object.freeze({ status: "ready" });
}
