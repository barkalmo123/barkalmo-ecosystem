require("dotenv").config();
const express = require("express"), helmet = require("helmet"), multer = require("multer");
const path = require("path"), crypto = require("crypto"), fs = require("fs"), compression = require("compression");
const { createClient } = require("@supabase/supabase-js");
const pdfParse = require("pdf-parse/lib/pdf-parse.js"), mammoth = require("mammoth");

const { SUPABASE_URL: URL_, SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: KEY } = process.env;
const BUCKET = process.env.SUPABASE_CV_BUCKET || "career-cvs";
const COURSES_URL = process.env.COURSES_URL || "https://barkalmo.co.ke";
const DEMO = !(URL_ && ANON && KEY);
const SERVERLESS = !!(process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME);
const ENV_ADMIN = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const sb = DEMO ? null : createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const anon = DEMO ? null : createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false } });

/* ---------- data layer: Supabase in production, in-memory in demo ---------- */
const mem = { profiles: [], jobs: [], applications: [], updates: [], notifications: [], history: [], votes: [], certs: [], subscribers: [], messages: [] };
const now = () => new Date().toISOString();
const T = {
  async list(t, f = {}) {
    if (DEMO) return mem[t].filter(r => Object.entries(f).every(([k, v]) => r[k] === v)).sort((a, b) => String(b.created_at).localeCompare(a.created_at));
    let q = sb.from("career_" + t).select("*").order("created_at", { ascending: false });
    for (const [k, v] of Object.entries(f)) q = q.eq(k, v);
    const { data, error } = await q; if (error) throw error; return data;
  },
  async get(t, id) {
    if (DEMO) return mem[t].find(r => r.id === id) || null;
    const { data, error } = await sb.from("career_" + t).select("*").eq("id", id).maybeSingle(); if (error) throw error; return data;
  },
  async add(t, row) {
    row = { id: crypto.randomUUID(), created_at: now(), ...row };
    if (DEMO) { mem[t].push(row); return row; }
    const { data, error } = await sb.from("career_" + t).insert(row).select().single(); if (error) throw error; return data;
  },
  async set(t, id, patch) {
    if (!["history", "votes", "notifications", "messages", "subscribers"].includes(t)) patch = { ...patch, updated_at: now() };
    if (DEMO) { const r = mem[t].find(x => x.id === id); Object.assign(r, patch); return r; }
    const { data, error } = await sb.from("career_" + t).update(patch).eq("id", id).select().single(); if (error) throw error; return data;
  },
  async del(t, id) {
    if (DEMO) { mem[t] = mem[t].filter(r => r.id !== id); return; }
    const { error } = await sb.from("career_" + t).delete().eq("id", id); if (error) throw error;
  }
};

