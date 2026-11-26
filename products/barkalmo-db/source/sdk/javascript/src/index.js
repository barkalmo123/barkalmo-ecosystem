/**
 * Barkalmo DB JavaScript SDK (v0.3). Zero dependencies; uses the global fetch.
 * NEVER ship a project API key in browser code: keys are secrets for your server.
 */

export class BarkalmoError extends Error {
  constructor(message, { status, code, details, retryAfter } = {}) {
    super(message);
    this.name = "BarkalmoError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.retryAfter = retryAfter;
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

class HttpClient {
  constructor({ baseUrl, timeoutMs = 15000, retries = 2, fetch: fetchImpl } = {}) {
    if (!baseUrl) throw new TypeError("baseUrl is required");
    this.baseUrl = String(baseUrl).replace(/\/+$/, "");
    this.timeoutMs = timeoutMs;
    this.retries = retries;
    this.fetch = fetchImpl ?? globalThis.fetch;
    if (typeof this.fetch !== "function") throw new Error("No fetch implementation available (Node 18+ required)");
  }

  _headers() { return {}; }
  _base() { return { "x-barkalmo-sdk": "js/0.3.0" }; }

  async _request(method, path, { body, query } = {}) {
    let url = this.baseUrl + path;
    if (query) {
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null) q.set(k, typeof v === "object" ? JSON.stringify(v) : String(v));
      const s = q.toString();
      if (s) url += "?" + s;
    }
    const idempotent = ["GET", "PUT", "DELETE"].includes(method);
    for (let attempt = 0; ; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
      let res;
      try {
        res = await this.fetch(url, {
          method, signal: ctrl.signal,
          headers: { Accept: "application/json", ...this._base(), ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...this._headers() },
          body: body === undefined ? undefined : JSON.stringify(body)
        });
      } catch (e) {
        clearTimeout(timer);
        if (idempotent && attempt < this.retries) { await sleep(200 * 2 ** attempt); continue; }
        throw new BarkalmoError(e.name === "AbortError" ? "Request timed out" : `Network error: ${e.message}`, { code: "NETWORK" });
      }
      clearTimeout(timer);
      const text = await res.text();
      let data; try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text }; }
      if (res.ok) return data;
      const retryAfter = Number(res.headers.get("retry-after")) || undefined;
      // 429 is rejected before processing, so it is safe to retry for every method; 503 only when idempotent.
      if ((res.status === 429 || (res.status === 503 && idempotent)) && attempt < this.retries) { await sleep((retryAfter ?? 0.5 * 2 ** attempt) * 1000); continue; }
      throw new BarkalmoError(data.error || `HTTP ${res.status}`, { status: res.status, code: data.code, details: data.details, retryAfter });
    }
  }
}

/** Data-plane client: authenticates with a project API key (x-api-key). */
export class BarkalmoClient extends HttpClient {
  constructor({ apiKey, ...rest } = {}) {
    super(rest);
    if (!apiKey) throw new TypeError("apiKey is required");
    this.apiKey = apiKey;
  }
  _headers() { return { "x-api-key": this.apiKey }; }

  /** Insert a document. Pass `_id` to choose the id; otherwise one is generated. */
  insert(collection, document) { return this._request("POST", `/v1/${enc(collection)}`, { body: document }); }
  get(collection, id) { return this._request("GET", `/v1/${enc(collection)}/${enc(id)}`); }
  /** Create or replace the document with this id. */
  put(collection, id, document) { return this._request("PUT", `/v1/${enc(collection)}/${enc(id)}`, { body: document }); }
  delete(collection, id) { return this._request("DELETE", `/v1/${enc(collection)}/${enc(id)}`); }
  async find(collection, { where, limit, offset } = {}) {
    return (await this._request("GET", `/v1/${enc(collection)}`, { query: { where, limit, offset } })).data;
  }
  /** operations: [{op:"put",collection,id?,document}, {op:"delete",collection,id}] - atomic, 1-100 operations. */
  transaction(operations) { return this._request("POST", "/v1/transactions", { body: { operations } }); }
  createIndex(collection, field, { unique = false } = {}) { return this._request("POST", `/v1/${enc(collection)}/indexes`, { body: { field, unique } }); }
  async listIndexes(collection) { return (await this._request("GET", `/v1/${enc(collection)}/indexes`)).indexes; }
  async collections() { return (await this._request("GET", "/v1/collections")).collections; }
  /** Run a statement of the SQL-like language. Returns {rows, rowCount, plan, ...} or {affected, ...}. */
  query(sql) { return this._request("POST", "/v1/query", { body: { sql } }); }
}

/** Management client: sign in as a customer user to manage projects, API keys and usage. */
export class BarkalmoAccount extends HttpClient {
  constructor(opts = {}) { super(opts); this.token = opts.token ?? null; }
  _headers() { return this.token ? { Authorization: `Bearer ${this.token}` } : {}; }

  /** Creates the account. When the server requires email confirmation the result has emailConfirmationRequired=true and login() fails
   *  with code "EMAIL_NOT_VERIFIED" until confirmEmail() is called with the token from the emailed link (#/confirm/<token>). */
  register({ email, password, orgName }) { return this._request("POST", "/auth/register", { body: { email, password, orgName } }); }
  confirmEmail(token) { return this._request("POST", "/auth/confirm", { body: { token } }); }
  resendConfirmation(email) { return this._request("POST", "/auth/resend-confirmation", { body: { email } }); }
  forgotPassword(email) { return this._request("POST", "/auth/forgot", { body: { email } }); }
  resetPassword(token, newPassword) { return this._request("POST", "/auth/reset", { body: { token, newPassword } }); }
  async login(email, password) { const r = await this._request("POST", "/auth/login", { body: { email, password } }); this.token = r.token; return r.user; }
  me() { return this._request("GET", "/account/me"); }
  async projects() { return (await this._request("GET", "/account/projects")).projects; }
  async createProject(name) { return (await this._request("POST", "/account/projects", { body: { name } })).project; }
  usage(projectId, days = 14) { return this._request("GET", `/account/projects/${enc(projectId)}/usage`, { query: { days } }); }
  async listKeys(projectId) { return (await this._request("GET", `/account/projects/${enc(projectId)}/keys`)).keys; }
  /** Returns {apiKey, key}. The raw apiKey is shown only once. */
  createKey(projectId, { name, scopes = ["read", "write"], expiresInDays } = {}) { return this._request("POST", `/account/projects/${enc(projectId)}/keys`, { body: { name, scopes, expiresInDays } }); }
  revokeKey(keyId, { graceMinutes = 0 } = {}) { return this._request("POST", `/account/keys/${enc(keyId)}/revoke`, { body: { graceMinutes } }); }
  rotateKey(keyId, { graceMinutes = 0 } = {}) { return this._request("POST", `/account/keys/${enc(keyId)}/rotate`, { body: { graceMinutes } }); }
  query(projectId, sql) { return this._request("POST", `/account/projects/${enc(projectId)}/query`, { body: { sql } }); }
}

const enc = encodeURIComponent;
export default BarkalmoClient;
