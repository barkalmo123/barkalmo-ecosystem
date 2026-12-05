// Barkalmo Community (cloud edition): PostgreSQL, ready for Render. Auth, groups, chat, files, group-call signalling.
require('dotenv').config();
const express = require('express'), http = require('http'), path = require('path');
const { Server } = require('socket.io');
const { Pool, types } = require('pg');
const bcrypt = require('bcryptjs'), jwt = require('jsonwebtoken'), crypto = require('crypto');
const nodemailer = require('nodemailer'), helmet = require('helmet'), rateLimit = require('express-rate-limit');
const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectsCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const { createClient } = require('@supabase/supabase-js');
types.setTypeParser(20, v => parseInt(v, 10)); // BIGINT -> number

const E = process.env;
let communityScannerPromise;
async function scanCommunityUpload(bytes, contentType) {
  const apiKey = E.BARKALMO_WEBSITE_ASSET_SCANNER_TOKEN;
  if (!apiKey) {
    const error = new Error('Secure file scanning is unavailable. Uploads are temporarily disabled.');
    error.status = 503;
    throw error;
  }
  communityScannerPromise ||= import('../../../src/builder/bouncer-website-asset-scanner.js').then(({ createBouncerWebsiteAssetScanner }) =>
    createBouncerWebsiteAssetScanner({
      endpoint: E.BARKALMO_WEBSITE_ASSET_SCANNER_URL || 'https://api.usebouncer.dev',
      apiKey,
      fetchImpl: fetch
    })
  );
  const result = await (await communityScannerPromise).scan({
    bytes: new Uint8Array(bytes),
    contentType,
    sizeBytes: bytes.length
  });
  if (result?.clean !== true) {
    const error = new Error('The file did not pass malware scanning and was not saved.');
    error.status = 422;
    throw error;
  }
}
const SUPABASE_URL = E.SUPABASE_URL || '';
const SUPABASE_SERVICE_ROLE_KEY = E.SUPABASE_SERVICE_ROLE_KEY || '';
const homeMediaStore = SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const HOME_MEDIA_BUCKET = 'barkalmo-home-media';
const PORT = E.PORT || 3000, BASE = E.BASE_URL || `http://localhost:${PORT}`;
if (!E.JWT_SECRET) throw new Error('Set JWT_SECRET');
if (!E.DATABASE_URL) throw new Error('Set DATABASE_URL (your PostgreSQL connection string)');
const bootstrapSuperEmail = (E.SUPERADMIN_EMAIL || '').trim().toLowerCase();
const bootstrapSuperPassword = E.SUPERADMIN_PASSWORD || '';
const admins = (E.ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
// Every email explicitly configured in Render as an admin or superadmin is a superadmin account.
const supers = [...new Set([...(E.SUPERADMIN_EMAILS || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean), ...(bootstrapSuperEmail ? [bootstrapSuperEmail] : []), ...admins])];

/* ---------- database ---------- */
const ssl = E.PGSSL ? E.PGSSL === 'on' : !/localhost|127\.0\.0\.1/.test(E.DATABASE_URL);
const pool = new Pool({ connectionString: E.DATABASE_URL, ssl: ssl ? { rejectUnauthorized: false } : false, options: '-c search_path=community,public' });
const q = async (t, p = []) => (await pool.query(t, p)).rows;
const one = async (t, p) => (await q(t, p))[0];
const recordAudit = async (actor, action, targetType = null, targetId = null, details = {}) => {
  try { await q('INSERT INTO audit_logs(actor_id,actor_username,action,target_type,target_id,details,ts) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7)',
    [actor?.id || null, actor?.username || 'system', action, targetType, targetId == null ? null : String(targetId), JSON.stringify(details || {}), Date.now()]); }
  catch (e) { console.error('[audit log failed]', e.message); }
};
const init = () => pool.query(`
CREATE TABLE IF NOT EXISTS users(id SERIAL PRIMARY KEY, username TEXT UNIQUE NOT NULL, email TEXT UNIQUE NOT NULL,
  pass TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'member', verified BOOLEAN NOT NULL DEFAULT false, token TEXT, phone TEXT);
CREATE TABLE IF NOT EXISTS chat_groups(id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL, pass TEXT NOT NULL, created_by INT, description TEXT NOT NULL DEFAULT '');
ALTER TABLE chat_groups ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';
ALTER TABLE chat_groups ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE chat_groups ADD COLUMN IF NOT EXISTS ai_assistant BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS ai_auto_reply BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS barkalmo_account_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS users_barkalmo_account_id_idx ON users(barkalmo_account_id) WHERE barkalmo_account_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS dm_messages(id BIGSERIAL PRIMARY KEY, sender_id INT NOT NULL, recipient_id INT NOT NULL, body TEXT NOT NULL, ts BIGINT NOT NULL, ai_generated BOOLEAN NOT NULL DEFAULT false);
CREATE INDEX IF NOT EXISTS dm_messages_pair ON dm_messages(sender_id,recipient_id,id);
CREATE TABLE IF NOT EXISTS ai_private_messages(id BIGSERIAL PRIMARY KEY,user_id INT NOT NULL,role TEXT NOT NULL CHECK(role IN ('user','assistant')),body TEXT NOT NULL,ts BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS ai_private_messages_user ON ai_private_messages(user_id,id);
CREATE TABLE IF NOT EXISTS members(group_id INT, user_id INT, PRIMARY KEY(group_id, user_id));
CREATE TABLE IF NOT EXISTS messages(id SERIAL PRIMARY KEY, group_id INT, user_id INT, kind TEXT, body TEXT, ts BIGINT);
ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_id INT;
CREATE INDEX IF NOT EXISTS messages_group ON messages(group_id, id);
CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, group_id INT, name TEXT, size INT);
ALTER TABLE files ADD COLUMN IF NOT EXISTS uploaded_by INT;
ALTER TABLE files ADD COLUMN IF NOT EXISTS ts BIGINT;
ALTER TABLE files ADD COLUMN IF NOT EXISTS data BYTEA;
ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT;
CREATE TABLE IF NOT EXISTS announcements(id SERIAL PRIMARY KEY, user_id INT, title TEXT, body TEXT, ts BIGINT);
ALTER TABLE users ADD COLUMN IF NOT EXISTS perms TEXT[];
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS reset_exp BIGINT;
CREATE TABLE IF NOT EXISTS group_grants(group_id INT, user_id INT, PRIMARY KEY(group_id, user_id));
CREATE TABLE IF NOT EXISTS pw_resets(id SERIAL PRIMARY KEY, user_id INT, requested_by INT, status TEXT NOT NULL DEFAULT 'pending', ts BIGINT);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at BIGINT NOT NULL DEFAULT (extract(epoch from now()) * 1000)::bigint;
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login BIGINT;
CREATE TABLE IF NOT EXISTS login_events(id BIGSERIAL PRIMARY KEY, user_id INT, identifier TEXT, success BOOLEAN NOT NULL, ts BIGINT NOT NULL, user_agent TEXT);
CREATE INDEX IF NOT EXISTS login_events_ts ON login_events(ts DESC);
CREATE INDEX IF NOT EXISTS login_events_user ON login_events(user_id, ts DESC);
CREATE TABLE IF NOT EXISTS audit_logs(id BIGSERIAL PRIMARY KEY, actor_id INT, actor_username TEXT, action TEXT NOT NULL, target_type TEXT, target_id TEXT, details JSONB NOT NULL DEFAULT '{}'::jsonb, ts BIGINT NOT NULL);
CREATE INDEX IF NOT EXISTS audit_logs_ts ON audit_logs(ts DESC);
CREATE INDEX IF NOT EXISTS audit_logs_actor ON audit_logs(actor_id, ts DESC);`);

/* ---------- Cloudflare R2 (S3-compatible) file storage ---------- */
// Any S3-compatible storage works. Cloudflare R2: set R2_* vars. Others (e.g. Supabase Storage): set S3_ENDPOINT, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, S3_BUCKET.
const generic = !!E.S3_ENDPOINT, BUCKET = E.S3_BUCKET || E.R2_BUCKET;
const accessKeyId = E.S3_ACCESS_KEY_ID || E.R2_ACCESS_KEY_ID, secretAccessKey = E.S3_SECRET_ACCESS_KEY || E.R2_SECRET_ACCESS_KEY;
const endpoint = generic ? E.S3_ENDPOINT : (E.R2_ACCOUNT_ID ? `https://${E.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : null);
const r2 = endpoint && accessKeyId && secretAccessKey && BUCKET ? new S3Client({
  region: E.S3_REGION || 'auto', endpoint, forcePathStyle: generic, credentials: { accessKeyId, secretAccessKey } }) : null;
if (!r2) console.warn('R2 is not configured: shared files will be stored in PostgreSQL instead.');

// Admin rights (like page roles). The super admin chooses which of these each admin gets.
const PERMS = ['announce', 'groups', 'users', 'confirm', 'resets', 'delete', 'analytics', 'activity', 'login_history', 'content'];
const setting = async (k, d) => (await one('SELECT value FROM settings WHERE key=$1', [k]))?.value ?? d;
const promote = async () => {   // roles come from the env lists every time the app starts
  if (bootstrapSuperEmail && bootstrapSuperPassword) {
    if (bootstrapSuperPassword.length < 12) throw new Error('SUPERADMIN_PASSWORD must be at least 12 characters.');
    let u = await one('SELECT id FROM users WHERE lower(email)=$1', [bootstrapSuperEmail]);
    if (u) {
      await q("UPDATE users SET role='superadmin', verified=true, token=NULL, pass=$2 WHERE id=$1",
        [u.id, await bcrypt.hash(bootstrapSuperPassword, 12)]);
    } else {
      const base = (bootstrapSuperEmail.split('@')[0] || 'superadmin').replace(/[^a-z0-9_.-]/g, '_').slice(0, 20) || 'superadmin';
      let username = base, i = 1;
      while (await one('SELECT 1 FROM users WHERE lower(username)=lower($1)', [username])) username = (base.slice(0, 17) + i++).slice(0, 24);
      await q("INSERT INTO users(username,email,pass,role,verified) VALUES($1,$2,$3,'superadmin',true)",
        [username, bootstrapSuperEmail, await bcrypt.hash(bootstrapSuperPassword, 12)]);
    }
  }
  if (supers.length) await q("UPDATE users SET role='superadmin', verified=true, token=NULL, perms=NULL WHERE lower(email) = ANY($1)", [supers]);
  await q("UPDATE users SET perms=$1 WHERE role='admin' AND perms IS NULL", [PERMS]);   // admins that existed before rights were introduced keep full rights
};

/* ---------- mail ---------- */
const mailer = E.SMTP_HOST ? nodemailer.createTransport({ host: E.SMTP_HOST, port: +E.SMTP_PORT || 587,
  auth: E.SMTP_USER ? { user: E.SMTP_USER, pass: E.SMTP_PASS } : undefined }) : null;
// Email over HTTPS (works on Render's free plan, which blocks SMTP): Resend or Brevo. Brevo's web API (works on Render's free plan, which blocks SMTP). Fallback: SMTP (paid Render plans, other hosts).
const parseFrom = s => { const m = /^\s*"?([^"<]*?)"?\s*<(.+)>\s*$/.exec(s || ''); return m ? { name: m[1].trim() || 'Barkalmo Community', email: m[2].trim() } : { name: 'Barkalmo Community', email: String(s || '').trim() }; };
const AGENT = E.MAIL_NAME || 'Barkalmo Community Agent';
async function sendMail(to, subject, html) {
  const addr = parseFrom(E.MAIL_FROM).email, from = `${AGENT} <${addr}>`;
  try {
    if (E.RESEND_API_KEY) {
      const r = await fetch('https://api.resend.com/emails', { method: 'POST',
        headers: { Authorization: `Bearer ${E.RESEND_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from, to: [to], subject, html }) });
      if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`);
    } else if (E.BREVO_API_KEY) {
      const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST',
        headers: { 'api-key': E.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender: { name: AGENT, email: addr }, to: [{ email: to }], subject, htmlContent: html }) });
      if (!r.ok) throw new Error(`Brevo ${r.status}: ${await r.text()}`);
    } else if (mailer) await mailer.sendMail({ from, to, subject, html });
    else throw new Error('no email provider is configured');
    return true;
  } catch (e) { console.error('[email failed]', e.message); return false; }
}
const confirmMail = (email, username, token) => sendMail(email, 'Confirm your Barkalmo Community account',
  `<p>Hi ${username},</p><p><a href="${BASE}/api/verify?token=${token}">Confirm your email</a> to activate your Barkalmo Community account.</p><p>If you did not sign up, you can ignore this message.</p><p>Barkalmo Community Agent</p>`);

/* ---------- app ---------- */
const app = express(), server = http.createServer(app);
const APP_ORIGINS = new Set(['https://community.barkalmo.co.ke', 'https://barkalmo-community.onrender.com', 'https://localhost', 'http://localhost', 'capacitor://localhost']);
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && APP_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
const io = new Server(server, { cors: { origin: [...APP_ORIGINS], methods: ['GET', 'POST'] } });
app.set('trust proxy', 1);
app.use(helmet({
  // Allow the Community app to be displayed inside the Barkalmo Digital Platform.
  // Other websites remain blocked from framing this app.
  frameguard: false,
  contentSecurityPolicy: { directives: {
    defaultSrc: ["'self'"], scriptSrc: ["'self'", "'unsafe-inline'", 'https://community.barkalmo.co.ke'],
    styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    fontSrc: ['https://fonts.gstatic.com'], connectSrc: ["'self'", 'ws:', 'wss:', 'https://community.barkalmo.co.ke', 'wss://community.barkalmo.co.ke'],
    imgSrc: ["'self'", 'data:', 'blob:', 'https://images.unsplash.com', 'https://qgwwnsofmdzrufhcgcpx.supabase.co'],
    mediaSrc: ["'self'", 'blob:', 'https://qgwwnsofmdzrufhcgcpx.supabase.co'],
    frameAncestors: ["'self'", 'https://barkalmo.co.ke', 'https://www.barkalmo.co.ke']
  } }
}));
app.use(express.json({ limit: '20kb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/healthz', (_, res) => res.send('ok'));
// Serve installer links from the same Render/custom-domain origin as the web app.
// The browser follows the redirect directly, avoiding cross-origin HEAD/CORS checks.
const DOWNLOAD_BUCKET = E.COMMUNITY_DOWNLOAD_BUCKET || 'barkalmo-community-downloads';
app.get('/downloads/:platform', (req, res) => {
  const platform = String(req.params.platform || '').toLowerCase();
  const files = { android: 'android/latest.apk', windows: 'windows/latest.exe' };
  if (!files[platform]) return res.status(404).send('Unknown installer platform.');
  if (!SUPABASE_URL) return res.status(503).send('Installer storage is not configured.');
  const base = SUPABASE_URL.endsWith('/') ? SUPABASE_URL.slice(0, -1) : SUPABASE_URL;
  const target = `${base}/storage/v1/object/public/${encodeURIComponent(DOWNLOAD_BUCKET)}/${files[platform].split('/').map(encodeURIComponent).join('/')}`;
  res.setHeader('Cache-Control', 'no-store');
  return res.redirect(302, target);
});
const authLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 30 });
const aiTestLimit = rateLimit({ windowMs: 15 * 60 * 1000, max: 3, standardHeaders: true, legacyHeaders: false });
const sign = u => jwt.sign({ id: u.id, username: u.username, role: u.role }, E.JWT_SECRET, { expiresIn: '7d' });
const clean = (s, n = 60) => String(s || '').trim().slice(0, n);
const h = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(e => { console.error(e); const status=Number.isInteger(e?.status)&&e.status>=400&&e.status<=599?e.status:500; res.status(status).json({ error: status<500?(e.message||'The request could not be completed.'):'Server error. Please try again.' }); });
// Access: members, the super admin (everything), and admins the super admin granted that group to. Admins do NOT get every group.
const isMember = async (g, u) => Number.isInteger(g) && Number.isInteger(u) && !!(await one(
  `SELECT 1 FROM users x JOIN chat_groups g ON g.id=$1 WHERE x.id=$2 AND (g.is_public=true OR x.role='superadmin' OR EXISTS(SELECT 1 FROM members m WHERE m.group_id=$1 AND m.user_id=$2)
   OR (x.role='admin' AND EXISTS(SELECT 1 FROM group_grants k WHERE k.group_id=$1 AND k.user_id=$2)))`, [g, u]));

const AI_ENGINE_URL = String(E.BARKALMO_AI_ENGINE_URL || 'https://barkalmo-ai-engine-k9tz.onrender.com').replace(/\/+$/, '');
const AI_APP_ID = String(E.BARKALMO_AI_APP_ID || 'community').trim();
const aiConfiguration = () => {
  const missing = [];
  if (!AI_ENGINE_URL) missing.push('BARKALMO_AI_ENGINE_URL');
  if (!E.BARKALMO_AI_APP_KEY) missing.push('BARKALMO_AI_APP_KEY');
  if (!E.BARKALMO_AI_CONTEXT_SECRET) missing.push('BARKALMO_AI_CONTEXT_SECRET');
  return { configured: missing.length === 0, missing, appId: AI_APP_ID, engineUrl: AI_ENGINE_URL };
};
async function barkalmoAI({ userId, message, history = [] }) {
  const key=E.BARKALMO_AI_APP_KEY, secret=E.BARKALMO_AI_CONTEXT_SECRET;
  const text=String(message||'').trim();
  if (!text || text.length > 8000) throw new Error('AI messages must contain between 1 and 8,000 characters.');
  if (!aiConfiguration().configured) throw new Error('Barkalmo AI is not fully configured for Community Hub. Ask an administrator to complete the AI connection settings.');
  const now=Math.floor(Date.now()/1000);
  const payload=Buffer.from(JSON.stringify({aud:AI_APP_ID,sub:String(userId),iat:now,exp:now+300})).toString('base64url');
  const signature=crypto.createHmac('sha256',secret).update(payload).digest('base64url');
  const safeHistory=(Array.isArray(history)?history:[]).slice(-12).filter(x=>x && ['user','assistant'].includes(x.role) && typeof x.content==='string').map(x=>({role:x.role,content:x.content.slice(0,4000)}));
  const messages=[...safeHistory,{role:'user',content:text}];
  let response;
  try {
    response=await fetch(AI_ENGINE_URL+'/v1/chat',{method:'POST',headers:{'content-type':'application/json','x-barkalmo-app':AI_APP_ID,authorization:'Bearer '+key,'x-barkalmo-context':payload+'.'+signature},body:JSON.stringify({messages,max_tokens:1200,temperature:0.25}),signal:AbortSignal.timeout(100000)});
  } catch (error) {
    console.error('[community AI transport]', error?.name || 'Error', error?.message || 'request failed');
    throw new Error(error?.name === 'TimeoutError' ? 'Barkalmo AI took too long to respond. Please try again.' : 'Barkalmo AI could not reach its service. Please try again shortly.');
  }
  const data=await response.json().catch(()=>({}));
  if(!response.ok) {
    console.error('[community AI response]', {status:response.status, requestId:data.request_id || null, error:String(data.error || '').slice(0,240)});
    if(response.status===401 || response.status===403) throw new Error('The Community Hub AI connection was rejected. An administrator must check its app credentials.');
    if(response.status===429) throw new Error('Barkalmo AI is busy or the usage limit has been reached. Please try again later.');
    throw new Error('Barkalmo AI is temporarily unavailable. Please try again shortly.');
  }
  const answer=String(data.text ?? data.response ?? '').trim();
  if(!answer) throw new Error('Barkalmo AI returned an empty response. Please try again.');
  return answer;
}

let AI_BOT_ID=null, AI_ASSISTANT_GROUP_ID=null;
async function ensureAICommunity() {
  const bot=await one(`INSERT INTO users(username,email,pass,role,verified,display_name) VALUES('barkalmo_ai','barkalmo-ai@community.invalid',$1,'bot',true,'Barkalmo AI')
    ON CONFLICT(username) DO UPDATE SET display_name='Barkalmo AI',role='bot',verified=true RETURNING id`,[await bcrypt.hash(crypto.randomBytes(32).toString('hex'),12)]);
  AI_BOT_ID=bot.id;
  const group=await one(`INSERT INTO chat_groups(name,pass,created_by,description,is_public,ai_assistant)
    VALUES('AI Assistant',$1,$2,'Chat privately with Barkalmo AI. Each member has a separate private conversation.',true,true)
    ON CONFLICT(name) DO UPDATE SET is_public=true,ai_assistant=true,description=EXCLUDED.description RETURNING id`,[await bcrypt.hash(crypto.randomBytes(32).toString('hex'),12),bot.id]);
  AI_ASSISTANT_GROUP_ID=group.id;
  await q('INSERT INTO members(group_id,user_id) SELECT $1,id FROM users WHERE role<>$2 ON CONFLICT DO NOTHING',[group.id,'bot']);
  await q('INSERT INTO members(group_id,user_id) SELECT id,$1 FROM chat_groups WHERE ai_assistant=false ON CONFLICT DO NOTHING',[AI_BOT_ID]);
}
async function generateGroupAI(groupId,userId,prompt) {
  if (!/@barkalmo\s*ai\b/i.test(prompt) && !/@barkalmo_ai\b/i.test(prompt)) return;
  const history=(await q(`SELECT m.body,m.user_id FROM messages m WHERE m.group_id=$1 ORDER BY m.id DESC LIMIT 13`,[groupId])).reverse()
    .slice(0,-1).map(x=>({role:x.user_id===AI_BOT_ID?'assistant':'user',content:String(x.body||'').slice(0,2000)}));
  const answer=await barkalmoAI({userId,message:prompt.replace(/@barkalmo\s*ai|@barkalmo_ai/ig,'').trim()||prompt,history});
  const ts=Date.now(),row=await one('INSERT INTO messages(group_id,user_id,kind,body,ts) VALUES($1,$2,\'text\',$3,$4) RETURNING id',[groupId,AI_BOT_ID,answer,ts]);
  const message={groupId,id:row.id,kind:'text',body:answer,ts,username:'Barkalmo AI',user_id:AI_BOT_ID,ai:true};
  io.to('g'+groupId).emit('msg',message);
  return message;
}


async function auth(req, res, next) {
  // Separate invalid/expired tokens from database failures. A transient PostgreSQL
  // error must never be misreported as an expired session (which makes the client
  // discard a perfectly valid login and appear to bounce back to the sign-in page).
  let payload;
  try {
    payload = jwt.verify((req.headers.authorization || '').replace(/^Bearer\s+/i, ''), E.JWT_SECRET);
  } catch {
    return res.status(401).json({ error: 'Your sign-in token is invalid or expired. Please sign in again.' });
  }
  let u;
  try {
    u = await one('SELECT id, username, role, perms FROM users WHERE id=$1', [payload.id]);
  } catch (err) {
    console.error('Authentication database lookup failed:', err);
    return res.status(503).json({ error: 'The account service is temporarily unavailable. Your saved sign-in has not been cleared. Please retry shortly.' });
  }
  if (!u) return res.status(401).json({ error: 'This account is no longer available. Please sign in again.' });
  req.user = u;
  return next();
}
const adminOnly = (req, res, next) => ['admin', 'superadmin'].includes(req.user.role) ? next() : res.status(403).json({ error: 'Admins only.' });
const can = (req, p) => req.user.role === 'superadmin' || (req.user.role === 'admin' && (req.user.perms || []).includes(p));
const need = p => (req, res, next) => can(req, p) ? next() : res.status(403).json({ error: 'You do not have permission for that.' });
const superOnly = (req, res, next) => req.user.role === 'superadmin' ? next() : res.status(403).json({ error: 'Super admin only.' });

/* ---------- homepage content management ---------- */
const DEFAULT_HOME_CONTENT = [
  { id:'welcome', kicker:'WELCOME TO BARKALMO', title:'Digital help, made human.', description:'Get friendly assistance with everyday computer use, online services and practical digital tasks.', cta:'Explore Barkalmo', url:'https://barkalmo.co.ke', image:'https://images.unsplash.com/photo-1759143545924-beb85b33c0f1?auto=format&fit=crop&w=1600&q=85', enabled:true, order:1 },
  { id:'learning', kicker:'LEARN · PRACTISE · GROW', title:'Build skills for the digital world.', description:'Learn Microsoft Office, coding and practical technology skills through guided, hands-on training at Barkalmo Code Studio.', cta:'Discover learning', url:'https://barkalmo.co.ke', image:'https://images.unsplash.com/photo-1758270705317-3ef6142d306f?auto=format&fit=crop&w=1600&q=85', enabled:true, order:2 },
  { id:'data', kicker:'DATA · INSIGHT · INNOVATION', title:'Make your data work for you.', description:'Get support in data analysis, visualisation, statistical tools, predictive modelling and AI-powered solutions.', cta:'Explore data services', url:'https://barkalmo.co.ke', image:'https://images.unsplash.com/photo-1758873268745-dd2cf0d677b5?auto=format&fit=crop&w=1600&q=85', enabled:true, order:3 },
  { id:'community', kicker:'CONNECT FROM ANYWHERE', title:'Work together. Stay connected.', description:'Collaborate on projects, grow your digital presence, learn digital marketing and connect through online sessions and community spaces.', cta:'Connect with Barkalmo', url:'https://barkalmo.co.ke', image:'https://images.unsplash.com/photo-1766074903112-79661da9ab45?auto=format&fit=crop&w=1600&q=85', enabled:true, order:5 }
];
app.get('/api/homepage-content', h(async (_req,res) => {
  const raw = await setting('homepage_content', '');
  let items = DEFAULT_HOME_CONTENT;
  if (raw) { try { const parsed = JSON.parse(raw); if (Array.isArray(parsed)) items = parsed; } catch {} }
  res.json(items.filter(x => x && x.enabled !== false).sort((a,b) => (+a.order||0)-(+b.order||0)));
}));
app.post('/api/admin/homepage-media', auth, need('content'), express.raw({ type: () => true, limit: '5mb' }), h(async (req,res) => {
  if (!homeMediaStore) return res.status(503).json({error:'Homepage media storage is not connected. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to the Render service environment.'});
  const mime=String(req.headers['content-type']||'').toLowerCase();
  if (!(mime.startsWith('image/') || mime.startsWith('video/'))) return res.status(415).json({error:'Only image and video files are accepted.'});
  if (!req.body || !req.body.length) return res.status(400).json({error:'Choose a media file first.'});
  if (req.body.length > 5*1024*1024) return res.status(413).json({error:'Media files must be 5 MB or smaller.'});
  const ext=({ 'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/avif':'avif','image/bmp':'bmp','image/tiff':'tif','image/heic':'heic','image/heif':'heif','video/mp4':'mp4','video/webm':'webm','video/ogg':'ogv','video/quicktime':'mov','video/x-m4v':'m4v','video/x-matroska':'mkv','video/x-msvideo':'avi','video/x-ms-wmv':'wmv','video/x-flv':'flv','video/3gpp':'3gp','video/3gpp2':'3g2' })[mime];
  if (!ext) return res.status(415).json({error:'Supported formats: JPG, PNG, WEBP, GIF, AVIF, BMP, TIFF, HEIC, HEIF, MP4, WEBM, OGV, MOV, M4V, MKV, AVI, WMV, FLV and 3GP.'});
  const key='homepage/'+Date.now()+'-'+crypto.randomUUID()+'.'+ext;
  try { await scanCommunityUpload(req.body, mime); }
  catch (scanError) { return res.status(scanError.status || 503).json({error:scanError.message || 'Media scanning is unavailable.'}); }
  const {error}=await homeMediaStore.storage.from(HOME_MEDIA_BUCKET).upload(key,req.body,{contentType:mime,upsert:false,cacheControl:'31536000'});
  if(error){console.error('[homepage media upload]',error.message);return res.status(502).json({error:'Supabase could not store this file. Check the media bucket configuration.'});}
  const {data}=homeMediaStore.storage.from(HOME_MEDIA_BUCKET).getPublicUrl(key);
  res.json({ok:true,url:data.publicUrl,mime,kind:mime.startsWith('video/')?'video':'image',name:key.split('/').pop()});
}));
app.get('/api/admin/homepage-content', auth, need('content'), h(async (_req,res) => {
  const raw = await setting('homepage_content', '');
  if (!raw) return res.json(DEFAULT_HOME_CONTENT);
  try { const parsed = JSON.parse(raw); return res.json(Array.isArray(parsed) ? parsed : DEFAULT_HOME_CONTENT); }
  catch { return res.json(DEFAULT_HOME_CONTENT); }
}));
app.post('/api/admin/homepage-content', auth, need('content'), h(async (req,res) => {
  const items = req.body.items;
  if (!Array.isArray(items) || items.length < 1 || items.length > 12) return res.status(400).json({error:'Keep between 1 and 12 homepage scenes.'});
  const cleanItems = [];
  for (let i=0;i<items.length;i++) {
    const x=items[i]||{}, url=String(x.url||'').trim(), image=String(x.image||'').trim();
    if (!/^https:\/\//i.test(url)) return res.status(400).json({error:'Every button link must use HTTPS.'});
    if (image && !/^https:\/\//i.test(image)) return res.status(400).json({error:'Every image link must use HTTPS.'});
    const title=clean(x.title,100), description=clean(x.description,500);
    if (!title || !description) return res.status(400).json({error:'Each scene needs a title and description.'});
    cleanItems.push({id:clean(x.id,40)||('scene-'+(i+1)),kicker:clean(x.kicker,80),title,description,cta:clean(x.cta,40)||'Learn more',url,image,media: /^https:\/\//i.test(String(x.media||'')) ? String(x.media).slice(0,1000) : '', mediaType: ['image','video'].includes(x.mediaType) ? x.mediaType : '', enabled:x.enabled!==false,order:i+1});
  }
  await q("INSERT INTO settings(key,value) VALUES('homepage_content',$1) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value",[JSON.stringify(cleanItems)]);
  await recordAudit(req.user,'homepage.content.update','homepage','scenes',{count:cleanItems.length});
  res.json({ok:true,count:cleanItems.length});
}));
 
/* ---------- accounts ---------- */
app.post('/api/register', authLimit, h(async (req, res) => {
  const username = clean(req.body.username, 24), email = clean(req.body.email, 120).toLowerCase(), pw = String(req.body.password || '');
  if (!/^[\w.-]{3,24}$/.test(username)) return res.status(400).json({ error: 'Username: 3 to 24 letters, numbers, dot, dash or underscore.' });
  if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (pw.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  if ((await setting('signups_open', 'true')) !== 'true') return res.status(403).json({ error: 'New registrations are closed right now.' });
  const needConfirm = (await setting('require_confirmation', 'true')) === 'true', token = crypto.randomBytes(32).toString('hex');
  const role = supers.includes(email) ? 'superadmin' : admins.includes(email) ? 'admin' : 'member';
  try {
    await q('INSERT INTO users(username,email,pass,role,token,perms,verified) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [username, email, await bcrypt.hash(pw, 12), role, needConfirm ? token : null, role === 'admin' ? PERMS : null, !needConfirm]);
  } catch (e) { if (e.code === '23505') return res.status(409).json({ error: 'That username or email is already registered.' }); throw e; }
  if (!needConfirm) return res.json({ ok: true, message: 'Account created. You can sign in now.' });
  const sent = await confirmMail(email, username, token);
  res.json({ ok: true, message: sent ? 'Check your email to confirm your account. Look in spam too.'
    : 'Account created, but we could not send the email. Please contact an admin to confirm your account.' });
}));

app.get('/api/verify', h(async (req, res) => {
  const r = await pool.query('UPDATE users SET verified=true, token=NULL WHERE token=$1', [String(req.query.token || '')]);
  res.redirect(r.rowCount ? '/?verified=1' : '/?verified=0');
}));

app.post('/api/login', authLimit, h(async (req, res) => {
  const id = clean(req.body.username, 120).toLowerCase();
  const u = await one('SELECT * FROM users WHERE lower(username)=$1 OR email=$1', [id]);
  if (!u || !(await bcrypt.compare(String(req.body.password || ''), u.pass))) {
    try { await q('INSERT INTO login_events(identifier,success,ts,user_agent) VALUES($1,false,$2,$3)', [id.slice(0,120), Date.now(), clean(req.headers['user-agent'], 240)]); } catch {}
    return res.status(401).json({ error: 'Wrong username or password.' });
  }
  if (!u.verified) {
    if (u.token) confirmMail(u.email, u.username, u.token); // resend the confirmation email
    return res.status(403).json({ error: 'Confirm your email first. We just sent you a new confirmation email.' });
  }
  if(u.barkalmo_account_id)return res.status(403).json({code:'USE_CENTRAL_ACCOUNT',error:'This profile is linked to Barkalmo. Continue through the central Account Centre.'});
  await q('UPDATE users SET last_login=$1 WHERE id=$2', [Date.now(), u.id]);
  await q('INSERT INTO login_events(user_id,identifier,success,ts,user_agent) VALUES($1,$2,true,$3,$4)', [u.id, u.username, Date.now(), clean(req.headers['user-agent'], 240)]);
  await recordAudit(u, 'auth.login', 'user', u.id, { method: 'password' });
  res.json({ token: sign(u), user: { id: u.id, username: u.username, role: u.role } });
}));

// Single sign-on: barkalmo.co.ke signs {email,name,role} with SSO_SECRET (HS256, 5 min) and redirects to BASE/sso?token=...
async function exchangeCentralBarkalmoCode({code,redirectUri,codeVerifier}){
  const secret=String(E.BARKALMO_SSO_CLIENT_SECRET__COMMUNITY_HUB||E.BARKALMO_SSO_CLIENT_SECRET||'');
  const configuredRedirects=String(E.BARKALMO_SSO_REDIRECTS__COMMUNITY_HUB||E.BARKALMO_SSO_REDIRECT_URI||'').split(',').map(value=>value.trim()).filter(Boolean);
  if(secret.length<43||!configuredRedirects.length)return Object.assign(new Error('Central Barkalmo sign-in is not configured on this Community service.'),{status:503});
  if(!configuredRedirects.includes(redirectUri)||typeof code!=='string'||code.length<32||code.length>128||typeof codeVerifier!=='string'||!/^[A-Za-z0-9._~-]{43,128}$/.test(codeVerifier))return Object.assign(new Error('The central sign-in response is invalid.'),{status:400});
  const apiBase=String(E.BARKALMO_SSO_API_URL||'https://barkalmo-ecosystem-api.onrender.com').replace(/\/+$/,'');
  const response=await fetch(apiBase+'/api/sso/exchange',{method:'POST',headers:{'content-type':'application/json',authorization:'Basic '+Buffer.from('community-hub:'+secret).toString('base64')},body:JSON.stringify({code,redirectUri,codeVerifier}),signal:AbortSignal.timeout(10000)});
  const payload=await response.json().catch(()=>({}));
  if(!response.ok||!payload.data?.accountId)throw Object.assign(new Error(payload.error?.message||'Central account verification failed.'),{status:response.status>=500?503:401});
  return String(payload.data.accountId);
}
app.post('/api/sso/login',authLimit,h(async(req,res)=>{
  const accountId=await exchangeCentralBarkalmoCode({code:req.body?.code,redirectUri:req.body?.redirectUri,codeVerifier:req.body?.codeVerifier});
  const u=await one('SELECT id,username,role,perms FROM users WHERE barkalmo_account_id=$1',[accountId]);
  if(!u){
    const ticket=jwt.sign({purpose:'barkalmo-account-link',accountId},E.JWT_SECRET,{algorithm:'HS256',expiresIn:'5m',issuer:'barkalmo-community-sso'});
    return res.status(409).json({code:'ACCOUNT_LINK_REQUIRED',ticket,message:'Sign in once with your existing Community username and password to securely link this Barkalmo account. Your Community groups and permissions will be preserved.'});
  }
  await q('UPDATE users SET last_login=$1 WHERE id=$2',[Date.now(),u.id]);
  await q('INSERT INTO login_events(user_id,identifier,success,ts,user_agent) VALUES($1,$2,true,$3,$4)',[u.id,'barkalmo-account',Date.now(),clean(req.headers['user-agent'],240)]);
  await recordAudit(u,'auth.login','user',u.id,{method:'barkalmo-central-sso'});
  res.json({token:sign(u),user:{id:u.id,username:u.username,role:u.role}});
}));
app.post('/api/sso/link-confirm',auth,h(async(req,res)=>{
  let ticket;
  try{ticket=jwt.verify(String(req.body?.ticket||''),E.JWT_SECRET,{algorithms:['HS256'],issuer:'barkalmo-community-sso'});}catch{return res.status(401).json({error:'The account-link confirmation expired. Start central sign-in again.'});}
  if(ticket.purpose!=='barkalmo-account-link'||typeof ticket.accountId!=='string'||!ticket.accountId)return res.status(400).json({error:'The account-link confirmation is invalid.'});
  try{
    const linked=await one('UPDATE users SET barkalmo_account_id=$1 WHERE id=$2 AND (barkalmo_account_id IS NULL OR barkalmo_account_id=$1) RETURNING id',[ticket.accountId,req.user.id]);
    if(!linked)return res.status(409).json({error:'This Community account is already linked to a different Barkalmo account.'});
    await recordAudit(req.user,'auth.account.link','user',req.user.id,{provider:'barkalmo-central-account'});
    res.json({ok:true,linked:true});
  }catch(error){if(error.code==='23505')return res.status(409).json({error:'That Barkalmo account is already linked to another Community account.'});throw error;}
}));
app.get('/auth/barkalmo/callback',(req,res)=>res.sendFile(path.join(__dirname,'public','index.html')));

app.get('/sso', h(async (req, res) => {
  if (!E.SSO_SECRET) return res.status(503).send('SSO is not configured.');
  let c; try { c = jwt.verify(String(req.query.token || ''), E.SSO_SECRET, { algorithms: ['HS256'] }); }
  catch { return res.status(401).send('Invalid or expired sign-in link. Return to barkalmo.co.ke and try again.'); }
  const email = clean(c.email, 120).toLowerCase();
  let u = await one('SELECT * FROM users WHERE email=$1', [email]);
  if (!u) {
    const base = clean(c.name || email.split('@')[0], 20).replace(/[^\w.-]/g, '_'); let n = base, i = 1;
    while (await one('SELECT 1 FROM users WHERE username=$1', [n])) n = `${base}${i++}`;
    const role = supers.includes(email) ? 'superadmin' : (c.role === 'admin' || admins.includes(email)) ? 'admin' : 'member';
    u = await one('INSERT INTO users(username,email,pass,role,verified,perms) VALUES($1,$2,$3,$4,true,$5) RETURNING *',
      [n, email, await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10), role, role === 'admin' ? PERMS : null]);
  }
  await q('UPDATE users SET last_login=$1 WHERE id=$2', [Date.now(), u.id]);
  await q('INSERT INTO login_events(user_id,identifier,success,ts,user_agent) VALUES($1,$2,true,$3,$4)', [u.id, u.username, Date.now(), clean(req.headers['user-agent'], 240)]);
  await recordAudit(u, 'auth.login', 'user', u.id, { method: 'sso' });
  res.redirect(`/#sso=${sign(u)}`);
}));

