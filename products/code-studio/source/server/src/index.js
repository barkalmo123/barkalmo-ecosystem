import express from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import argon2 from "argon2";
import pg from "pg";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { randomUUID } from "node:crypto";

const { Pool } = pg;
const app = express();
const port = Number(process.env.PORT || 10000);
const jwtSecret = process.env.JWT_SECRET;
const databaseUrl = process.env.DATABASE_URL;
if (!jwtSecret || jwtSecret.length < 32) throw new Error("JWT_SECRET must be set to a random value of at least 32 characters");
if (!databaseUrl) throw new Error("DATABASE_URL is required");

const pool = new Pool({
  connectionString: databaseUrl,
  ssl: process.env.PGSSLMODE === "disable" ? false : { rejectUnauthorized: false },
  max: Number(process.env.DB_POOL_MAX || 10),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});
const secret = new TextEncoder().encode(jwtSecret);
const origins = (process.env.APP_ORIGINS || "").split(",").map(v => v.trim()).filter(Boolean);

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || origins.length === 0 || origins.includes(origin) || origins.includes(new URL(origin).host)) return callback(null, true);
    return callback(new Error("Origin not allowed"));
  },
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"]
}));
app.use(express.json({ limit: "3mb" }));
app.use("/api", rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: "draft-8", legacyHeaders: false }));
app.use("/api/auth", rateLimit({ windowMs: 15 * 60_000, limit: 12, standardHeaders: "draft-8", legacyHeaders: false }));

const emailSchema = z.string().trim().email().max(254).transform(v => v.toLowerCase());
const passwordSchema = z.string().min(12).max(128);
const projectSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(120),
  files: z.array(z.object({
    path: z.string().min(1).max(1000),
    content: z.string().max(512_000)
  })).max(1500),
  revision: z.number().int().nonnegative().optional()
});

async function issueToken(user) {
  return new SignJWT({ email: user.email })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(secret);
}

async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const token = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!token) return res.status(401).json({ error: "Sign in to access cloud projects." });
    const { payload } = await jwtVerify(token, secret);
    const result = await pool.query("SELECT id, email, created_at FROM barkalmo_studio.users WHERE id = $1", [payload.sub]);
    if (!result.rowCount) return res.status(401).json({ error: "Account no longer exists." });
    req.user = result.rows[0];
    next();
  } catch {
    return res.status(401).json({ error: "Session is invalid or expired. Please sign in again." });
  }
}

app.get("/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, service: "barkalmo-cloud-api", database: "connected" });
  } catch {
    res.status(503).json({ ok: false, database: "unavailable" });
  }
});

app.post("/api/auth/register", async (req, res, next) => {
  try {
    const body = z.object({ email: emailSchema, password: passwordSchema }).parse(req.body);
    const hash = await argon2.hash(body.password, { type: argon2.argon2id });
    const id = randomUUID();
    try {
      await pool.query("INSERT INTO barkalmo_studio.users(id,email,password_hash) VALUES($1,$2,$3)", [id, body.email, hash]);
    } catch (error) {
      if (error.code === "23505") return res.status(409).json({ error: "An account with this email already exists." });
      throw error;
    }
    const user = { id, email: body.email };
    res.status(201).json({ user, token: await issueToken(user), expiresIn: 43200 });
  } catch (error) { next(error); }
});

app.post("/api/auth/login", async (req, res, next) => {
  try {
    const body = z.object({ email: emailSchema, password: z.string().min(1).max(128) }).parse(req.body);
    const result = await pool.query("SELECT id,email,password_hash FROM barkalmo_studio.users WHERE email=$1", [body.email]);
    const user = result.rows[0];
    if (!user || !(await argon2.verify(user.password_hash, body.password))) {
      return res.status(401).json({ error: "Email or password is incorrect." });
    }
    res.json({ user: { id: user.id, email: user.email }, token: await issueToken(user), expiresIn: 43200 });
  } catch (error) { next(error); }
});

app.get("/api/me", authenticate, (req, res) => res.json({ user: req.user }));

app.get("/api/projects", authenticate, async (req, res, next) => {
  try {
    const result = await pool.query(
      "SELECT id,name,revision,updated_at FROM barkalmo_studio.projects WHERE user_id=$1 ORDER BY updated_at DESC",
      [req.user.id]
    );
    res.json({ projects: result.rows });
  } catch (error) { next(error); }
});

