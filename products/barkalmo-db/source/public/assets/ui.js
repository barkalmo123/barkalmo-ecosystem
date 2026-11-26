// Tiny DOM + API helpers shared by both dashboards. All dynamic text goes through textContent (no innerHTML).
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
export const clear = el => { while (el.firstChild) el.removeChild(el.firstChild); return el; };
export const fmtBytes = n => { if (n == null) return "–"; const u = ["B", "KB", "MB", "GB", "TB"]; let i = 0; while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; } return `${n.toFixed(i ? 1 : 0)} ${u[i]}`; };
export const fmtNum = n => (n == null ? "–" : Number(n).toLocaleString());
export const fmtTime = s => (s ? new Date(s).toLocaleString() : "–");

/** Current route from the URL hash, e.g. "#/projects/prj_123" -> { slug: "projects", arg: "prj_123" }. */
export function parseHash() {
  const m = /^#\/([a-z-]+)(?:\/(.+))?$/.exec(location.hash);
  let arg = null;
  if (m?.[2]) { try { arg = decodeURIComponent(m[2]); } catch { arg = null; } }
  return { slug: m ? m[1] : "", arg };
}
/** Navigate by changing the hash (so refresh, back/forward and bookmarks all work); re-render if it is already current. */
export function go(hash) { if (location.hash === hash) window.dispatchEvent(new HashChangeEvent("hashchange")); else location.hash = hash; }
export const resetRoute = () => history.replaceState(null, "", location.pathname + location.search);

function tokenExpired(t) {
  try { const exp = JSON.parse(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).exp; return typeof exp === "number" && exp * 1000 < Date.now(); } catch { return false; }
}

export class Api {
  constructor(storageKey) {
    this.storageKey = storageKey;
    this.token = sessionStorage.getItem(storageKey);
    // a token that has already expired is dropped up front (the only automatic sign-out besides a server 401)
    if (this.token && tokenExpired(this.token)) { this.token = null; sessionStorage.removeItem(storageKey); this.expired = true; }
  }
  setToken(t) { this.token = t; t ? sessionStorage.setItem(this.storageKey, t) : sessionStorage.removeItem(this.storageKey); }
  /** Authenticated file download (an <a href> cannot send the Authorization header). */
  async download(path, filename) {
    const res = await fetch(path, { headers: this.token ? { Authorization: `Bearer ${this.token}` } : {} });
    if (!res.ok) { const d = await res.json().catch(() => ({})); const e = new Error(d.error || `HTTP ${res.status}`); e.status = res.status; throw e; }
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a"); a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  async call(method, path, body) {
    const res = await fetch(path, { method, headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || `HTTP ${res.status}`); e.status = res.status; e.code = data.code; throw e; }
    return data;
  }
}

let toastTimer;
export function toast(msg, bad = false) {
  document.querySelector(".toast")?.remove();
  const t = h("div", { class: "toast", role: "status" }, msg);
  document.body.append(t);
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.remove(), 4500);
}

export function table(columns, rows, empty = "Nothing here yet.") {
  if (!rows.length) return h("p", { class: "muted" }, empty);
  return h("div", { class: "scroll" }, h("table", {}, h("thead", {}, h("tr", {}, columns.map(c => h("th", {}, c.label)))),
    h("tbody", {}, rows.map(r => h("tr", {}, columns.map(c => h("td", {}, c.render ? c.render(r) : r[c.key])))))));
}

export const badge = (text, kind = "") => h("span", { class: `badge ${kind}` }, text);
export const stat = (label, value) => h("div", { class: "stat" }, h("b", {}, value), h("span", {}, label));
export const statusBadge = s => badge(s, { active: "ok", pending: "warn", suspended: "bad", disabled: "bad" }[s] || "");

export function copyButton(text) {
  return h("button", { class: "btn sec sm", onclick: async () => { try { await navigator.clipboard.writeText(text); toast("Copied"); } catch { toast("Copy failed - select the text manually"); } } }, "Copy");
}

/** Renders a SQL console result into `out`. */
export function renderResult(out, r) {
  clear(out);
  if (r.rows) {
    const cols = r.columns?.[0] === "*" ? [...new Set(r.rows.flatMap(x => Object.keys(x)))] : r.columns;
    out.append(table((cols || []).map(c => ({ label: c, render: row => (row[c] !== undefined && typeof row[c] === "object" ? JSON.stringify(row[c]) : String(row[c] ?? "")) })), r.rows, "No rows."));
  } else out.append(h("pre", {}, JSON.stringify(r, null, 2)));
  const meta = [`${r.rowCount ?? r.affected ?? 0} ${r.rows ? "row(s)" : "affected"}`, r.elapsedMs != null && `${r.elapsedMs} ms`, r.plan && `plan: ${r.plan.strategy}${r.plan.field ? " on " + r.plan.field : ""}`, r.truncatedToLimit && "result truncated to the row cap"].filter(Boolean).join("  •  ");
  out.append(h("p", { class: "muted" }, meta));
}
