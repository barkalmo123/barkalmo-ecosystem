import crypto from "node:crypto";

/**
 * Google (OpenID Connect) and GitHub (OAuth 2.0) sign-in using the authorization-code flow with PKCE (S256).
 *
 * Protections: random `state` bound to the browser by an HttpOnly cookie and to a server-side record (single use, 10 min);
 * PKCE verifier; Google `nonce`; id_token checked for iss/aud/exp/nonce/email_verified; only provider-VERIFIED emails are accepted.
 * The Google id_token is received directly from Google's token endpoint over TLS, so (as OIDC Core 3.1.3.7 permits) TLS
 * authenticates the issuer and the signature is not re-verified.
 * The browser never receives our session token in a URL: after the callback it gets a one-time code (60 s) that the portal
 * exchanges with POST /auth/exchange.
 */
export class OAuthFailure extends Error {
  constructor(oauthCode, message) { super(message || oauthCode); this.name = "OAuthFailure"; this.oauthCode = oauthCode; }
}

export const PROVIDERS = {
  google: { label: "Google", authUrl: "https://accounts.google.com/o/oauth2/v2/auth", tokenUrl: "https://oauth2.googleapis.com/token", scope: "openid email profile", issuers: ["https://accounts.google.com", "accounts.google.com"] },
  // Barkalmo Digital Platform (barkalmo.co.ke): a generic OpenID Connect / OAuth 2.0 provider. Endpoints come from configuration or discovery.
  barkalmo: { label: "Barkalmo Digital Platform", kind: "oidc", scope: "openid email profile" },
  github: { label: "GitHub", authUrl: "https://github.com/login/oauth/authorize", tokenUrl: "https://github.com/login/oauth/access_token", apiUrl: "https://api.github.com", scope: "read:user user:email" }
};

const sha = v => crypto.createHash("sha256").update(v).digest();
const b64u = b => b.toString("base64url");

export class OAuth {
  constructor({ publicUrl, credentials = {}, control, endpoints = {}, allowInsecureEndpoints = false, log = () => {} }) {
    this.publicUrl = typeof publicUrl === "function" ? publicUrl : () => publicUrl;
    this.control = control;
    this.log = log;
    this.defs = {};
    for (const [id, base] of Object.entries(PROVIDERS)) {
      const c = credentials[id];
      if (!c?.clientId || !c?.clientSecret) continue;
      const own = id === "barkalmo" ? Object.fromEntries(["issuer", "authUrl", "tokenUrl", "userinfoUrl", "scope", "trustEmail"].filter(k => c[k] !== undefined && c[k] !== "").map(k => [k, c[k]])) : {};
      const def = { ...base, ...own, ...(endpoints[id] ?? {}), clientId: c.clientId, clientSecret: c.clientSecret };
      if (id === "barkalmo" && !def.issuer && !(def.authUrl && def.tokenUrl)) throw new Error("Barkalmo sign-in needs BARKALMO_SSO_ISSUER (OpenID discovery) or both BARKALMO_SSO_AUTH_URL and BARKALMO_SSO_TOKEN_URL");
      for (const k of ["authUrl", "tokenUrl", "apiUrl", "userinfoUrl", "issuer"]) if (def[k] && !allowInsecureEndpoints && !def[k].startsWith("https://")) throw new Error(`OAuth ${id} ${k} must be https`);
      this.defs[id] = def;
    }
    this.states = new Map();      // sha256(state) -> record
    this.exchanges = new Map();   // sha256(code)  -> { userId, exp }
  }

  enabled() { return Object.entries(this.defs).map(([id, d]) => ({ id, label: d.label })); }
  redirectUri(provider) { return `${this.publicUrl()}/auth/${provider}/callback`; }