app.get("/api/projects/:id", authenticate, async (req, res, next) => {
  try {
    const result = await pool.query(
      "SELECT id,name,files,revision,updated_at FROM barkalmo_studio.projects WHERE id=$1 AND user_id=$2",
      [req.params.id, req.user.id]
    );
    if (!result.rowCount) return res.status(404).json({ error: "Project not found." });
    res.json({ project: result.rows[0] });
  } catch (error) { next(error); }
});

app.put("/api/projects/:id", authenticate, async (req, res, next) => {
  try {
    const body = projectSchema.parse({ ...req.body, id: req.params.id });
    const current = await pool.query("SELECT revision FROM barkalmo_studio.projects WHERE id=$1 AND user_id=$2", [body.id, req.user.id]);
    if (!current.rowCount) {
      if (body.revision && body.revision > 0) return res.status(404).json({ error: "Project not found." });
      const inserted = await pool.query(
        "INSERT INTO barkalmo_studio.projects(id,user_id,name,files,revision) VALUES($1,$2,$3,$4::jsonb,1) RETURNING id,name,files,revision,updated_at",
        [body.id, req.user.id, body.name, JSON.stringify(body.files)]
      );
      return res.status(201).json({ project: inserted.rows[0] });
    }
    const revision = Number(current.rows[0].revision);
    if (body.revision !== revision) {
      const latest = await pool.query("SELECT id,name,files,revision,updated_at FROM barkalmo_studio.projects WHERE id=$1", [body.id]);
      return res.status(409).json({ error: "Sync conflict: the cloud copy changed since this version.", project: latest.rows[0] });
    }
    const updated = await pool.query(
      "UPDATE barkalmo_studio.projects SET name=$1,files=$2::jsonb,revision=revision+1,updated_at=now() WHERE id=$3 AND user_id=$4 RETURNING id,name,files,revision,updated_at",
      [body.name, JSON.stringify(body.files), body.id, req.user.id]
    );
    res.json({ project: updated.rows[0] });
  } catch (error) { next(error); }
});

app.delete("/api/projects/:id", authenticate, async (req, res, next) => {
  try {
    const result = await pool.query("DELETE FROM barkalmo_studio.projects WHERE id=$1 AND user_id=$2", [req.params.id, req.user.id]);
    if (!result.rowCount) return res.status(404).json({ error: "Project not found." });
    res.status(204).end();
  } catch (error) { next(error); }
});


// Provider-neutral Barkalmo execution gateway. This API only authenticates and
// brokers jobs; submitted code must run in an isolated worker service, never here.
const runtimeJobSchema = z.object({
  language: z.string().trim().min(1).max(80),
  source: z.string().max(128_000),
  filename: z.string().trim().max(240).optional(),
  runtime_version: z.string().trim().max(80).optional(),
  dependencies: z.array(z.string().trim().min(1).max(240)).max(100).optional().default([]),
  stdin: z.string().max(32_000).optional().default(""),
  files: z.array(z.object({
    path: z.string().min(1).max(500).refine(path => !path.startsWith("/") && !path.includes("\\") && !path.split("/").includes(".."), "File paths must be relative and cannot traverse parent directories."),
    content: z.string().max(256_000)
  })).max(100).optional().default([])
});

function executionGatewayUrl() {
  const configured = process.env.BARKALMO_EXECUTION_GATEWAY_URL;
  if (!configured) return null;
  // Render's fromService host binding supplies a hostname without a scheme.
  const value = /^https?:\/\//i.test(configured) ? configured : `https://${configured}`;
  const url = new URL(value);
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
    throw new Error("Execution gateway must use HTTPS.");
  }
  return url.toString().replace(/\/$/, "");
}

async function gatewayRequest(path, options = {}) {
  const base = executionGatewayUrl();
  if (!base) return { unavailable: true };
  const headers = { "Content-Type": "application/json" };
  if (process.env.BARKALMO_EXECUTION_GATEWAY_TOKEN) {
    headers.Authorization = `Bearer ${process.env.BARKALMO_EXECUTION_GATEWAY_TOKEN}`;
  }
  const response = await fetch(`${base}${path}`, {
    ...options,
    headers: { ...headers, ...(options.headers || {}) },
    signal: AbortSignal.timeout(90_000)
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.error || payload.detail || "Barkalmo execution worker rejected the request.");
    error.statusCode = response.status === 429 ? 429 : 502;
    throw error;
  }
  return payload;
}

const runtimeJobLimiter = rateLimit({ windowMs: 60_000, limit: 8, standardHeaders: "draft-8", legacyHeaders: false });

