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
  await pool.query("select 1 as ready");
  return Object.freeze({ status: "ready" });
}