/* ---------- helpers ---------- */
const txt = (v, n = 4000) => String(v ?? "").trim().slice(0, n);
const rows = v => (Array.isArray(v) ? v : []).slice(0, 20).map(r => (Array.isArray(r) ? r : []).slice(0, 5).map(c => txt(c, 200))).filter(r => r.some(Boolean));
const STOP = new Set(["and", "the", "in", "of", "or", "to", "with", "for", "years", "year", "experience", "such", "as", "related", "field", "strong"]);
const words = s => [...new Set((String(s || "").toLowerCase().match(/[a-z0-9+#.]{2,}/g) || []).filter(w => !STOP.has(w)))];
const normCert = s => String(s || "").trim().toUpperCase().replace(/\s+/g, "");
const nameMatch = (a, b) => { const x = words(a), y = new Set(words(b)); return x.length && y.size && x.filter(w => y.has(w)).length >= Math.min(2, x.length, y.size); };
const msisdn = p => { const d = String(p || "").replace(/[^\d+]/g, ""); return d.startsWith("+") ? d : d.startsWith("0") ? "+254" + d.slice(1) : d.startsWith("254") ? "+" + d : ""; };

/* Automatic CV matching: share of the vacancy's listed requirements found in the CV text. */
function assess(cv, job) {
  const reqs = Array.isArray(job.qualifications) ? job.qualifications : [];
  if (!reqs.length || !cv) return { score: null, matched: [], missing: reqs };
  const have = new Set(words(cv)), matched = [], missing = [];
  for (const r of reqs) { const w = words(r); (w.length && w.filter(x => have.has(x)).length / w.length >= 0.5 ? matched : missing).push(r); }
  return { score: Math.round((matched.length / reqs.length) * 100), matched, missing };
}
/* AI-writing signal: heuristic only. It can be wrong, so it flags for human review and never rejects. */
function aiSignal(text) {
  const t = String(text || ""), low = t.toLowerCase(), wc = t.split(/\s+/).filter(Boolean).length;
  if (wc < 120) return { score: null, level: "unknown", reasons: ["Too little text to assess."] };
  let s = 0; const reasons = [];
  const stock = ["results-driven", "dynamic professional", "proven track record", "passionate about", "spearheaded", "leveraged", "cutting-edge", "seamlessly", "synergy", "demonstrated ability", "fast-paced environment", "drive innovation", "holistic", "robust", "tapestry", "delve", "testament", "game-changer", "orchestrated", "cultivated", "furthermore", "moreover"];
  const hits = stock.filter(p => low.includes(p));
  if (hits.length >= 2) { s += Math.min(40, hits.length * 8); reasons.push("Stock phrases: " + hits.slice(0, 4).join(", ")); }
  const sents = t.split(/[.!?]\s+|\n+/).map(x => x.trim()).filter(x => x.split(/\s+/).length > 3);
  if (sents.length >= 8) {
    const L = sents.map(x => x.split(/\s+/).length), m = L.reduce((a, b) => a + b, 0) / L.length;
    const cv = Math.sqrt(L.reduce((a, b) => a + (b - m) ** 2, 0) / L.length) / m;
    if (cv < 0.35) { s += 20; reasons.push("Very uniform sentence length."); }
    const first = {}; sents.forEach(x => { const w = x.split(/\s+/)[0].toLowerCase(); first[w] = (first[w] || 0) + 1; });
    if (Math.max(...Object.values(first)) / sents.length > 0.3) { s += 15; reasons.push("Many sentences start with the same word."); }
  }
  if (wc > 250 && (t.match(/\d+%|\b(19|20)\d{2}\b|\d{3,}/g) || []).length < 3) { s += 15; reasons.push("Few concrete figures or dates."); }
  if ((t.match(/—/g) || []).length >= 4) { s += 10; reasons.push("Frequent em dashes."); }
  s = Math.min(100, s);
  return { score: s, level: s >= 60 ? "high" : s >= 35 ? "medium" : "low", reasons: reasons.length ? reasons : ["No strong signals found."] };
}
async function extract(file) {
  const t = file.mimetype === "application/pdf" ? (await pdfParse(file.buffer)).text : (await mammoth.extractRawText({ buffer: file.buffer })).value;
  return txt(t, 30000);
}
const EXT = { "application/pdf": "pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx", "image/png": "png", "image/jpeg": "jpg" };
let careersBouncerScannerPromise;
async function scanCareersUpload(file) {
  const apiKey = process.env.BARKALMO_WEBSITE_ASSET_SCANNER_TOKEN;
  if (!apiKey) {
    const error = new Error("Secure file scanning is temporarily unavailable. Please try again later.");
    error.status = 503;
    throw error;
  }
  careersBouncerScannerPromise ||= import("../../../src/builder/bouncer-website-asset-scanner.js").then(({ createBouncerWebsiteAssetScanner }) =>
    createBouncerWebsiteAssetScanner({
      endpoint: process.env.BARKALMO_WEBSITE_ASSET_SCANNER_URL || "https://api.usebouncer.dev",
      apiKey,
      fetchImpl: fetch
    })
  );
  const scanner = await careersBouncerScannerPromise;
  const result = await scanner.scan({
    bytes: file.buffer,
    contentType: file.mimetype,
    sizeBytes: file.size
  });
  if (!result?.clean) {
    const error = new Error("This file did not pass malware scanning and was not saved.");
    error.status = 422;
    throw error;
  }
}
async function storeFile(uid, file, kind) {
  const p = `${uid}/${kind}-${crypto.randomUUID()}.${EXT[file.mimetype]}`;
  if (DEMO) return p;
  // Scan the exact in-memory upload before it is written to the private bucket.
  await scanCareersUpload(file);
  const { error } = await sb.storage.from(BUCKET).upload(p, file.buffer, { contentType: file.mimetype, upsert: false });
  if (error) throw error; return p;
}
const signed = async p => { const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(p, 120); if (error) throw error; return data.signedUrl; };

const STAGE = { submitted: "screening", under_review: "screening", shortlisted: "selection", interview: "selection", accepted: "final", rejected: "final" };
const STATUS_TEXT = {
  under_review: "Your application is under review.", shortlisted: "You have been shortlisted.",
  accepted: "Congratulations, your application has been accepted.", suspended: "Your application has been put on hold.",
  rejected: `Thank you for applying. Your application was not successful this time. You can upgrade your skills with a Barkalmo course: ${COURSES_URL}`
};

async function sendEmail(to, subject, text) {
  const E = process.env; if (DEMO || !E.EMAIL_API_KEY || !E.EMAIL_FROM || !to) return false;
  try { const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: "Bearer " + E.EMAIL_API_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ from: E.EMAIL_FROM, to: [to], subject, text, ...(E.EMAIL_REPLY_TO ? { reply_to: E.EMAIL_REPLY_TO } : {}) }) }); return r.ok; } catch { return false; }
}
/* Notifications: portal always; email (Resend) and SMS (Africa's Talking) when configured. */
async function notify(uid, subject, message) {
  try {
    const p = await T.get("profiles", uid); if (!p) return;
    const ch = { portal: "sent" }, E = process.env;
    if (!DEMO && E.EMAIL_API_KEY && E.EMAIL_FROM && p.email) {
      ch.email = (await sendEmail(p.email, subject, message)) ? "sent" : "failed";
    } else ch.email = "not configured";
    const to = msisdn(p.phone);
    if (!DEMO && E.SMS_API_KEY && E.SMS_USERNAME && to) {
      try { const b = new URLSearchParams({ username: E.SMS_USERNAME, to, message: `${subject}: ${message}`.slice(0, 300) }); if (E.SMS_SENDER_ID) b.set("from", E.SMS_SENDER_ID); const r = await fetch("https://api.africastalking.com/version1/messaging", { method: "POST", headers: { apiKey: E.SMS_API_KEY, Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" }, body: b }); ch.sms = r.ok ? "sent" : "failed"; } catch { ch.sms = "failed"; }
    } else ch.sms = "not configured";
    await T.add("notifications", { user_id: uid, subject, message, read: false, channels: ch });
  } catch (e) { console.error("notify failed:", e.message); }
}
async function record(app_, status, note) { await T.add("history", { application_id: app_.id, status, note: txt(note, 1500) }); }

/* Automatic review: rank applicants per vacancy, recommend the shortlist, propose the best candidate.
   Barkalmo-certified applicants are always shortlisted for interview but still go through every later stage. */
async function autoReview(jobId) {
  const job = await T.get("jobs", jobId); if (!job) return;
  const profs = await T.list("profiles");
  const apps = (await T.list("applications", { job_id: jobId })).filter(a => !["rejected", "suspended"].includes(a.status));
  const cert = a => profs.find(p => p.id === a.applicant_id)?.cert_status === "verified";
  const ranked = apps.map(a => ({ a, c: cert(a) })).sort((x, y) => (y.c - x.c) || ((y.a.match_score ?? 0) - (x.a.match_score ?? 0)) || String(x.a.created_at).localeCompare(String(y.a.created_at)));
  const n = job.shortlist_count || 5;
  for (let i = 0; i < ranked.length; i++) {
    const { a, c } = ranked[i], sc = a.match_score ?? 0;
    const flag = i === 0 && (c || sc >= 50) ? "proposed" : (c || (i < n && sc >= 50)) ? "shortlist" : sc < 50 ? "low" : "review";
    const patch = {};
    if (a.auto_rank !== i + 1) patch.auto_rank = i + 1;
    if (a.auto_flag !== flag) patch.auto_flag = flag;
    if (!!a.certified !== c) patch.certified = c;
    if (c && ["submitted", "under_review"].includes(a.status)) {
      Object.assign(patch, { status: "shortlisted", stage: "selection" });
      await record(a, "shortlisted", "Barkalmo certificate verified: you qualify directly for an interview. You will still go through the recruitment process.");
      await notify(a.applicant_id, "You are shortlisted", `Your Barkalmo certificate qualifies you directly for an interview for ${job.title}. Watch for your interview invitation.`);
    }
    if (Object.keys(patch).length) await T.set("applications", a.id, patch);
  }
}
async function reviewApplicant(uid) { const jobs = new Set((await T.list("applications", { applicant_id: uid })).map(a => a.job_id)); for (const j of jobs) await autoReview(j); }
const tally = async id => { const v = await T.list("votes", { application_id: id }); return { approve: v.filter(x => x.vote === "approve").length, decline: v.filter(x => x.vote === "decline").length, reserve: v.filter(x => x.vote === "reserve").length }; };

/* ---------- app ---------- */
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const app = express();
app.use(helmet({ contentSecurityPolicy: false, crossOriginResourcePolicy: { policy: "cross-origin" } }));
/* Resend inbound: email.received webhook (Svix-signed). Needs the raw body, so it is registered before express.json. */
function verifySvix(req) {
  const secret = process.env.RESEND_WEBHOOK_SECRET, id = req.get("svix-id"), ts = req.get("svix-timestamp"), sigs = req.get("svix-signature");
  if (!secret || !id || !ts || !sigs || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  const expected = crypto.createHmac("sha256", Buffer.from(secret.replace(/^whsec_/, ""), "base64")).update(`${id}.${ts}.${req.body.toString("utf8")}`).digest("base64");
  return sigs.split(" ").some(x => { const [v, sig] = x.split(","); if (v !== "v1" || !sig) return false; const a = Buffer.from(sig), b = Buffer.from(expected); return a.length === b.length && crypto.timingSafeEqual(a, b); });
}
app.post("/api/webhooks/resend", express.raw({ type: "*/*", limit: "1mb" }), wrap(async (req, res) => {
  if (!verifySvix(req)) return res.status(401).json({ error: "Invalid signature." });
  let ev; try { ev = JSON.parse(req.body.toString("utf8")); } catch { return res.status(400).json({ error: "Bad payload." }); }
  if (ev.type !== "email.received") return res.json({ ok: true });
  const d = ev.data || {};
  if (d.email_id && (await T.list("messages")).some(m => m.email_id === d.email_id)) return res.json({ ok: true });
  let body = "";
  try { const r = await fetch(`https://api.resend.com/emails/receiving/${d.email_id}`, { headers: { Authorization: "Bearer " + process.env.EMAIL_API_KEY } }); if (r.ok) { const m = await r.json(); body = m.text || String(m.html || "").replace(/<[^>]+>/g, " "); } } catch { }
  const from = String(d.from || ""), addr = (from.match(/<([^>]+)>/)?.[1] || from).trim().toLowerCase();
  const prof = (await T.list("profiles")).find(p => p.email?.toLowerCase() === addr);
  await T.add("messages", { email_id: d.email_id || null, from_email: addr, from_name: txt(from.replace(/<.*>/, "").replace(/"/g, ""), 150), subject: txt(d.subject, 300), body: txt(body, 8000), applicant_id: prof?.id || null, read: false });
  res.json({ ok: true });
}));
app.use(express.json({ limit: "1mb" }));
app.set("trust proxy", 1);
app.use((req, res, next) => { const P = "/.netlify/functions/server"; if (req.url.startsWith(P)) req.url = req.url.slice(P.length) || "/"; next(); });
const CANON = String(process.env.SITE_URL || "").replace(/\/$/, "");
app.use((req, res, next) => {
  if (CANON && /\.onrender\.com$/i.test(req.hostname) && req.path !== "/api/health") { try { if (new URL(CANON).hostname !== req.hostname) return res.redirect(301, CANON + req.originalUrl); } catch { } }
  next();
});
app.use("/api", (req, res, next) => DEMO && SERVERLESS && req.path !== "/health" ? res.status(503).json({ error: "This site is not connected to Supabase yet. Set the Supabase environment variables in Netlify and redeploy." }) : next());
app.use(compression());
app.use(express.static(path.join(__dirname, "public"), { index: false, maxAge: "1h" }));
const mk = types => multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 1 }, fileFilter: (q, f, cb) => cb(types.includes(f.mimetype) ? null : new Error("Upload a PDF or DOCX file" + (types.length > 2 ? " (or a PNG/JPG image)." : ".")), true) });
const cvUpload = mk(Object.keys(EXT).slice(0, 2)), certUpload = mk(Object.keys(EXT));

const auth = wrap(async (req, res, next) => {
  const tok = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!tok) return res.status(401).json({ error: "Log in to continue." });
  let user = null;
  if (DEMO) {
    if (tok === "demo-admin") user = { id: "demo-admin", email: "recruiter@barkalmo.demo" };
    if (tok === "demo-applicant") user = { id: "demo-applicant", email: "amina@example.com" };
  } else user = (await anon.auth.getUser(tok)).data?.user;
  if (!user) return res.status(401).json({ error: "Session expired. Log in again." });
  let p = await T.get("profiles", user.id);
  if (!p) p = await T.add("profiles", { id: user.id, email: user.email, full_name: user.user_metadata?.full_name || "", role: user.id === "demo-admin" ? "admin" : "applicant" });
  if (!DEMO && ENV_ADMIN && String(user.email || "").toLowerCase() === ENV_ADMIN && user.email_confirmed_at && p.role !== "admin") p = await T.set("profiles", p.id, { role: "admin" });
  req.user = user; req.profile = p; next();
});
async function barkalmoAI({ userId, message, history = [] }) {
  const base = String(process.env.BARKALMO_AI_ENGINE_URL || "").replace(/\/+$/, "");
  const appId = process.env.BARKALMO_AI_APP_ID, key = process.env.BARKALMO_AI_APP_KEY, secret = process.env.BARKALMO_AI_CONTEXT_SECRET;
  if (!base || !appId || !key || !secret) throw new Error("Shared Barkalmo AI is not configured on this application.");
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({ aud: appId, sub: String(userId), iat: now, exp: now + 300 })).toString("base64url");
  const signature = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  const messages = [...(Array.isArray(history) ? history.slice(-12) : []), { role: "user", content: String(message || "").trim() }];
  if (!messages[messages.length - 1].content || messages[messages.length - 1].content.length > 8000) throw new Error("Message must contain 1–8000 characters.");
  const response = await fetch(base + "/v1/chat", {
    method: "POST",
    headers: { "content-type": "application/json", "x-barkalmo-app": appId, authorization: "Bearer " + key, "x-barkalmo-context": payload + "." + signature },
    body: JSON.stringify({ messages, max_tokens: 1200, temperature: 0.2 }),
    signal: AbortSignal.timeout(100000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Shared AI request failed (" + response.status + ").");
  return { text: data.text || "", provider: data.provider, model: data.model, fallback_used: !!data.fallback_used, request_id: data.request_id };
}

const adminOnly = (req, res, next) => req.profile.role === "admin" ? next() : res.status(403).json({ error: "Recruiters only." });
const staff = (req, res, next) => ["admin", "panel"].includes(req.profile.role) ? next() : res.status(403).json({ error: "Staff only." });

app.get("/api/health", (q, r) => r.json({ ok: true, demo: DEMO }));
app.post("/api/ai/chat", auth, wrap(async (req, res) => {
  if (DEMO) return res.status(503).json({ error: "Connect Careers to Supabase before using shared AI." });
  const result = await barkalmoAI({ userId: req.user.id, message: req.body?.message, history: req.body?.history });
  res.json(result);
}));
app.get("/api/config", (q, r) => r.json({ demo: DEMO, url: DEMO ? null : URL_, anon: DEMO ? null : ANON, courses_url: COURSES_URL }));
app.get("/api/jobs", wrap(async (q, r) => r.json({ jobs: await T.list("jobs", { status: "published" }) })));
app.get("/api/jobs/:id", wrap(async (req, res) => {
  const j = await T.get("jobs", req.params.id);
  if (!j || j.status === "draft") return res.status(404).json({ error: "This vacancy was not found." });
  res.json({ job: j });
}));
app.get("/api/updates", wrap(async (q, r) => r.json({ updates: (await T.list("updates", { published: true })).slice(0, 10) })));

/* ----- applicant ----- */
const pub = ({ cv_text, cv_path, cert_path, ...p }) => ({ ...p, has_cv: !!cv_text });
app.get("/api/me", auth, (req, res) => res.json({ profile: pub(req.profile) }));
app.put("/api/me", auth, wrap(async (req, res) => {
  const b = req.body || {}, patch = {};
  for (const [k, n] of Object.entries({ full_name: 120, phone: 40, county: 80, recommendations: 3000 })) if (b[k] !== undefined) patch[k] = txt(b[k], n);
  for (const k of ["education", "experience", "referees"]) if (b[k] !== undefined) patch[k] = rows(b[k]);
  res.json({ profile: pub(await T.set("profiles", req.user.id, patch)) });
}));
app.post("/api/cv", auth, cvUpload.single("cv"), wrap(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Choose a PDF or DOCX file." });
  const cv_text = await extract(req.file);
  if (cv_text.length < 50) return res.status(400).json({ error: "We could not read text in this file. Upload a text-based PDF or DOCX, not a scan." });
  const cv_path = await storeFile(req.user.id, req.file, "cv");
  res.json({ profile: pub(await T.set("profiles", req.user.id, { cv_path, cv_name: txt(req.file.originalname, 200), cv_text })) });
}));
app.post("/api/certificate", auth, certUpload.single("cert"), wrap(async (req, res) => {
  const no = normCert(req.body?.cert_no);
  if (!no) return res.status(400).json({ error: "Enter your certificate number." });
  if (!req.file) return res.status(400).json({ error: "Upload your certificate (PDF, DOCX, PNG or JPG)." });
  const reg = (await T.list("certs")).find(c => c.cert_no === no);
  const verified = !!reg && nameMatch(reg.holder_name, req.profile.full_name);
  const p = await T.set("profiles", req.user.id, { cert_no: no, cert_path: await storeFile(req.user.id, req.file, "cert"), cert_status: verified ? "verified" : "pending", cert_course: reg?.course || null });
  await reviewApplicant(req.user.id);
  await notify(req.user.id, verified ? "Certificate verified" : "Certificate received", verified ? "Your Barkalmo certificate is verified. It qualifies you directly for interviews, and you still go through the recruitment process." : "We received your certificate. Our team will verify it shortly.");
  res.json({ profile: pub(p), cert_status: p.cert_status });
}));
app.get("/api/matches", auth, wrap(async (req, res) => {
  const jobs = (await T.list("jobs", { status: "published" })).map(j => { const a = assess(req.profile.cv_text, j); return { ...j, score: a.score, matched: a.matched, missing: a.missing }; });
  jobs.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  res.json({ has_cv: !!req.profile.cv_text, jobs });
}));
app.get("/api/applications", auth, wrap(async (req, res) => {
  const [jobs, hist] = await Promise.all([T.list("jobs"), T.list("history")]);
  const apps = (await T.list("applications", { applicant_id: req.user.id })).map(({ notes, cv_text, ai_score, ai_level, ai_reasons, auto_rank, auto_flag, ...a }) => ({
    ...a, job_title: jobs.find(j => j.id === a.job_id)?.title, history: hist.filter(h => h.application_id === a.id).sort((x, y) => String(x.created_at).localeCompare(String(y.created_at)))
  }));
  res.json({ applications: apps });
}));
app.post("/api/applications", auth, wrap(async (req, res) => {
  const p = req.profile, job = await T.get("jobs", txt(req.body?.job_id, 60));
  if (!job || job.status !== "published") return res.status(404).json({ error: "This vacancy is no longer open." });
  if (!p.cv_text) return res.status(400).json({ error: "Upload your CV before applying." });
  if (!p.full_name) return res.status(400).json({ error: "Add your full name before applying." });
  if ((await T.list("applications", { applicant_id: p.id, job_id: job.id })).length) return res.status(409).json({ error: "You have already applied for this role." });
  const a = assess(p.cv_text, job), ai = aiSignal(p.cv_text);
  const x = await T.add("applications", {
    job_id: job.id, applicant_id: p.id, education: p.education || [], experience: p.experience || [], referees: p.referees || [], recommendations: p.recommendations,
    cv_path: p.cv_path, cv_text: p.cv_text, match_score: a.score, matched: a.matched, missing: a.missing,
    ai_score: ai.score, ai_level: ai.level, ai_reasons: ai.reasons, status: "under_review", stage: "screening", certified: false, updated_at: now()
  });
  await record(x, "under_review", `Application received. Your CV was reviewed automatically${a.score != null ? ` and matches ${a.score}% of the listed requirements` : ""}.`);
  await autoReview(job.id);
  await notify(p.id, "Application received", `We received your application for ${job.title}. It is now under review.`);
  res.status(201).json({ application: { id: x.id }, score: a.score });
}));
app.get("/api/notifications", auth, wrap(async (req, res) => res.json({ notifications: await T.list("notifications", { user_id: req.user.id }) })));
app.post("/api/notifications/read", auth, wrap(async (req, res) => { for (const n of await T.list("notifications", { user_id: req.user.id })) if (!n.read) await T.set("notifications", n.id, { read: true }); res.json({ ok: true }); }));

/* ----- staff (admin + panel) ----- */
app.get("/api/admin/jobs", auth, staff, wrap(async (q, r) => r.json({ jobs: await T.list("jobs") })));
app.get("/api/admin/applications", auth, staff, wrap(async (req, res) => {
  const [apps, jobs, profs, hist, votes] = await Promise.all([T.list("applications"), T.list("jobs"), T.list("profiles"), T.list("history"), T.list("votes")]);
  res.json({ applications: apps.map(({ cv_text, ...a }) => {
    const p = profs.find(x => x.id === a.applicant_id) || {}, j = jobs.find(x => x.id === a.job_id) || {}, v = votes.filter(x => x.application_id === a.id);
    return { ...a, job_title: j.title, panel_threshold: j.panel_threshold || 1, name: p.full_name, email: p.email, phone: p.phone, county: p.county, cert_no: p.cert_no, cert_status: p.cert_status, cert_course: p.cert_course,
      votes: { approve: v.filter(x => x.vote === "approve").length, decline: v.filter(x => x.vote === "decline").length, reserve: v.filter(x => x.vote === "reserve").length },
      history: hist.filter(h => h.application_id === a.id).sort((x, y) => String(x.created_at).localeCompare(String(y.created_at))) };
  }) });
}));
app.post("/api/admin/applications/:id/vote", auth, staff, wrap(async (req, res) => {
  const vote = req.body?.vote; if (!["approve", "decline", "reserve"].includes(vote)) return res.status(400).json({ error: "Invalid vote." });
  const ex = (await T.list("votes", { application_id: req.params.id })).find(x => x.voter_id === req.user.id);
  if (ex) await T.set("votes", ex.id, { vote }); else await T.add("votes", { application_id: req.params.id, voter_id: req.user.id, vote });
  res.json({ votes: await tally(req.params.id) });
}));
app.get("/api/admin/cv/:id", auth, staff, wrap(async (req, res) => {
  const a = await T.get("applications", req.params.id);
  if (!a?.cv_path) return res.status(404).json({ error: "CV not found." });
  res.json(DEMO ? { text: a.cv_text } : { url: await signed(a.cv_path) });
}));
app.get("/api/admin/cert/:uid", auth, staff, wrap(async (req, res) => {
  const p = await T.get("profiles", req.params.uid);
  if (!p?.cert_path) return res.status(404).json({ error: "No certificate uploaded." });
  res.json(DEMO ? { text: `Certificate ${p.cert_no} (file stored in demo only).` } : { url: await signed(p.cert_path) });
}));

/* ----- admin only ----- */
const A = [auth, adminOnly];
function jobFields(b, partial) {
  const o = {}, set = (k, v) => { if (!partial || b[k] !== undefined) o[k] = v; };
  set("title", txt(b.title, 200)); set("department", txt(b.department, 120)); set("location", txt(b.location, 200)); set("employment_type", txt(b.employment_type, 80));
  set("description", txt(b.description, 6000)); set("qualifications", (Array.isArray(b.qualifications) ? b.qualifications : []).map(x => txt(x, 200)).filter(Boolean).slice(0, 30));
  set("deadline", b.deadline || null);
  set("shortlist_count", Math.min(50, Math.max(1, parseInt(b.shortlist_count) || 5))); set("panel_threshold", Math.min(10, Math.max(1, parseInt(b.panel_threshold) || 1)));
  if (!partial || b.status !== undefined) o.status = ["draft", "published", "closed"].includes(b.status) ? b.status : "draft";
  return o;
}
async function announceJob(job, base) {
  if (DEMO || job.status !== "published") return;
  const subs = (await T.list("subscribers")).filter(x => !x.department || x.department.toLowerCase() === String(job.department || "").toLowerCase()).slice(0, 200);
  const send = x => sendEmail(x.email, `New role at Barkalmo: ${job.title}`, `${job.title}${job.location ? " · " + job.location : ""}\n\n${String(job.description).slice(0, 300)}\n\nApply: ${base}/jobs/${job.id}\n\nStop these alerts: ${base}/api/unsubscribe?t=${x.token}`);
  for (let i = 0; i < subs.length; i += 10) await Promise.all(subs.slice(i, i + 10).map(send));
}
async function reassess(jobId) {
  const job = await T.get("jobs", jobId);
  for (const a of await T.list("applications", { job_id: jobId })) { const r = assess(a.cv_text, job); await T.set("applications", a.id, { match_score: r.score, matched: r.matched, missing: r.missing }); }
  await autoReview(jobId);
}
app.post("/api/admin/jobs", ...A, wrap(async (req, res) => {
  const f = jobFields(req.body || {}, false);
  if (!f.title || !f.description) return res.status(400).json({ error: "Title and description are required." });
  const job = await T.add("jobs", { ...f, updated_at: now() });
  await announceJob(job, siteUrl(req)); res.status(201).json({ job });
}));
app.put("/api/admin/jobs/:id", ...A, wrap(async (req, res) => {
  const old = await T.get("jobs", req.params.id); if (!old) return res.status(404).json({ error: "Vacancy not found." });
  const f = jobFields(req.body || {}, true);
  if (f.title === "" || f.description === "") return res.status(400).json({ error: "Title and description cannot be empty." });
  const job = await T.set("jobs", old.id, f);
  if (f.qualifications) await reassess(old.id);
  if (old.status !== "published" && job.status === "published") await announceJob(job, siteUrl(req));
  res.json({ job });
}));
app.patch("/api/admin/jobs/:id", ...A, wrap(async (req, res) => {
  if (!["draft", "published", "closed"].includes(req.body?.status)) return res.status(400).json({ error: "Invalid status." });
  const old = await T.get("jobs", req.params.id), job = await T.set("jobs", req.params.id, { status: req.body.status });
  if (old?.status !== "published" && job.status === "published") await announceJob(job, siteUrl(req));
  res.json({ job });
}));
app.delete("/api/admin/jobs/:id", ...A, wrap(async (req, res) => {
  if (DEMO) for (const a of mem.applications.filter(x => x.job_id === req.params.id)) await T.del("applications", a.id);
  await T.del("jobs", req.params.id); res.json({ ok: true });
}));
app.post("/api/admin/jobs/:id/auto-review", ...A, wrap(async (req, res) => { await autoReview(req.params.id); res.json({ ok: true }); }));
app.post("/api/admin/jobs/:id/shortlist", ...A, wrap(async (req, res) => {
  const job = await T.get("jobs", req.params.id); let n = 0;
  for (const a of await T.list("applications", { job_id: req.params.id })) {
    if (["proposed", "shortlist"].includes(a.auto_flag) && ["submitted", "under_review"].includes(a.status)) {
      await T.set("applications", a.id, { status: "shortlisted", stage: "selection" });
      await record(a, "shortlisted", STATUS_TEXT.shortlisted); await notify(a.applicant_id, "You are shortlisted", `You have been shortlisted for ${job.title}. Watch for your interview invitation.`); n++;
    }
  }
  res.json({ shortlisted: n });
}));
app.patch("/api/admin/applications/:id", ...A, wrap(async (req, res) => {
  const b = req.body || {}, a = await T.get("applications", req.params.id);
  if (!a) return res.status(404).json({ error: "Application not found." });
  const job = await T.get("jobs", a.job_id), patch = {};
  if (b.status) {
    if (!STAGE[b.status] && b.status !== "suspended") return res.status(400).json({ error: "Invalid status." });
    if (b.status === "accepted") {
      const t = await tally(a.id), need = job?.panel_threshold || 1;
      if (t.approve < need) return res.status(400).json({ error: `Acceptance needs ${need} panel approval${need > 1 ? "s" : ""}. This application has ${t.approve}.` });
    }
    patch.status = b.status; if (STAGE[b.status]) patch.stage = STAGE[b.status];
  }
  if (b.notes !== undefined) patch.notes = txt(b.notes, 3000);
  if (b.message !== undefined) patch.message = txt(b.message, 2000);
  if (b.status === "interview") {
    if (!["online", "physical"].includes(b.interview_type)) return res.status(400).json({ error: "Choose online or physical interview." });
    if (!b.interview_at) return res.status(400).json({ error: "Set the interview date and time." });
    if (b.interview_type === "online" && !txt(b.interview_url)) return res.status(400).json({ error: "Add the meeting link." });
    if (b.interview_type === "physical" && !txt(b.interview_location)) return res.status(400).json({ error: "Add the interview location." });
    Object.assign(patch, { interview_type: b.interview_type, interview_at: b.interview_at, interview_url: txt(b.interview_url, 500), interview_location: txt(b.interview_location, 300), interview_note: txt(b.interview_note, 1000) });
  }
  const up = await T.set("applications", a.id, patch);
  if (b.status && (b.status !== a.status || b.status === "interview")) {
    let msg = STATUS_TEXT[b.status] || "";
    if (b.status === "interview") msg = `You are called for a${up.interview_type === "online" ? "n online" : " physical"} interview on ${new Date(up.interview_at).toUTCString()}. ${up.interview_type === "online" ? "Meeting link: " + up.interview_url : "Location: " + up.interview_location}.${up.interview_note ? " Please note: " + up.interview_note : ""}`;
    if (b.message) msg += (msg ? " " : "") + txt(b.message, 600);
    await record(a, b.status, msg);
    await notify(a.applicant_id, `Application update: ${job?.title || "your application"}`, msg);
  }
  res.json({ application: up });
}));
app.patch("/api/admin/cert/:uid", ...A, wrap(async (req, res) => {
  if (!["verified", "rejected"].includes(req.body?.status)) return res.status(400).json({ error: "Invalid status." });
  await T.set("profiles", req.params.uid, { cert_status: req.body.status });
  await reviewApplicant(req.params.uid);
  await notify(req.params.uid, req.body.status === "verified" ? "Certificate verified" : "Certificate not verified", req.body.status === "verified" ? "Your Barkalmo certificate is verified and qualifies you directly for interviews." : "We could not verify your certificate. Check the certificate number and upload it again.");
  res.json({ ok: true });
}));
app.get("/api/admin/certs", ...A, wrap(async (q, r) => r.json({ certs: await T.list("certs") })));
app.post("/api/admin/certs", ...A, wrap(async (req, res) => {
  const b = req.body || {}, no = normCert(b.cert_no);
  if (!no || !txt(b.holder_name)) return res.status(400).json({ error: "Certificate number and holder name are required." });
  if ((await T.list("certs")).some(c => c.cert_no === no)) return res.status(409).json({ error: "That certificate number is already registered." });
  res.status(201).json({ cert: await T.add("certs", { cert_no: no, holder_name: txt(b.holder_name, 150), course: txt(b.course, 200), issued_on: b.issued_on || null }) });
}));
app.get("/api/admin/updates", ...A, wrap(async (q, r) => r.json({ updates: await T.list("updates") })));
app.post("/api/admin/updates", ...A, wrap(async (req, res) => {
  const b = req.body || {};
  if (!txt(b.title) || !txt(b.body)) return res.status(400).json({ error: "Title and message are required." });
  res.status(201).json({ update: await T.add("updates", { title: txt(b.title, 200), body: txt(b.body, 3000), published: b.published !== false, updated_at: now() }) });
}));

app.use((err, req, res, next) => {
  const user = err instanceof multer.MulterError || /^Upload a PDF/.test(err.message);
  if (!user) console.error(err);
  res.status(user ? 400 : 500).json({ error: user ? err.message : "Something went wrong. Try again." });
});
/* ----- more admin control ----- */
app.delete("/api/admin/applications/:id", ...A, wrap(async (req, res) => {
  if (DEMO) { mem.history = mem.history.filter(h => h.application_id !== req.params.id); mem.votes = mem.votes.filter(v => v.application_id !== req.params.id); }
  await T.del("applications", req.params.id); res.json({ ok: true });
}));
app.patch("/api/admin/updates/:id", ...A, wrap(async (req, res) => res.json({ update: await T.set("updates", req.params.id, { published: !!req.body?.published }) })));
app.delete("/api/admin/updates/:id", ...A, wrap(async (req, res) => { await T.del("updates", req.params.id); res.json({ ok: true }); }));
async function findUser(email) {
  for (let page = 1; page <= 10; page++) {
    const { data } = await sb.auth.admin.listUsers({ page, perPage: 200 });
    const u = data?.users?.find(x => x.email?.toLowerCase() === email); if (u) return u;
    if (!data?.users || data.users.length < 200) break;
  }
  return null;
}
app.get("/api/admin/staff", ...A, wrap(async (req, res) => res.json({ staff: (await T.list("profiles")).filter(p => ["admin", "panel"].includes(p.role)).map(p => ({ id: p.id, email: p.email, full_name: p.full_name, role: p.role, owner: !!ENV_ADMIN && p.email?.toLowerCase() === ENV_ADMIN })) })));
app.post("/api/admin/staff", ...A, wrap(async (req, res) => {
  const b = req.body || {}, email = txt(b.email, 200).toLowerCase(), role = b.role;
  if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
  if (!["admin", "panel"].includes(role)) return res.status(400).json({ error: "Choose recruiter admin or panel member." });
  let id;
  if (DEMO) { const ex = (await T.list("profiles")).find(p => p.email === email); id = ex?.id || crypto.randomUUID(); if (!ex) await T.add("profiles", { id, email, full_name: txt(b.full_name, 120), role }); }
  else {
    let u = await findUser(email);
    if (!u) {
      if (String(b.password || "").length < 10) return res.status(400).json({ error: "Set a temporary password of at least 10 characters." });
      const c = await sb.auth.admin.createUser({ email, password: b.password, email_confirm: true, user_metadata: { full_name: txt(b.full_name, 120) } });
      if (c.error) return res.status(400).json({ error: c.error.message }); u = c.data.user;
    }
    id = u.id;
    if (await T.get("profiles", id)) await T.set("profiles", id, { role, ...(b.full_name ? { full_name: txt(b.full_name, 120) } : {}) });
    else await T.add("profiles", { id, email, full_name: txt(b.full_name, 120), role });
  }
  if (DEMO) await T.set("profiles", id, { role });
  res.status(201).json({ ok: true });
}));
app.patch("/api/admin/staff/:id", ...A, wrap(async (req, res) => {
  const p = await T.get("profiles", req.params.id);
  if (!p) return res.status(404).json({ error: "Account not found." });
  if (p.id === req.user.id) return res.status(400).json({ error: "You cannot change your own role." });
  if (ENV_ADMIN && p.email?.toLowerCase() === ENV_ADMIN) return res.status(400).json({ error: "The owner admin is set in Render and cannot be changed here." });
  if (!["applicant", "panel", "admin"].includes(req.body?.role)) return res.status(400).json({ error: "Invalid role." });
  await T.set("profiles", p.id, { role: req.body.role }); res.json({ ok: true });
}));

/* ----- inbox (emails received through Resend) ----- */
app.get("/api/admin/messages", ...A, wrap(async (req, res) => res.json({ messages: await T.list("messages") })));
app.patch("/api/admin/messages/:id", ...A, wrap(async (req, res) => res.json({ message: await T.set("messages", req.params.id, { read: !!req.body?.read }) })));
app.post("/api/admin/messages/:id/reply", ...A, wrap(async (req, res) => {
  const m = await T.get("messages", req.params.id), text = txt(req.body?.text, 6000);
  if (!m) return res.status(404).json({ error: "Message not found." });
  if (!text) return res.status(400).json({ error: "Write your reply first." });
  const ok = DEMO ? true : await sendEmail(m.from_email, /^re:/i.test(m.subject || "") ? m.subject : "Re: " + (m.subject || "Your message"), text);
  if (!ok) return res.status(502).json({ error: "The reply was not sent. Check EMAIL_API_KEY and EMAIL_FROM in Render." });
  await T.set("messages", m.id, { read: true, replied_at: now() }); res.json({ ok: true });
}));

/* ----- job alerts ----- */
app.post("/api/subscribe", wrap(async (req, res) => {
  const email = txt(req.body?.email, 200).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
  if (!(await T.list("subscribers")).some(x => x.email === email)) await T.add("subscribers", { email, department: txt(req.body?.department, 120), token: crypto.randomUUID() });
  res.json({ ok: true });
}));
app.get("/api/unsubscribe", wrap(async (req, res) => {
  const x = (await T.list("subscribers")).find(s => s.token === String(req.query.t || ""));
  if (x) await T.del("subscribers", x.id); res.redirect("/?unsubscribed=1");
}));

/* ----- SEO: server-rendered head, JobPosting data, sitemap, robots ----- */
const INDEX = (() => {
  const c = [path.join(__dirname, "public", "index.html"), path.join(process.cwd(), "public", "index.html"), path.join(process.env.LAMBDA_TASK_ROOT || "", "public", "index.html"), path.join(__dirname, "..", "..", "public", "index.html")];
  const f = c.find(p => fs.existsSync(p)); if (!f) throw new Error("public/index.html not found. Check included_files in netlify.toml.");
  return fs.readFileSync(f, "utf8");
})();
const siteUrl = req => (process.env.SITE_URL || process.env.URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
const ea = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`;
const EMP = { "full-time": "FULL_TIME", "part-time": "PART_TIME", contract: "CONTRACTOR", internship: "INTERN" };
const jobLd = (j, base) => ({
  "@context": "https://schema.org", "@type": "JobPosting", title: j.title,
  description: `<p>${ea(j.description)}</p>${(j.qualifications || []).length ? `<ul>${j.qualifications.map(q => `<li>${ea(q)}</li>`).join("")}</ul>` : ""}`,
  identifier: { "@type": "PropertyValue", name: "Barkalmo", value: j.id }, datePosted: String(j.created_at).slice(0, 10), ...(j.deadline ? { validThrough: String(j.deadline).slice(0, 10) } : {}),
  employmentType: EMP[String(j.employment_type || "").toLowerCase()] || "OTHER",
  hiringOrganization: { "@type": "Organization", name: "Barkalmo", sameAs: "https://barkalmo.co.ke", logo: base + "/logo.png" },
  jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: String(j.location || "Nairobi").split(",")[0].trim(), addressCountry: "KE" } },
  directApply: true, url: `${base}/jobs/${j.id}`
});
function renderPage(req, res, { title, desc, url, noindex, jsonld = [], body = "", status = 200 }) {
  const E = process.env, base = siteUrl(req), og = base + "/og.png";
  const head = [
    `<title>${ea(title)}</title>`, `<meta name="description" content="${ea(desc)}">`, `<link rel="canonical" href="${ea(url)}">`,
    `<meta name="robots" content="${noindex ? "noindex,follow" : "index,follow,max-snippet:-1,max-image-preview:large"}">`,
    `<meta property="og:type" content="website"><meta property="og:site_name" content="Barkalmo Careers"><meta property="og:title" content="${ea(title)}"><meta property="og:description" content="${ea(desc)}"><meta property="og:url" content="${ea(url)}"><meta property="og:image" content="${og}">`,
    `<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${ea(title)}"><meta name="twitter:description" content="${ea(desc)}"><meta name="twitter:image" content="${og}">`,
    E.GOOGLE_SITE_VERIFICATION ? `<meta name="google-site-verification" content="${ea(E.GOOGLE_SITE_VERIFICATION)}">` : "",
    /^G-[A-Z0-9]+$/.test(E.GA_ID || "") ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${E.GA_ID}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag("js",new Date());gtag("config","${E.GA_ID}",{anonymize_ip:true});</script>` : "",
    ...jsonld.map(ld)
  ].join("\n");
  res.status(status).type("html").send(INDEX.replace("<!--SEO_HEAD-->", head).replace("<!--SEO_BODY-->", body));
}
const orgLd = base => ({ "@context": "https://schema.org", "@type": "Organization", name: "Barkalmo", url: "https://barkalmo.co.ke", logo: base + "/logo.png" });
const siteLd = base => ({ "@context": "https://schema.org", "@type": "WebSite", name: "Barkalmo Careers", url: base + "/" });
const homePage = wrap(async (req, res) => {
  const base = siteUrl(req), jobs = await T.list("jobs", { status: "published" });
  renderPage(req, res, {
    title: "Careers at Barkalmo | Jobs in Nairobi, Kenya", url: base + "/", jsonld: [orgLd(base), siteLd(base)],
    desc: "Learn, innovate and grow with Barkalmo. See open roles in digital skills, data and cyber services in Nairobi, apply online and track your application.",
    body: `<noscript><h2>Open roles at Barkalmo</h2><ul>${jobs.map(j => `<li><a href="/jobs/${j.id}">${ea(j.title)}</a>: ${ea(String(j.description).slice(0, 140))}</li>`).join("")}</ul></noscript>`
  });
});
app.get("/", homePage);
app.get("/jobs/:id", wrap(async (req, res) => {
  const base = siteUrl(req), j = await T.get("jobs", req.params.id);
  if (!j || j.status === "draft") return renderPage(req, res, { title: "Vacancy not found | Barkalmo Careers", desc: "This vacancy is not available. See our current open roles.", url: base + "/", noindex: true, status: 404 });
  const open = j.status === "published";
  renderPage(req, res, {
    title: `${j.title}${j.location ? " in " + String(j.location).split(",")[0] : ""} | Barkalmo Careers`, desc: String(j.description).replace(/\s+/g, " ").slice(0, 155),
    url: `${base}/jobs/${j.id}`, noindex: !open, jsonld: open ? [jobLd(j, base), orgLd(base)] : [],
    body: `<noscript><h1>${ea(j.title)}</h1><p>${ea(j.description)}</p><ul>${(j.qualifications || []).map(q => `<li>${ea(q)}</li>`).join("")}</ul><p>${open ? "Enable JavaScript to apply." : "This vacancy is closed."}</p></noscript>`
  });
}));
app.get("/sitemap.xml", wrap(async (req, res) => {
  const base = siteUrl(req), jobs = await T.list("jobs", { status: "published" });
  const u = [`<url><loc>${base}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`, ...jobs.map(j => `<url><loc>${base}/jobs/${j.id}</loc><lastmod>${String(j.updated_at || j.created_at).slice(0, 10)}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`)];
  res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${u.join("")}</urlset>`);
}));
app.get("/robots.txt", (req, res) => res.type("text/plain").send(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${siteUrl(req)}/sitemap.xml\n`));
app.use((req, res, next) => req.method === "GET" && !req.path.startsWith("/api/") ? res.status(404).type("html").send(INDEX.replace("<!--SEO_HEAD-->", `<title>Page not found | Barkalmo Careers</title><meta name="robots" content="noindex">`).replace("<!--SEO_BODY-->", "")) : next());

/* ----- owner admin from Render environment ----- */
async function bootstrapAdmin() {
  const pw = process.env.ADMIN_PASSWORD;
  if (DEMO || !ENV_ADMIN || !pw) return;
  if (pw.length < 10) return console.warn("ADMIN_PASSWORD must be at least 10 characters. Admin bootstrap skipped.");
  try {
    let u = await findUser(ENV_ADMIN);
    if (u) { const r = await sb.auth.admin.updateUserById(u.id, { password: pw, email_confirm: true }); if (r.error) throw r.error; }
    else { const c = await sb.auth.admin.createUser({ email: ENV_ADMIN, password: pw, email_confirm: true, user_metadata: { full_name: "Administrator" } }); if (c.error) throw c.error; u = c.data.user; }
    if (await T.get("profiles", u.id)) await T.set("profiles", u.id, { role: "admin" }); else await T.add("profiles", { id: u.id, email: ENV_ADMIN, full_name: "Administrator", role: "admin" });
    console.log("Owner admin ready:", ENV_ADMIN);
  } catch (e) { console.error("Admin bootstrap failed:", e.message); }
}


/* ---------- demo seed ---------- */
(async () => {
  if (!DEMO) return;
  const J = (title, department, qualifications, description) => T.add("jobs", { title, department, location: "Nairobi, Kenya", employment_type: "Full-time", description, qualifications, deadline: null, status: "published", shortlist_count: 3, panel_threshold: 1 });
  await J("Digital Skills Trainer", "Training", ["Bachelor's degree in education, ICT or related field", "Teaching or facilitation experience", "Microsoft Office and Google Workspace", "Strong communication skills"], "Deliver practical digital-skills programmes to learners and organisations.");
  const da = await J("Data Analyst", "Data & Insights", ["Degree in statistics, data science or computer science", "SQL and Excel", "Python or R", "Power BI or Tableau dashboards"], "Turn client data into clear analysis and dashboards.");
  await J("Cybersecurity Associate", "Cyber Services", ["Diploma or degree in information security or IT", "Networking fundamentals", "Incident response", "Security certification such as CompTIA Security+"], "Support security assessments and awareness training for clients.");
  await T.add("updates", { title: "Applications now open", body: "Our 2027 intake is open. Create an account, upload your CV and see the roles that fit your qualifications.", published: true });
  await T.add("certs", { cert_no: "BRK-2026-0142", holder_name: "Brian Mwangi", course: "Data Analysis with Power BI", issued_on: "2026-08-14" });
  const seed = async (id, name, cv, extra = {}) => {
    const prof = await T.add("profiles", { id, email: id + "@example.com", full_name: name, phone: "0712 000 000", county: "Nairobi", education: [["BSc Computer Science", "University of Nairobi", "2021"]], experience: [["Data Analyst", "Kijani Analytics", "2021 - 2024"]], referees: [["Peter Otieno", "peter@example.com", "Line manager"]], recommendations: "Led a dashboard rollout that cut reporting time by half.", cv_path: "demo/cv.pdf", cv_name: "CV.pdf", cv_text: cv, role: "applicant", ...extra });
    const a = assess(cv, da), ai = aiSignal(cv);
    const x = await T.add("applications", { job_id: da.id, applicant_id: id, education: prof.education, experience: prof.experience, referees: prof.referees, recommendations: prof.recommendations, cv_path: prof.cv_path, cv_text: cv, match_score: a.score, matched: a.matched, missing: a.missing, ai_score: ai.score, ai_level: ai.level, ai_reasons: ai.reasons, status: "under_review", stage: "screening", certified: false });
    await record(x, "under_review", "Application received. Your CV was reviewed automatically.");
  };
  await seed("demo-applicant", "Amina Wanjiru", "BSc Computer Science, University of Nairobi. Three years as a data analyst using SQL and Excel with Power BI dashboards. Clear communicator.");
  await seed("demo-brian", "Brian Mwangi", "Diploma in statistics. Reporting in Excel. Completed the Barkalmo Data Analysis with Power BI course.", { cert_no: "BRK-2026-0142", cert_status: "verified", cert_course: "Data Analysis with Power BI", cert_path: "demo/cert.pdf" });
  await autoReview(da.id);
  await T.add("messages", { email_id: "demo-1", from_email: "amina@example.com", from_name: "Amina Wanjiru", subject: "Question about my interview", body: "Hello, can I attend the interview online if I am travelling that week?", applicant_id: "demo-applicant", read: false });
})();

bootstrapAdmin();
const PORT = process.env.PORT || 3000;
/* Optional keep-awake for Render's free plan: one small request to our own public address every 10 minutes. */
function startKeepAlive() {
  if (process.env.KEEP_ALIVE !== "true") return;
  const base = String(process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\/$/, "");
  if (!base) return console.warn("KEEP_ALIVE needs SITE_URL or RENDER_EXTERNAL_URL.");
  setInterval(() => fetch(base + "/api/health").catch(() => { }), 10 * 60 * 1000);
  console.log("Keep-alive on:", base);
}
if (require.main === module) app.listen(PORT, () => { console.log(`Barkalmo Careers on :${PORT} (${DEMO ? "DEMO mode" : "Supabase mode"})`); startKeepAlive(); });
module.exports = app;