/* ---------- groups ---------- */
// HTTP-backed group chat endpoints: sending and history do not depend on Socket.IO availability.
app.get('/api/groups/:id/messages', auth, h(async (req,res) => {
  const gid=Number(req.params.id);
  if (!(await isMember(gid,req.user.id))) return res.status(403).json({error:'Join the group first.'});
  const rows=await q(`SELECT m.id,m.kind,m.body,m.ts,u.username,m.user_id,m.reply_to_id,p.body AS reply_body,pu.username AS reply_username
    FROM messages m JOIN users u ON u.id=m.user_id LEFT JOIN messages p ON p.id=m.reply_to_id LEFT JOIN users pu ON pu.id=p.user_id
    WHERE m.group_id=$1 ORDER BY m.id DESC LIMIT 100`,[gid]);
  res.json(rows.reverse());
}));
app.post('/api/groups/:id/messages', auth, h(async (req,res) => {
  const gid=Number(req.params.id);
  if (!(await isMember(gid,req.user.id))) return res.status(403).json({error:'Join the group first.'});
  let kind=String(req.body.kind||'text'), body=String(req.body.body||'').trim();
  if (!['text','contact'].includes(kind)) return res.status(400).json({error:'Unsupported message type.'});
  if (kind==='contact') {
    const u=await one('SELECT display_name,email,phone FROM users WHERE id=$1',[req.user.id]);
    body=`Contact card\nName: ${u.display_name||req.user.username}\nEmail: ${u.email||'Not shared'}\nPhone: ${u.phone||'Not shared'}`;
  }
  body=clean(body,2000);
  if (!body) return res.status(400).json({error:'Write a message before sending.'});
  let reply=null;
  if(req.body.replyToId){reply=await one('SELECT m.id,m.body,u.username FROM messages m JOIN users u ON u.id=m.user_id WHERE m.id=$1 AND m.group_id=$2',[Number(req.body.replyToId),gid]);if(!reply)return res.status(404).json({error:'The message you are replying to is no longer available.'});}
  const ts=Date.now(), row=await one('INSERT INTO messages(group_id,user_id,kind,body,ts,reply_to_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[gid,req.user.id,kind,body,ts,reply?reply.id:null]);
  const message={groupId:gid,id:row.id,kind,body,ts,username:req.user.username,user_id:req.user.id,reply_to_id:reply?reply.id:null,reply_body:reply?reply.body:null,reply_username:reply?reply.username:null};
  io.to('g'+gid).emit('msg',message);
  let aiResponse=null;
  let aiError=null;
  if (kind==='text' && AI_BOT_ID && gid!==AI_ASSISTANT_GROUP_ID && /@barkalmo\\s*ai\\b|@barkalmo_ai\\b/i.test(body)) {
    try { aiResponse=await generateGroupAI(gid,req.user.id,body); }
    catch(e) { aiError=e.message || 'Barkalmo AI could not respond.'; console.error('[group AI]',e.message); }
  }
  res.json({ok:true,message,aiResponse,aiError});
}));
app.get('/api/calls/config', auth, h(async (_req,res) => {
  const urls=String(E.TURN_URLS||'').split(',').map(x=>x.trim()).filter(Boolean);
  const iceServers=[{urls:'stun:stun.l.google.com:19302'}];
  if(urls.length && E.TURN_USERNAME && E.TURN_CREDENTIAL) iceServers.push({urls,username:E.TURN_USERNAME,credential:E.TURN_CREDENTIAL});
  res.json({iceServers,turnConfigured:iceServers.length>1});
}));

app.get('/api/groups', auth, h(async (req, res) => res.json(await q(
  `SELECT g.id, g.name, g.description, g.is_public, g.ai_assistant, (g.is_public OR EXISTS(SELECT 1 FROM members m WHERE m.group_id=g.id AND m.user_id=$1) OR EXISTS(SELECT 1 FROM group_grants k WHERE k.group_id=g.id AND k.user_id=$1) OR $2::boolean) AS joined FROM chat_groups g ORDER BY g.ai_assistant DESC,g.name`,
  [req.user.id, req.user.role === 'superadmin']))));

app.post('/api/groups', auth, need('groups'), h(async (req, res) => {
  const name = clean(req.body.name, 40), description = clean(req.body.description, 500), pw = String(req.body.password || '');
  if (name.length < 2) return res.status(400).json({ error: 'Give the group a name.' });
  if (pw.length < 6) return res.status(400).json({ error: 'Group password must be at least 6 characters.' });
  let g; try { g = await one('INSERT INTO chat_groups(name,pass,created_by,description) VALUES($1,$2,$3,$4) RETURNING id', [name, await bcrypt.hash(pw, 12), req.user.id, description]); }
  catch (e) { if (e.code === '23505') return res.status(409).json({ error: 'A group with that name exists.' }); throw e; }
  await q('INSERT INTO members VALUES($1,$2) ON CONFLICT DO NOTHING', [g.id, req.user.id]);
  if (AI_BOT_ID) await q('INSERT INTO members VALUES($1,$2) ON CONFLICT DO NOTHING',[g.id,AI_BOT_ID]);
  res.json({ id: g.id, name, description });
}));

app.post('/api/groups/:id/join', authLimit, auth, h(async (req, res) => {
  const g = await one('SELECT * FROM chat_groups WHERE id=$1', [+req.params.id || 0]);
  if (!g) return res.status(404).json({ error: 'Group not found.' });
  if (g.is_public) { await q('INSERT INTO members VALUES($1,$2) ON CONFLICT DO NOTHING',[g.id,req.user.id]); return res.json({ok:true}); }
  if (!(await bcrypt.compare(String(req.body.password || ''), g.pass))) return res.status(401).json({ error: 'Wrong group password.' });
  await q('INSERT INTO members VALUES($1,$2) ON CONFLICT DO NOTHING', [g.id, req.user.id]);
  res.json({ ok: true });
}));

app.delete('/api/groups/:id', auth, need('groups'), h(async (req, res) => {
  const id = +req.params.id || 0;
  if (!(await isMember(id, req.user.id))) return res.status(403).json({ error: 'You do not have access to that group.' });
  if (r2) {
    const objs = (await q('SELECT id FROM files WHERE group_id=$1', [id])).map(f => ({ Key: `groups/${id}/${f.id}` }));
    for (let i = 0; i < objs.length; i += 1000)
      await r2.send(new DeleteObjectsCommand({ Bucket: BUCKET, Delete: { Objects: objs.slice(i, i + 1000) } })).catch(e => console.error('R2 cleanup', e.message));
  }
  for (const t of ['files', 'messages', 'members', 'group_grants']) await q(`DELETE FROM ${t} WHERE group_id=$1`, [id]);
  await q('DELETE FROM chat_groups WHERE id=$1', [id]); res.json({ ok: true });
}));


/* ---------- profiles, group details, announcements, admin dashboard ---------- */
const PROFILE = 'id, username, display_name, bio, email, phone, role';
app.get('/api/me', auth, h(async (req, res) => res.json(await one(`SELECT ${PROFILE}, perms, ai_auto_reply FROM users WHERE id=$1`, [req.user.id]))));
app.get('/api/ai/status',auth,h(async(_req,res)=>{const config=aiConfiguration();res.json({configured:config.configured,missing:config.missing,appId:config.appId,features:{privateChat:true,groupMentions:true,privateAutoReply:true}});}));
app.post('/api/ai/test',auth,adminOnly,aiTestLimit,h(async(req,res)=>{const reply=await barkalmoAI({userId:req.user.id,message:'Reply with the single word OK.',history:[]});res.json({ok:true,reply});}));
app.get('/api/ai/settings',auth,h(async(req,res)=>{const u=await one('SELECT ai_auto_reply FROM users WHERE id=$1',[req.user.id]);res.json({autoReply:!!u.ai_auto_reply});}));
app.put('/api/ai/settings',auth,h(async(req,res)=>{const enabled=!!req.body.autoReply;await q('UPDATE users SET ai_auto_reply=$1 WHERE id=$2',[enabled,req.user.id]);res.json({ok:true,autoReply:enabled});}));
app.get('/api/ai/chat',auth,h(async(req,res)=>{if(!AI_ASSISTANT_GROUP_ID)return res.status(503).json({error:'AI Assistant is initializing.'});const rows=await q('SELECT id,role,body,ts FROM ai_private_messages WHERE user_id=$1 ORDER BY id DESC LIMIT 100',[req.user.id]);res.json(rows.reverse());}));
app.post('/api/ai/chat',auth,h(async(req,res)=>{const body=clean(req.body.body,2000);if(!body)return res.status(400).json({error:'Write a message first.'});const ts=Date.now();const userMsg=await one("INSERT INTO ai_private_messages(user_id,role,body,ts) VALUES($1,'user',$2,$3) RETURNING id,role,body,ts",[req.user.id,body,ts]);const history=(await q('SELECT role,body FROM ai_private_messages WHERE user_id=$1 ORDER BY id DESC LIMIT 12',[req.user.id])).reverse().slice(0,-1).map(x=>({role:x.role,content:x.body}));try{const answer=await barkalmoAI({userId:req.user.id,message:body,history});const aiMsg=await one("INSERT INTO ai_private_messages(user_id,role,body,ts) VALUES($1,'assistant',$2,$3) RETURNING id,role,body,ts",[req.user.id,answer,Date.now()]);res.json({user:userMsg,assistant:aiMsg});}catch(e){res.status(502).json({error:e.message||'Barkalmo AI could not respond.'});}}));
app.get('/api/dm',auth,h(async(req,res)=>{const rows=await q(`SELECT u.id,u.username,u.display_name,MAX(m.id) AS last_id,(array_agg(m.body ORDER BY m.id DESC))[1] AS last_message,(array_agg(m.ts ORDER BY m.id DESC))[1] AS last_ts FROM users u JOIN dm_messages m ON ((m.sender_id=$1 AND m.recipient_id=u.id) OR (m.recipient_id=$1 AND m.sender_id=u.id)) WHERE u.id<>$1 AND u.role<>'bot' GROUP BY u.id ORDER BY MAX(m.id) DESC`,[req.user.id]);res.json(rows);}));
app.get('/api/dm/:userId/messages',auth,h(async(req,res)=>{const other=Number(req.params.userId);if(!Number.isInteger(other)||other===req.user.id)return res.status(400).json({error:'Choose another member.'});const rows=await q(`SELECT m.id,m.sender_id,m.recipient_id,m.body,m.ts,m.ai_generated,u.username FROM dm_messages m JOIN users u ON u.id=m.sender_id WHERE (m.sender_id=$1 AND m.recipient_id=$2) OR (m.sender_id=$2 AND m.recipient_id=$1) ORDER BY m.id DESC LIMIT 100`,[req.user.id,other]);res.json(rows.reverse());}));
app.post('/api/dm/:userId/messages',auth,h(async(req,res)=>{const other=Number(req.params.userId),body=clean(req.body.body,2000);if(!Number.isInteger(other)||other===req.user.id||!body)return res.status(400).json({error:'Choose a member and enter a message.'});const target=await one("SELECT id,username,ai_auto_reply FROM users WHERE id=$1 AND verified=true AND role<>'bot'",[other]);if(!target)return res.status(404).json({error:'Member not found.'});const ts=Date.now(),sent=await one('INSERT INTO dm_messages(sender_id,recipient_id,body,ts) VALUES($1,$2,$3,$4) RETURNING *',[req.user.id,other,body,ts]);const message={...sent,username:req.user.username};io.to('user'+other).emit('dm:message',message);io.to('user'+req.user.id).emit('dm:message',message);let autoReply=null;if(target.ai_auto_reply){try{const hist=(await q(`SELECT sender_id,body FROM dm_messages WHERE (sender_id=$1 AND recipient_id=$2) OR (sender_id=$2 AND recipient_id=$1) ORDER BY id DESC LIMIT 12`,[other,req.user.id])).reverse().map(x=>({role:x.sender_id===other?'assistant':'user',content:x.body}));const answer=await barkalmoAI({userId:other,message:`You are Barkalmo AI replying automatically on behalf of ${target.username}. Write a helpful, natural reply to the private message below. Be transparent that this is an AI-generated reply from Barkalmo AI, not a human-written message. Incoming message from ${req.user.username}: ${body}`,history:hist.slice(0,-1)});const reply=await one('INSERT INTO dm_messages(sender_id,recipient_id,body,ts,ai_generated) VALUES($1,$2,$3,$4,true) RETURNING *',[other,req.user.id,answer,Date.now()]);autoReply={...reply,username:'Barkalmo AI',ai_generated:true};io.to('user'+req.user.id).emit('dm:message',autoReply);io.to('user'+other).emit('dm:message',autoReply);}catch(e){console.error('[DM auto reply]',e.message);}}res.json({ok:true,message,autoReply});}));
app.post('/api/profile', auth, h(async (req, res) => {
  await q('UPDATE users SET phone=$1, display_name=$2, bio=$3 WHERE id=$4',
    [clean(req.body.phone, 20), clean(req.body.display_name, 40), clean(req.body.bio, 300), req.user.id]); res.json({ ok: true });
}));
app.get('/api/members',auth,h(async(req,res)=>{const term=clean(req.query.search,80);if(!term)return res.json([]);res.json(await q("SELECT id,username,display_name FROM users WHERE verified=true AND role<>'bot' AND id<>$1 AND (lower(username) LIKE lower($2) OR lower(email) LIKE lower($2) OR lower(coalesce(display_name,'')) LIKE lower($2)) ORDER BY username LIMIT 20",[req.user.id,'%'+term+'%']));}));
app.get('/api/users/:id', auth, h(async (req, res) => {
  const u = await one(`SELECT ${PROFILE} FROM users WHERE id=$1 AND verified`, [+req.params.id || 0]);
  u ? res.json(u) : res.status(404).json({ error: 'Member not found.' });
}));
app.get('/api/groups/:id', auth, h(async (req, res) => {
  const gid = Number(req.params.id);
  if (!(await isMember(gid, req.user.id))) return res.status(403).json({ error: 'Join the group first.' });
  const group = await one('SELECT id, name, description, created_by FROM chat_groups WHERE id=$1', [gid]);
  group ? res.json({ ...group, can_edit: can(req, 'groups') || group.created_by === req.user.id }) : res.status(404).json({ error: 'Group not found.' });
}));
app.put('/api/groups/:id', auth, h(async (req, res) => {
  const gid = Number(req.params.id);
  const group = await one('SELECT id, created_by FROM chat_groups WHERE id=$1', [gid]);
  if (!group || !(await isMember(gid, req.user.id))) return res.status(404).json({ error: 'Group not found.' });
  if (!(can(req, 'groups') || group.created_by === req.user.id)) return res.status(403).json({ error: 'Only the group creator or an authorized admin can edit its description.' });
  const description = clean(req.body.description, 500);
  await q('UPDATE chat_groups SET description=$1 WHERE id=$2', [description, gid]);
  res.json({ ok: true, description });
}));
app.get('/api/groups/:id/members', auth, h(async (req, res) => {
  const gid = +req.params.id; if (!(await isMember(gid, req.user.id))) return res.status(403).json({ error: 'Join the group first.' });
  res.json(await q(`SELECT u.id,u.username,u.display_name,u.role FROM users u WHERE EXISTS(SELECT 1 FROM members m WHERE m.group_id=$1 AND m.user_id=u.id) OR EXISTS(SELECT 1 FROM chat_groups g WHERE g.id=$1 AND g.is_public=true) ORDER BY u.username`,[gid]));
}));
// Legacy standalone file endpoints are retired: the unified Community UI must use the central Barkalmo session and private Ecosystem storage.
app.all(['/api/groups/:id/files', '/api/files/:fid'], auth, (req, res) =>
  res.status(410).json({ error: 'Community file sharing is now available through the central Barkalmo Ecosystem API.' })
);
app.get('/api/groups/:id/files', auth, h(async (req, res) => {
  const gid = +req.params.id; if (!(await isMember(gid, req.user.id))) return res.status(403).json({ error: 'Join the group first.' });
  res.json(await q('SELECT f.id AS fid, f.name, f.size, f.ts, u.username FROM files f LEFT JOIN users u ON u.id=f.uploaded_by WHERE f.group_id=$1 ORDER BY f.ts DESC NULLS LAST', [gid]));
}));

app.get('/api/announcements', auth, h(async (req, res) => res.json(await q(
  'SELECT a.id, a.title, a.body, a.ts, u.username FROM announcements a LEFT JOIN users u ON u.id=a.user_id ORDER BY a.id DESC LIMIT 50'))));
app.post('/api/announcements', auth, need('announce'), h(async (req, res) => {
  const title = clean(req.body.title, 100), body = clean(req.body.body, 2000);
  if (!title || !body) return res.status(400).json({ error: 'Add a title and a message.' });
  const a = await one('INSERT INTO announcements(user_id,title,body,ts) VALUES($1,$2,$3,$4) RETURNING id, title, body, ts', [req.user.id, title, body, Date.now()]);
  await recordAudit(req.user, 'announcement.create', 'announcement', a.id, { title });
  io.emit('announcement', { ...a, username: req.user.username }); res.json({ ok: true });
}));
app.delete('/api/announcements/:id', auth, need('announce'), h(async (req, res) => { await q('DELETE FROM announcements WHERE id=$1', [+req.params.id || 0]); await recordAudit(req.user, 'announcement.delete', 'announcement', req.params.id); res.json({ ok: true }); }));

app.get('/api/admin/users', auth, need('users'), h(async (req, res) => res.json(await q('SELECT id, username, display_name, email, phone, role, verified, created_at, last_login FROM users ORDER BY id'))));

// Dashboard analytics and audit data are permission-gated; assigned admins see only the data their rights permit.
app.get('/api/admin/analytics', auth, need('analytics'), h(async (req, res) => {
  let totals, groupTotal, messageTotal, fileTotal, logins, registrations, active, daily;
  if (req.user.role === 'superadmin') {
    totals = await one(`SELECT count(*)::int AS users, count(*) FILTER (WHERE verified)::int AS verified,
      count(*) FILTER (WHERE role='admin')::int AS admins, count(*) FILTER (WHERE role='superadmin')::int AS superadmins,
      count(*) FILTER (WHERE role='member')::int AS members FROM users`);
    const [g,m,f,l,r,a] = await Promise.all([
      one('SELECT count(*)::int AS total FROM chat_groups'), one('SELECT count(*)::int AS total FROM messages'),
      one('SELECT count(*)::int AS total FROM files'),
      one('SELECT count(*)::int AS total, count(*) FILTER (WHERE ts >= $1)::int AS today FROM login_events WHERE success=true', [Date.now()-86400000]),
      one('SELECT count(*)::int AS today FROM users WHERE created_at >= $1', [Date.now()-86400000]),
      one('SELECT count(DISTINCT user_id)::int AS today FROM login_events WHERE success=true AND ts >= $1', [Date.now()-86400000])
    ]);
    groupTotal=g.total; messageTotal=m.total; fileTotal=f.total; logins=l; registrations=r; active=a;
    daily = await q(`SELECT to_char(to_timestamp(ts/1000.0) AT TIME ZONE 'UTC','YYYY-MM-DD') AS day,
      count(*) FILTER (WHERE success)::int AS successful_logins, count(*) FILTER (WHERE NOT success)::int AS failed_logins
      FROM login_events WHERE ts >= $1 GROUP BY 1 ORDER BY 1`, [Date.now()-30*86400000]);
  } else {
    const scope = `(EXISTS(SELECT 1 FROM members m WHERE m.group_id=g.id AND m.user_id=$1)
      OR EXISTS(SELECT 1 FROM group_grants k WHERE k.group_id=g.id AND k.user_id=$1))`;
    const [g,m,f,memberCount,l] = await Promise.all([
      one(`SELECT count(*)::int AS total FROM chat_groups g WHERE ${scope}`, [req.user.id]),
      one(`SELECT count(*)::int AS total FROM messages x JOIN chat_groups g ON g.id=x.group_id WHERE ${scope}`, [req.user.id]),
      one(`SELECT count(*)::int AS total FROM files x JOIN chat_groups g ON g.id=x.group_id WHERE ${scope}`, [req.user.id]),
      one(`SELECT count(DISTINCT m.user_id)::int AS total FROM members m JOIN chat_groups g ON g.id=m.group_id WHERE ${scope}`, [req.user.id]),
      one('SELECT count(*)::int AS total, count(*) FILTER (WHERE ts >= $1)::int AS today FROM login_events WHERE success=true AND user_id=$2', [Date.now()-86400000, req.user.id])
    ]);
    groupTotal=g.total; messageTotal=m.total; fileTotal=f.total; logins=l;
    totals={users:memberCount.total,verified:memberCount.total,admins:0,superadmins:0,members:memberCount.total};
    registrations={today:0}; active={today:0};
    daily = await q(`SELECT to_char(to_timestamp(ts/1000.0) AT TIME ZONE 'UTC','YYYY-MM-DD') AS day,
      count(*) FILTER (WHERE success)::int AS successful_logins, count(*) FILTER (WHERE NOT success)::int AS failed_logins
      FROM login_events WHERE user_id=$1 AND ts >= $2 GROUP BY 1 ORDER BY 1`, [req.user.id, Date.now()-30*86400000]);
  }
  res.json({ totals, groups: groupTotal, messages: messageTotal, files: fileTotal, logins, registrations, active, daily });
}));
app.get('/api/admin/activity', auth, need('activity'), h(async (req, res) => {
  const limit = Math.min(200, Math.max(1, +req.query.limit || 100));
  const rows = await q(`SELECT id, actor_id, actor_username, action, target_type, target_id, details, ts FROM audit_logs
    WHERE ($1::boolean OR actor_id=$2) AND ($3::text IS NULL OR action ILIKE '%' || $3 || '%' OR actor_username ILIKE '%' || $3 || '%')
    ORDER BY ts DESC LIMIT $4`, [req.user.role === 'superadmin', req.user.id, clean(req.query.search, 80) || null, limit]);
  res.json(rows);
}));
app.get('/api/admin/logins', auth, need('login_history'), h(async (req, res) => {
  const limit = Math.min(200, Math.max(1, +req.query.limit || 100));
  const rows = await q(`SELECT l.id,l.user_id,l.identifier,l.success,l.ts,l.user_agent,u.role FROM login_events l LEFT JOIN users u ON u.id=l.user_id
    WHERE ($1::boolean OR l.user_id=$2) AND ($3::text IS NULL OR l.identifier ILIKE '%' || $3 || '%')
    ORDER BY l.ts DESC LIMIT $4`, [req.user.role === 'superadmin', req.user.id, clean(req.query.search, 80) || null, limit]);
  res.json(rows);
}));
app.get('/api/admin/groups', auth, adminOnly, h(async (req, res) => res.json(await q(
  `SELECT g.id, g.name, (SELECT count(*) FROM members m WHERE m.group_id=g.id) AS members, (SELECT count(*) FROM messages x WHERE x.group_id=g.id) AS messages FROM chat_groups g
   WHERE $2::boolean OR EXISTS(SELECT 1 FROM members m WHERE m.group_id=g.id AND m.user_id=$1) OR EXISTS(SELECT 1 FROM group_grants k WHERE k.group_id=g.id AND k.user_id=$1) ORDER BY g.name`,
  [req.user.id, req.user.role === 'superadmin']))));
app.post('/api/admin/users/:id/verify', auth, need('confirm'), h(async (req, res) => { await q('UPDATE users SET verified=true, token=NULL WHERE id=$1', [+req.params.id || 0]); await recordAudit(req.user, 'user.confirm', 'user', req.params.id); res.json({ ok: true }); }));
// Super admin only: promote or demote admins, remove members, reset a group's password. Super admins themselves are set only by SUPERADMIN_EMAILS.
app.post('/api/admin/users/:id/role', auth, superOnly, h(async (req, res) => {
  const id = +req.params.id || 0, role = req.body.role;
  if (!['member', 'admin'].includes(role) || id === req.user.id) return res.status(400).json({ error: 'That change is not allowed.' });
  await q("UPDATE users SET role=$1 WHERE id=$2 AND role<>'superadmin'", [role, id]); res.json({ ok: true });
}));
app.delete('/api/admin/users/:id', auth, superOnly, h(async (req, res) => {
  const id = +req.params.id || 0; if (id === req.user.id) return res.status(400).json({ error: 'You cannot delete yourself.' });
  const u = await one('SELECT role FROM users WHERE id=$1', [id]); if (!u || u.role === 'superadmin') return res.status(400).json({ error: 'That account cannot be deleted.' });
  for (const t of ['members', 'messages', 'group_grants', 'pw_resets']) await q(`DELETE FROM ${t} WHERE user_id=$1`, [id]);
  await q('DELETE FROM users WHERE id=$1', [id]); await recordAudit(req.user, 'user.delete', 'user', id, { role: u.role }); res.json({ ok: true });
}));
app.post('/api/admin/groups/:id/password', auth, superOnly, h(async (req, res) => {
  const pw = String(req.body.password || ''); if (pw.length < 6) return res.status(400).json({ error: 'Group password must be at least 6 characters.' });
  await q('UPDATE chat_groups SET pass=$1 WHERE id=$2', [await bcrypt.hash(pw, 12), +req.params.id || 0]); res.json({ ok: true });
}));

/* ---------- admin rights, group access, confirmation emails, password resets, community settings, deletions ---------- */
app.post('/api/admin/users/:id/send-confirmation', auth, need('confirm'), h(async (req, res) => {
  const u = await one('SELECT id, username, email, verified FROM users WHERE id=$1', [+req.params.id || 0]);
  if (!u) return res.status(404).json({ error: 'Member not found.' });
  if (u.verified) return res.status(400).json({ error: 'That member is already confirmed.' });
  const token = crypto.randomBytes(32).toString('hex');   // a fresh token is generated automatically each time
  await q('UPDATE users SET token=$1 WHERE id=$2', [token, u.id]);
  (await confirmMail(u.email, u.username, token)) ? res.json({ ok: true }) : res.status(502).json({ error: 'Could not send the email. Check the email settings.' });
}));

const cleanPerms = a => [...new Set((Array.isArray(a) ? a : []).filter(p => PERMS.includes(p)))];
app.get('/api/admin/admins', auth, superOnly, h(async (req, res) => res.json({
  admins: await q("SELECT id, username, display_name, email, perms FROM users WHERE role='admin' ORDER BY username"),
  grants: await q('SELECT group_id, user_id FROM group_grants'),
  members: await q("SELECT id, username, display_name, email FROM users WHERE role='member' AND verified ORDER BY username") })));
app.post('/api/admin/users/:id/rights', auth, superOnly, h(async (req, res) => {
  const id = +req.params.id || 0, role = req.body.role;
  if (!['member', 'admin'].includes(role) || id === req.user.id) return res.status(400).json({ error: 'That change is not allowed.' });
  const r = await pool.query("UPDATE users SET role=$1, perms=$2 WHERE id=$3 AND role<>'superadmin'", [role, role === 'admin' ? cleanPerms(req.body.perms) : null, id]);
  if (role === 'member') await q('DELETE FROM group_grants WHERE user_id=$1', [id]);
  await recordAudit(req.user, role === 'admin' ? 'admin.rights.update' : 'admin.rights.remove', 'user', id, { role, permissions: role === 'admin' ? cleanPerms(req.body.perms) : [] });
  res.json({ ok: !!r.rowCount });
}));
app.post('/api/admin/grants', auth, superOnly, h(async (req, res) => {
  const u = +req.body.user_id || 0, g = +req.body.group_id || 0;
  if (!(await one("SELECT 1 FROM users WHERE id=$1 AND role='admin'", [u]))) return res.status(400).json({ error: 'Only admins can be given group access.' });
  if (req.body.on) await q('INSERT INTO group_grants VALUES($1,$2) ON CONFLICT DO NOTHING', [g, u]);
  else await q('DELETE FROM group_grants WHERE group_id=$1 AND user_id=$2', [g, u]);
  await recordAudit(req.user, req.body.on ? 'admin.group_access.grant' : 'admin.group_access.revoke', 'group', g, { admin_id: u });
  res.json({ ok: true });
}));

const SETTING_KEYS = ['signups_open', 'require_confirmation'];
app.get('/api/admin/settings', auth, superOnly, h(async (req, res) => {
  const o = {}; for (const k of SETTING_KEYS) o[k] = (await setting(k, 'true')) === 'true'; res.json(o);
}));
app.post('/api/admin/settings', auth, superOnly, h(async (req, res) => {
  for (const k of SETTING_KEYS) if (typeof req.body[k] === 'boolean') await q('INSERT INTO settings VALUES($1,$2) ON CONFLICT (key) DO UPDATE SET value=$2', [k, String(req.body[k])]);
  await recordAudit(req.user, 'community.settings.update', 'settings', 'community', { keys: Object.keys(req.body).filter(k => SETTING_KEYS.includes(k)) });
  res.json({ ok: true });
}));

// Password resets: admins (with the right) or members ask, the SUPER ADMIN approves, the member gets a one-time link and picks a new password.
// Passwords are one-way hashed, so nobody (including the super admin and this code) can read them.
const sha = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const newReset = async (uid, by) => (await one(`INSERT INTO pw_resets(user_id,requested_by,ts) SELECT $1::int,$2::int,$3::bigint
  WHERE NOT EXISTS(SELECT 1 FROM pw_resets WHERE user_id=$1::int AND status='pending') RETURNING id`, [uid, by, Date.now()]))
  || await one("SELECT id FROM pw_resets WHERE user_id=$1 AND status='pending'", [uid]);
async function approveReset(rid) {
  const r = await one("SELECT r.id, u.id AS uid, u.username, u.email FROM pw_resets r JOIN users u ON u.id=r.user_id WHERE r.id=$1 AND r.status='pending'", [rid]);
  if (!r) return { error: 'That request was not found or was already handled.' };
  const token = crypto.randomBytes(32).toString('hex');
  await q('UPDATE users SET reset_hash=$1, reset_exp=$2 WHERE id=$3', [sha(token), Date.now() + 3600000, r.uid]);
  const sent = await sendMail(r.email, 'Reset your Barkalmo Community password',
    `<p>Hi ${r.username},</p><p>The community team approved your password reset. <a href="${BASE}/?reset=${token}">Choose a new password</a>. The link works once and expires in 1 hour.</p><p>If you did not ask for this, ignore this email.</p><p>Barkalmo Community Agent</p>`);
  if (!sent) return { error: 'Could not send the email. Check the email settings.' };
  await q("UPDATE pw_resets SET status='approved' WHERE id=$1", [rid]); return { ok: true };
}
app.post('/api/forgot', authLimit, h(async (req, res) => {
  const u = await one('SELECT id FROM users WHERE email=$1 AND verified', [clean(req.body.email, 120).toLowerCase()]);
  if (u) await newReset(u.id, null);
  res.json({ ok: true, message: 'If that email has an account, the community team will review your request and email you a reset link.' });
}));
app.post('/api/admin/users/:id/reset-request', auth, need('resets'), h(async (req, res) => {
  const id = +req.params.id || 0, u = await one('SELECT role FROM users WHERE id=$1', [id]);
  if (!u || u.role === 'superadmin') return res.status(400).json({ error: 'That account cannot be reset here.' });
  const r = await newReset(id, req.user.id);
  if (req.user.role !== 'superadmin') return res.json({ ok: true, sent: false });   // waits for the super admin
  const o = await approveReset(r.id); o.error ? res.status(502).json(o) : res.json({ ok: true, sent: true });
}));
app.get('/api/admin/resets', auth, superOnly, h(async (req, res) => res.json(await q(
  `SELECT r.id, r.ts, u.username, u.email, b.username AS requested_by FROM pw_resets r JOIN users u ON u.id=r.user_id LEFT JOIN users b ON b.id=r.requested_by WHERE r.status='pending' ORDER BY r.id`))));
app.post('/api/admin/resets/:id/approve', auth, superOnly, h(async (req, res) => { const o = await approveReset(+req.params.id || 0); if (o.error) return res.status(400).json(o); await recordAudit(req.user, 'password_reset.approve', 'reset', req.params.id); res.json(o); }));
app.post('/api/admin/resets/:id/reject', auth, superOnly, h(async (req, res) => { await q("UPDATE pw_resets SET status='rejected' WHERE id=$1 AND status='pending'", [+req.params.id || 0]); await recordAudit(req.user, 'password_reset.reject', 'reset', req.params.id); res.json({ ok: true }); }));
app.post('/api/reset', authLimit, h(async (req, res) => {
  const pw = String(req.body.password || ''); if (pw.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  const u = await one('SELECT id FROM users WHERE reset_hash=$1 AND reset_exp>$2', [sha(req.body.token || ''), Date.now()]);
  if (!u) return res.status(400).json({ error: 'This reset link is invalid or has expired.' });
  await q('UPDATE users SET pass=$1, reset_hash=NULL, reset_exp=NULL, verified=true, token=NULL WHERE id=$2', [await bcrypt.hash(pw, 12), u.id]);
  await q("UPDATE pw_resets SET status='done' WHERE user_id=$1 AND status='approved'", [u.id]); res.json({ ok: true });
}));
// Deleting messages, shared contacts and files: the super admin, or an admin who has the "delete" right AND access to that group.
const canDelete = async (req, gid) => can(req, 'delete') && (await isMember(gid, req.user.id));
const dropFile = async (fid, gid) => {
  if (r2) await r2.send(new DeleteObjectsCommand({ Bucket: BUCKET, Delete: { Objects: [{ Key: `groups/${gid}/${fid}` }] } })).catch(e => console.error('R2 delete', e.message));
  await q('DELETE FROM files WHERE id=$1', [fid]);
};
app.delete('/api/messages/:id', auth, h(async (req, res) => {
  const m = await one('SELECT id, group_id, kind, body FROM messages WHERE id=$1', [+req.params.id || 0]);
  if (!m) return res.status(404).json({ error: 'Message not found.' });
  if (!(await canDelete(req, m.group_id))) return res.status(403).json({ error: 'You do not have permission to delete this.' });
  if (m.kind === 'file') { try { await dropFile(JSON.parse(m.body).fid, m.group_id); } catch {} }
  await q('DELETE FROM messages WHERE id=$1', [m.id]);
  io.to('g' + m.group_id).emit('msg:deleted', { groupId: m.group_id, id: m.id }); res.json({ ok: true });
}));
app.delete('/api/files/:fid', auth, h(async (req, res) => {
  const f = await one('SELECT id, group_id FROM files WHERE id=$1', [String(req.params.fid)]);
  if (!f) return res.status(404).json({ error: 'File not found.' });
  if (!(await canDelete(req, f.group_id))) return res.status(403).json({ error: 'You do not have permission to delete this.' });
  await dropFile(f.id, f.group_id);
  for (const m of await q("DELETE FROM messages WHERE kind='file' AND body LIKE $1 RETURNING id", [`%"fid":"${f.id}"%`]))
    io.to('g' + f.group_id).emit('msg:deleted', { groupId: f.group_id, id: m.id });
  res.json({ ok: true });
}));

/* ---------- file sharing: bytes go to Cloudflare R2, only the details are kept in PostgreSQL ---------- */
const OK_TYPES = /\.(pdf|docx?|xlsx?|pptx?|txt|csv|png|jpe?g|gif|webp|avif|zip|mp3|m4a|mp4|webm|ogg|wav|mov|m4v|ogv)$/i;
const COMMUNITY_FILE_MIME = {pdf:'application/pdf',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',ppt:'application/vnd.ms-powerpoint',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',txt:'text/plain',csv:'text/csv',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',avif:'image/avif',zip:'application/zip',mp3:'audio/mpeg',m4a:'audio/mp4',mp4:'video/mp4',webm:'video/webm',ogg:'audio/ogg',wav:'audio/wav',mov:'video/quicktime',m4v:'video/x-m4v',ogv:'video/ogg'};
app.post('/api/groups/:id/files', auth, express.raw({ type: () => true, limit: '8mb' }), h(async (req, res) => {
  const gid = +req.params.id;
  if (!(await isMember(gid, req.user.id))) return res.status(403).json({ error: 'Join the group first.' });
  const name = clean(req.query.name, 120).replace(/[^\w. -]/g, '_');
  if (!OK_TYPES.test(name) || !req.body || !req.body.length) return res.status(400).json({ error: 'That file type is not allowed, or the file is empty.' });
  const ext = path.extname(name).slice(1).toLowerCase();
  try { await scanCommunityUpload(req.body, COMMUNITY_FILE_MIME[ext] || 'application/octet-stream'); }
  catch (scanError) { return res.status(scanError.status || 503).json({ error: scanError.message || 'File scanning is unavailable.' }); }
  const fid = crypto.randomUUID(), size = req.body.length, ts = Date.now();
  if (r2) {
    try { await r2.send(new PutObjectCommand({ Bucket: BUCKET, Key: `groups/${gid}/${fid}`, Body: req.body, ContentType: 'application/octet-stream' })); }
    catch (e) { console.error('R2 upload', e.message); return res.status(502).json({ error: 'Could not store the file. Try again.' }); }
  }
  await q('INSERT INTO files(id,group_id,name,size,uploaded_by,ts,data) VALUES($1,$2,$3,$4,$5,$6,$7)', [fid, gid, name, size, req.user.id, ts, r2 ? null : req.body]);
  const body = JSON.stringify({ fid, name, size });
  const m = await one('INSERT INTO messages(group_id,user_id,kind,body,ts) VALUES($1,$2,$3,$4,$5) RETURNING id', [gid, req.user.id, 'file', body, ts]);
  const message = { groupId: gid, id: m.id, kind: 'file', body, ts, username: req.user.username, user_id: req.user.id };
  io.to('g' + gid).emit('msg', message);
  res.json({ ok: true, message });
}));
// Members get a 60-second private download link straight from R2 (always an attachment, never rendered in the browser).
app.get('/api/files/:fid', auth, h(async (req, res) => {
  const f = await one('SELECT * FROM files WHERE id=$1', [String(req.params.fid)]);
  if (!f || !(await isMember(f.group_id, req.user.id))) return res.status(404).json({ error: 'File not found.' });
  const ext = path.extname(String(f.name || '')).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ['.jpg','.jpeg'].includes(ext) ? 'image/jpeg' :
    ext === '.gif' ? 'image/gif' : ext === '.webp' ? 'image/webp' : ext === '.avif' ? 'image/avif' :
    ext === '.mp4' || ext === '.m4v' ? 'video/mp4' : ['.mov'].includes(ext) ? 'video/quicktime' :
    ext === '.ogv' ? 'video/ogg' : ext === '.webm' ? (/^voice-note\.webm$/i.test(f.name || '') ? 'audio/webm' : 'video/webm') :
    ext === '.mp3' ? 'audio/mpeg' : ext === '.m4a' ? 'audio/mp4' : ext === '.ogg' ? 'audio/ogg' :
    ext === '.wav' ? 'audio/wav' : ext === '.pdf' ? 'application/pdf' :
    'application/octet-stream';
  const inline = req.query.inline === '1' && /^(image|video|audio)\//.test(mime);
  const safeName = path.basename(String(f.name || 'shared-file')).replace(/[\r\n"]/g, '_');
  res.setHeader('Content-Type', mime);
  res.setHeader('Content-Disposition', (inline ? 'inline' : 'attachment') + `; filename="${safeName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (f.data) return res.send(f.data);
  if (!r2) return res.status(404).json({ error: 'File not found.' });
  try {
    const object = await r2.send(new GetObjectCommand({ Bucket: BUCKET, Key: `groups/${f.group_id}/${f.id}` }));
    if (object.ContentLength) res.setHeader('Content-Length', String(object.ContentLength));
    if (!object.Body) return res.status(502).json({ error: 'Stored file data is unavailable.' });
    return object.Body.pipe(res);
  } catch (error) {
    console.error('[shared file download]', error.message);
    if (!res.headersSent) return res.status(502).json({ error: 'The shared file could not be retrieved. Please retry.' });
    return res.end();
  }
}));
/* ---------- realtime: chat, contacts, group-call signalling ---------- */
const sockets = new Map(); // userId -> Set(socket)
const calls = new Map();   // groupId -> Map(userId -> username); mesh calls, max 8 people
io.use((s, next) => { try { s.user = jwt.verify(s.handshake.auth.token, E.JWT_SECRET); next(); } catch { next(new Error('auth')); } });
io.on('connection', s => {
  const uid = s.user.id;
  (sockets.get(uid) || sockets.set(uid, new Set()).get(uid)).add(s);
  s.join('user'+uid);
  const on = (ev, fn) => s.on(ev, async (...args) => { const ack = typeof args[args.length - 1] === 'function' ? args.pop() : null; try { const result = await fn(...args); if (ack) ack(result && result.ok === false ? result : { ok: true, ...(result || {}) }); } catch (e) { console.error('[socket ' + ev + ']', e); if (ack) ack({ ok: false, error: e.message || 'The request could not be completed.' }); } });

  const presence = async gid => io.to('g' + gid).emit('presence', { groupId: gid,
    users: [...new Map((await io.in('g' + gid).fetchSockets()).map(x => [x.user.id, x.user.username])).entries()].map(([id, username]) => ({ id, username })) });

  on('join', async gid => {
    gid = Number(gid);
    if (!(await isMember(gid, uid))) throw new Error('You are not a member of this group.');
    s.join('g' + gid);
    const rows = (await q(`SELECT m.id, m.kind, m.body, m.ts, u.username, m.user_id, m.reply_to_id, p.body AS reply_body, pu.username AS reply_username FROM messages m
      JOIN users u ON u.id=m.user_id LEFT JOIN messages p ON p.id=m.reply_to_id LEFT JOIN users pu ON pu.id=p.user_id
      WHERE m.group_id=$1 ORDER BY m.id DESC LIMIT 100`, [gid])).reverse();
    s.emit('history', { groupId: gid, rows });
    s.emit('call:state', { groupId: gid, count: calls.get(gid)?.size || 0 });
    presence(gid); return { groupId: Number(gid) };
  });
  on('msg', async ({ groupId, kind, body, replyToId }) => {
    groupId = Number(groupId);
    if (!Number.isInteger(groupId) || !(await isMember(groupId, uid)) || !s.rooms.has('g' + groupId)) throw new Error('Open the group again before sending.');
    body = clean(body, 2000);
    if (kind === 'contact') { const profile = await one('SELECT email, phone FROM users WHERE id=$1', [uid]); body = `${s.user.username} shared contact: ${profile.email}${profile.phone ? ' | ' + profile.phone : ''}`; }
    else kind = 'text';
    if (!body) throw new Error('Write a message before sending.');
    let reply = null;
    if (replyToId) { reply = await one('SELECT m.id, m.body, u.username FROM messages m JOIN users u ON u.id=m.user_id WHERE m.id=$1 AND m.group_id=$2', [Number(replyToId), groupId]); if (!reply) throw new Error('The message you are replying to is no longer available.'); }
    const ts = Date.now();
    const m = await one('INSERT INTO messages(group_id,user_id,kind,body,ts,reply_to_id) VALUES($1,$2,$3,$4,$5,$6) RETURNING id', [groupId, uid, kind, body, ts, reply ? reply.id : null]);
    io.to('g' + groupId).emit('msg', { groupId, id: m.id, kind, body, ts, username: s.user.username, user_id: uid, reply_to_id: reply ? reply.id : null, reply_body: reply ? reply.body : null, reply_username: reply ? reply.username : null });
    if (kind==='text' && AI_BOT_ID && groupId!==AI_ASSISTANT_GROUP_ID && /@barkalmo\s*ai\b|@barkalmo_ai\b/i.test(body)) generateGroupAI(groupId,uid,body).catch(e=>console.error('[socket group AI]',e.message));
    return { messageId: m.id };
  });
  const leaveCall = () => {
    const gid = s.callGid; if (!gid) return; s.callGid = null;
    const r = calls.get(gid); if (!r) return; r.delete(uid); if (!r.size) calls.delete(gid);
    io.to('g' + gid).emit('call:left', { groupId: gid, id: uid });
    io.to('g' + gid).emit('call:state', { groupId: gid, count: r.size });
  };
  on('call:join', async gid => {
    gid = Number(gid);
    if (!(await isMember(gid, uid)) || !s.rooms.has('g' + gid)) throw new Error('Join the group before starting a call.');
    const r = calls.get(gid) || calls.set(gid, new Map()).get(gid);
    if (r.size >= 8 && !r.has(uid)) { s.emit('call:full', gid); return { ok: false, error: 'This call is full (maximum 8 people).' }; }
    const peers = [...r].filter(([id]) => id !== uid).map(([id, username]) => ({ id, username }));
    r.set(uid, s.user.username); s.callGid = gid;
    s.emit('call:peers', { groupId: gid, peers });
    io.to('g' + gid).emit('call:state', { groupId: gid, count: r.size }); return { groupId: Number(gid) };
  });
  on('call:leave', leaveCall);
  on('signal', async ({ to, groupId, data }) => {   // WebRTC offers/answers/ICE, only between members of the same group
    to = Number(to); groupId = Number(groupId);
    if (!(await isMember(groupId, uid)) || !(await isMember(groupId, to))) return;
    (sockets.get(to) || []).forEach(t => t.emit('signal', { from: uid, fromName: s.user.username, groupId, data }));
  });
  s.on('disconnecting', () => [...s.rooms].filter(r => r[0] === 'g').forEach(r => setTimeout(() => presence(+r.slice(1)), 200)));
  s.on('disconnect', () => { leaveCall(); sockets.get(uid)?.delete(s); });
});

init().then(promote).then(ensureAICommunity).then(() => server.listen(PORT, () => console.log(`Barkalmo Community running on ${BASE} (port ${PORT})`)))
  .catch(e => { console.error('Database setup failed:', e.message); process.exit(1); });
    