  #prune() {
    const t = Date.now();
    for (const [k, v] of this.states) if (v.exp < t) this.states.delete(k);
    for (const [k, v] of this.exchanges) if (v.exp < t) this.exchanges.delete(k);
    while (this.states.size > 2000) this.states.delete(this.states.keys().next().value);   // bound memory under abuse
  }

  /** Fill in missing endpoints of an OIDC provider from its discovery document (cached for an hour). */
  async #resolve(def) {
    if (!def.issuer || (def.authUrl && def.tokenUrl && def.userinfoUrl) || def.discovered && Date.now() - def.discovered < 3_600_000) return def;
    const res = await this.#http(`${def.issuer.replace(/\/+$/, "")}/.well-known/openid-configuration`, { headers: { Accept: "application/json" } });
    const d = await res.json().catch(() => ({}));
    if (!res.ok || !d.authorization_endpoint || !d.token_endpoint) throw new OAuthFailure("provider", "OpenID discovery failed");
    def.authUrl ||= d.authorization_endpoint; def.tokenUrl ||= d.token_endpoint; def.userinfoUrl ||= d.userinfo_endpoint; def.discovered = Date.now();
    return def;
  }

  async start(provider, { orgName, linkUserId = null } = {}) {
    let def = this.defs[provider];
    if (!def) throw new OAuthFailure("unavailable", "This sign-in method is not configured");
    def = await this.#resolve(def);
    this.#prune();
    const state = b64u(crypto.randomBytes(24)), verifier = b64u(crypto.randomBytes(32)), nonce = crypto.randomBytes(16).toString("hex");
    const name = typeof orgName === "string" ? orgName.trim() : "";
    this.states.set(sha(state).toString("hex"), { provider, verifier, nonce, linkUserId, orgName: name.length >= 2 && name.length <= 80 ? name : null, exp: Date.now() + 600_000 });
    const u = new URL(def.authUrl);
    const q = { client_id: def.clientId, redirect_uri: this.redirectUri(provider), response_type: "code", scope: def.scope, state, code_challenge: b64u(sha(verifier)), code_challenge_method: "S256" };
    if (provider === "google") Object.assign(q, { nonce, prompt: "select_account" });
    if (def.kind === "oidc") Object.assign(q, { nonce });
    for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v);
    return { url: u.toString(), state };
  }

  async #http(url, init = {}) {
    const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 10_000);
    try { return await fetch(url, { ...init, signal: ctrl.signal, redirect: "error" }); }
    catch (e) { throw new OAuthFailure("provider", `request to ${new URL(url).host} failed: ${e.message}`); }
    finally { clearTimeout(timer); }
  }

  async callback(provider, query, cookieStates, { ip } = {}) {
    let def = this.defs[provider];
    if (!def) throw new OAuthFailure("unavailable");
    def = await this.#resolve(def);
    const state = String(query.state ?? "");
    // the browser may have several sign-ins in flight (e.g. two tabs): accept the state if it is any of those in its cookie
    const same = c => typeof c === "string" && c.length === state.length && crypto.timingSafeEqual(Buffer.from(state), Buffer.from(c));
    if (!state || !(Array.isArray(cookieStates) ? cookieStates : [cookieStates]).some(same)) throw new OAuthFailure("state", "state/cookie mismatch");
    const key = sha(state).toString("hex");
    const rec = this.states.get(key);
    this.states.delete(key);                                 // single use, even on failure
    if (!rec || rec.provider !== provider || rec.exp < Date.now()) throw new OAuthFailure("state", "unknown or expired state");
    if (query.error) throw new OAuthFailure(query.error === "access_denied" ? "denied" : "provider", String(query.error));
    if (typeof query.code !== "string" || !query.code || query.code.length > 2048) throw new OAuthFailure("provider", "missing code");

    const tokenRes = await this.#http(def.tokenUrl, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({ grant_type: "authorization_code", code: query.code, redirect_uri: this.redirectUri(provider), client_id: def.clientId, client_secret: def.clientSecret, code_verifier: rec.verifier }).toString()
    });
    const tokens = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || tokens.error) throw new OAuthFailure("provider", `token endpoint: ${tokens.error || tokenRes.status}`);

    const profile = provider === "google" ? this.#googleProfile(def, tokens, rec) : def.kind === "oidc" ? await this.#oidcProfile(def, tokens, rec) : await this.#githubProfile(def, tokens);
    if (rec.linkUserId) {
      try { this.control.linkProvider(rec.linkUserId, provider, profile, { ip }); return { code: null, connected: true, provider }; }
      catch (e) { if (e.oauthCode) throw new OAuthFailure(e.oauthCode, e.message); throw new OAuthFailure("failed", e.message); }
    }
    let result;
    try { result = await this.control.socialLogin(provider, profile, { orgName: rec.orgName, ip }); }
    catch (e) { if (e.oauthCode) throw new OAuthFailure(e.oauthCode, e.message); this.log(`[oauth] sign-in failed: ${e.message}`); throw new OAuthFailure("failed", e.message); }
    const code = b64u(crypto.randomBytes(32));
    this.exchanges.set(sha(code).toString("hex"), { userId: result.user.id, exp: Date.now() + 60_000 });
    return { code, created: result.created, linked: result.linked };
  }

  #googleProfile(def, tokens, rec) {
    const parts = String(tokens.id_token ?? "").split(".");
    if (parts.length !== 3) throw new OAuthFailure("provider", "no id_token");
    let c;
    try { c = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")); } catch { throw new OAuthFailure("provider", "unreadable id_token"); }
    const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
    if (!def.issuers.includes(c.iss)) throw new OAuthFailure("provider", "unexpected issuer");
    if (!aud.includes(def.clientId)) throw new OAuthFailure("provider", "audience mismatch");
    if (typeof c.exp !== "number" || c.exp * 1000 < Date.now() - 60_000) throw new OAuthFailure("provider", "id_token expired");
    if (c.nonce !== rec.nonce) throw new OAuthFailure("state", "nonce mismatch");
    if (!c.sub || !c.email) throw new OAuthFailure("email", "missing subject or email");
    if (c.email_verified !== true && c.email_verified !== "true") throw new OAuthFailure("email_unverified", "Google reports the email as unverified");
    return { id: String(c.sub), email: c.email, name: c.name };
  }

  /** Generic OIDC: id_token claims (iss/aud/exp/nonce checked) merged with the userinfo endpoint (fetched with the access token). */
  async #oidcProfile(def, tokens, rec) {
    let claims = {};
    if (tokens.id_token) {
      const parts = String(tokens.id_token).split(".");
      try { claims = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8")); } catch { throw new OAuthFailure("provider", "unreadable id_token"); }
      if (def.issuer && claims.iss !== def.issuer) throw new OAuthFailure("provider", "unexpected issuer");
      if (![].concat(claims.aud).includes(def.clientId)) throw new OAuthFailure("provider", "audience mismatch");
      if (typeof claims.exp === "number" && claims.exp * 1000 < Date.now() - 60_000) throw new OAuthFailure("provider", "id_token expired");
      if (claims.nonce !== undefined && claims.nonce !== rec.nonce) throw new OAuthFailure("state", "nonce mismatch");
    }
    if (def.userinfoUrl && tokens.access_token) {
      const res = await this.#http(def.userinfoUrl, { headers: { Authorization: `Bearer ${tokens.access_token}`, Accept: "application/json" } });
      if (!res.ok) throw new OAuthFailure("provider", `userinfo ${res.status}`);
      const info = await res.json().catch(() => ({}));
      if (claims.sub && info.sub && String(info.sub) !== String(claims.sub)) throw new OAuthFailure("provider", "userinfo subject mismatch");
      claims = { ...claims, ...info };
    }
    if (!claims.sub) throw new OAuthFailure("provider", "no subject (sub) from the provider");
    if (!claims.email) throw new OAuthFailure("email", "no email from the provider");
    if (claims.email_verified !== true && claims.email_verified !== "true" && !def.trustEmail) throw new OAuthFailure("email_unverified", "the platform reports the email as unverified");
    const raw = claims.courses ?? claims.enrolled_courses ?? claims.courses_count ?? 0;
    const courses = Array.isArray(raw) ? raw.length : Math.max(0, Math.floor(Number(raw) || 0));
    return { id: String(claims.sub), email: claims.email, name: claims.name, courses: Math.min(courses, 1000) };
  }

  async #githubProfile(def, tokens) {
    const token = tokens.access_token;
    if (typeof token !== "string" || !token) throw new OAuthFailure("provider", "no access token");
    const headers = { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "User-Agent": "barkalmo-db" };
    const [uRes, eRes] = await Promise.all([this.#http(`${def.apiUrl}/user`, { headers }), this.#http(`${def.apiUrl}/user/emails`, { headers })]);
    if (!uRes.ok || !eRes.ok) throw new OAuthFailure("provider", "GitHub API error");
    const user = await uRes.json(), emails = await eRes.json();
    if (!user?.id || !Array.isArray(emails)) throw new OAuthFailure("provider", "unexpected GitHub response");
    const pick = emails.find(e => e.primary && e.verified) ?? emails.find(e => e.verified);
    if (!pick?.email) throw new OAuthFailure("email_unverified", "GitHub account has no verified email");
    return { id: String(user.id), email: pick.email, name: user.name || user.login };
  }

  /** One-time code -> user id (single use). */
  exchange(code) {
    this.#prune();
    const key = sha(String(code ?? "")).toString("hex");
    const rec = this.exchanges.get(key);
    this.exchanges.delete(key);
    return rec && rec.exp >= Date.now() ? rec.userId : null;
  }
}