app.post("/api/runtime/jobs", authenticate, runtimeJobLimiter, async (req, res, next) => {
  try {
    const parsed = runtimeJobSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid runtime job.", details: parsed.error.issues });
    if (!executionGatewayUrl()) {
      return res.status(503).json({ error: "Barkalmo cloud runtimes are not provisioned yet. Browser-native and installed desktop runtimes remain available." });
    }
    const job = await gatewayRequest("/v1/jobs", {
      method: "POST",
      body: JSON.stringify({
        ...parsed.data,
        owner_id: req.user.id,
        limits: { cpu_seconds: 5, wall_seconds: 30, memory_mb: 256, output_bytes: 128_000, network: false }
      })
    });
    if (!job.job_id || typeof job.job_id !== "string" || job.job_id.length > 200) {
      return res.status(502).json({ error: "Execution gateway returned an invalid job identifier." });
    }
    const jobToken = await new SignJWT({ job_id: job.job_id })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(req.user.id)
      .setIssuedAt()
      .setExpirationTime("15m")
      .sign(secret);
    res.status(202).json({ jobToken, status: job.status || "queued" });
  } catch (error) { next(error); }
});

app.get("/api/runtime/jobs/:jobToken", authenticate, async (req, res, next) => {
  try {
    let payload;
    try {
      ({ payload } = await jwtVerify(req.params.jobToken, secret));
    } catch {
      return res.status(401).json({ error: "Runtime job token is invalid or expired." });
    }
    if (payload.sub !== req.user.id || typeof payload.job_id !== "string") {
      return res.status(403).json({ error: "This runtime job belongs to another account." });
    }
    const result = await gatewayRequest(`/v1/jobs/${encodeURIComponent(payload.job_id)}`);
    res.json({
      status: result.status || "unknown",
      stdout: String(result.stdout || "").slice(0, 128_000),
      stderr: String(result.stderr || "").slice(0, 128_000),
      compile_output: String(result.compile_output || "").slice(0, 128_000),
      exit_code: Number.isInteger(result.exit_code) ? result.exit_code : null,
      time_ms: Number.isFinite(result.time_ms) ? result.time_ms : null,
      memory_kb: Number.isFinite(result.memory_kb) ? result.memory_kb : null,
      artifacts: Array.isArray(result.artifacts) ? result.artifacts.slice(0, 50) : []
    });
  } catch (error) { next(error); }
});

app.post("/api/ai/chat", authenticate, async (req, res) => {
  const apiKey = process.env.AI_PROVIDER_API_KEY;
  if (!apiKey) return res.status(503).json({ error: "Barkalmo AI is not configured yet. Add AI_PROVIDER_API_KEY in Render." });
  const schema = z.object({
    messages: z.array(z.object({ role: z.enum(["system", "user", "assistant"]), content: z.string().max(30_000) })).min(1).max(40),
    model: z.string().max(100).optional()
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid AI request." });
  try {
    const response = await fetch(process.env.AI_PROVIDER_URL || "https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: parsed.data.model || process.env.AI_MODEL || "gpt-4.1-mini", messages: parsed.data.messages, temperature: 0.2 })
    });
    const data = await response.json();
    if (!response.ok) return res.status(502).json({ error: data.error?.message || "AI provider request failed." });
    res.json({ message: data.choices?.[0]?.message || null, usage: data.usage || null });
  } catch {
    res.status(502).json({ error: "Could not reach the AI provider." });
  }
});

app.use((error, _req, res, _next) => {
  if (error instanceof z.ZodError) return res.status(400).json({ error: "Request validation failed.", details: error.issues });
  if (Number.isInteger(error.statusCode)) return res.status(error.statusCode).json({ error: error.message });
  if (error.message === "Origin not allowed") return res.status(403).json({ error: error.message });
  console.error(error);
  res.status(500).json({ error: "An unexpected server error occurred." });
});

async function start() {
  // Schema is provisioned separately by the versioned Supabase migration.
  // The app intentionally never creates or modifies Money Market's public tables.
  await pool.query("SELECT 1 FROM barkalmo_studio.users LIMIT 0");
  await pool.query("SELECT 1 FROM barkalmo_studio.projects LIMIT 0");
  app.listen(port, "0.0.0.0", () => console.log(`Barkalmo Cloud API listening on ${port}`));
}
start().catch(error => { console.error("Startup failed", error); process.exit(1); });
