import { Api, h, clear, fmtBytes, fmtNum, fmtTime, table, badge, stat, statusBadge, toast, copyButton, renderResult, parseHash, go, resetRoute } from "/assets/ui.js";

const api = new Api("bdb_admin_token");
const root = document.getElementById("app");
// Every page has its own URL hash (#/storage, #/projects/prj_...), so a refresh, bookmark or Back button returns to the same page.
const ROUTES = { overview: "Overview", organizations: "Organizations", projects: "Projects & keys", storage: "Storage & recovery", console: "Query console", audit: "Audit log" };
const TABS = Object.values(ROUTES);
const slugOf = label => Object.keys(ROUTES).find(k => ROUTES[k] === label);
let overview = null;
let flash = null; // result card that must survive a re-render (e.g. after creating a snapshot)

const guard = fn => async (...a) => { try { return await fn(...a); } catch (e) { if (e.status === 401) { api.setToken(null); render(); } toast(e.message); } };

function loginView() {
  const email = h("input", { type: "email", placeholder: "Admin email", autocomplete: "username" });
  const pw = h("input", { type: "password", placeholder: "Password", autocomplete: "current-password" });
  const err = h("p", { class: "muted" });
  const signIn = async () => { try { const r = await api.call("POST", "/admin/login", { email: email.value, password: pw.value }); api.setToken(r.token); render(); } catch (e) { err.textContent = e.message; } };
  pw.addEventListener("keydown", e => e.key === "Enter" && signIn());
  if (api.expired) { err.textContent = "Your session expired. Please sign in again."; api.expired = false; }
  return h("div", { class: "login" }, h("div", { class: "card" }, h("h2", {}, "Barkalmo DB administration"), email, pw, h("button", { class: "btn", onclick: signIn }, "Sign in"), err));
}

async function overviewView(el) {
  const o = overview = await api.call("GET", "/admin/overview");
  const s = o.stats, diskUsed = s.disk.totalBytes ? 1 - s.disk.freeBytes / s.disk.totalBytes : 0;
  let diag = null;
  try { diag = await api.call("GET", "/admin/diagnostics"); } catch { /* optional */ }
  el.append(
    s.memory?.low && h("div", { class: "note bad" }, "Server memory is nearly full: writes are being refused (reads still work). Upsize the instance or reduce data."),
    diag && h("div", { class: "card", id: "deploy-checks" }, h("h2", {}, "Deployment checks"),
      diag.warnings.length ? diag.warnings.map(w => h("div", { class: "note" }, w)) : h("div", { class: "note ok" }, "No configuration problems detected."),
      h("p", { class: "muted" }, `Public URL: ${diag.publicUrl} (${diag.publicUrlSource}) · mail: ${diag.mailTransport} · sign-in providers: ${diag.oauthProviders.join(", ") || "email only"} · registration: ${diag.registration} · email confirmation: ${diag.emailConfirmationRequired ? "required" : "off"}`),
      h("p", { class: "muted" }, `Your connection as the app sees it: ${diag.clientAddressSeenByApp}${diag.xForwardedFor ? ` (X-Forwarded-For: ${diag.xForwardedFor}, TRUST_PROXY_HOPS=${diag.trustProxyHops})` : " (no proxy header)"}`)),
    s.readOnly && h("div", { class: "note bad" }, `Engine is READ-ONLY: ${s.readOnly}`),
    s.disk.low && h("div", { class: "note bad" }, "Disk space is below the configured minimum; writes are being refused."),
    o.organizations.pending > 0 && h("div", { class: "note" }, `${o.organizations.pending} organization(s) waiting for approval.`),
    h("div", { class: "card" }, h("h2", {}, "Engine"), h("div", { class: "grid" },
      stat("Documents", fmtNum(s.documents)), stat("Data size", fmtBytes(s.dataBytes)), stat("Last LSN", fmtNum(s.lsn)),
      stat("WAL", `${fmtBytes(s.wal.bytes)} / ${s.wal.segments} seg`), stat("Snapshots", `${s.snapshots.count} (${fmtBytes(s.snapshots.bytes)})`),
      stat("Index files", `${s.indexFiles.count} (${fmtBytes(s.indexFiles.bytes)})`), stat("Requests today", fmtNum(o.requestsToday)),
      stat("Startup recovery", `${s.recovery.ms} ms`), stat("Memory (RSS)", fmtBytes(s.memory?.rssBytes))),
      h("h3", {}, `Disk: ${fmtBytes(s.disk.freeBytes)} free of ${fmtBytes(s.disk.totalBytes)}`),
      h("div", { class: "bar" }, h("i", { class: diskUsed > 0.85 ? "hot" : "" })),
      h("p", { class: "muted" }, `Recovery on last start: ${s.recovery.validRecords} WAL records replayed, snapshot ${s.recovery.snapshotLsn ?? "none"}, indexes trusted ${s.recovery.indexesTrusted} / rebuilt ${s.recovery.indexesRebuilt}, torn-tail bytes dropped ${s.recovery.truncatedTailBytes}.`)),
    h("div", { class: "card" }, h("h2", {}, "Organizations"), h("div", { class: "grid" }, stat("Total", o.organizations.total), stat("Active", o.organizations.active), stat("Pending", o.organizations.pending), stat("Suspended", o.organizations.suspended))),
    h("div", { class: "card" }, h("h2", {}, `Projects${o.projectTotal > o.projects.length ? ` (showing ${o.projects.length} of ${o.projectTotal}; see Projects & keys)` : ""}`), table([
      { label: "Name", key: "name" }, { label: "ID", render: p => h("code", {}, p.id) }, { label: "Status", render: p => statusBadge(p.status) },
      { label: "Documents", render: p => fmtNum(p.usage.documents) }, { label: "Storage", render: p => fmtBytes(p.usage.bytes) }, { label: "Created", render: p => fmtTime(p.createdAt) }
    ], o.projects)));
  // the progress bar width is set through the CSSOM (allowed by the strict CSP, unlike inline style attributes)
  el.querySelector(".bar > i").style.width = `${Math.round(diskUsed * 100)}%`;
}

async function orgsView(el) {
  const first = await api.call("GET", "/admin/orgs?limit=100");
  const organizations = first.organizations;
  const setStatus = guard(async (id, status) => { await api.call("POST", `/admin/orgs/${id}/status`, { status }); toast(`Organization ${status}`); render(); });
  const editLimits = guard(async org => {
    const cur = JSON.stringify({ ...org.defaults, ...org.limits }, null, 2);
    const ta = h("textarea", {}, cur);
    const box = h("div", { class: "card" }, h("h2", {}, `Limits for ${org.name}`), h("p", { class: "muted" }, "Edit values and save. Only listed keys are stored; defaults apply to the rest."), ta,
      h("button", { class: "btn", onclick: guard(async () => { await api.call("PUT", `/admin/orgs/${org.id}/limits`, { limits: JSON.parse(ta.value) }); toast("Limits saved"); render(); }) }, "Save limits"), " ",
      h("button", { class: "btn sec", onclick: () => box.remove() }, "Cancel"));
    el.prepend(box);
  });
  const showMembers = guard(async org => {
    const { members } = await api.call("GET", `/admin/orgs/${org.id}/members`);
    const box = h("div", { class: "card" }, h("h2", {}, `Members of ${org.name}`), table([
      { label: "Email", key: "email" }, { label: "Role", key: "role" },
      { label: "Email status", render: m => (m.emailVerified ? badge("confirmed", "ok") : badge("not confirmed", "warn")) },
      { label: "Sign-in methods", render: m => [m.hasPassword && "password", m.google && "Google", m.github && "GitHub"].filter(Boolean).join(", ") || "–" },
      { label: "Last sign-in", render: m => fmtTime(m.lastLoginAt) },
      { label: "", render: m => h("span", {},
        !m.emailVerified && h("button", { class: "btn sm", onclick: guard(async () => { if (confirm(`Mark ${m.email} as confirmed without an email link? Only do this if you have verified the person another way.`)) { await api.call("POST", `/admin/users/${m.id}/verify-email`); toast("Email marked confirmed"); box.remove(); showMembers(org); } }) }, "Mark email confirmed"), " ",
        h("button", { class: "btn sm sec", onclick: guard(async () => { const pw = prompt(`Temporary password for ${m.email} (12+ characters):`); if (!pw) return; await api.call("POST", `/admin/users/${m.id}/reset-password`, { newPassword: pw }); toast("Password set; their existing sessions were signed out"); }) }, "Set password")) }
    ], members), h("button", { class: "btn sec", onclick: () => box.remove() }, "Close"));
    el.prepend(box);
  });
  const more = h("div");
  const drawMore = () => { clear(more); if (organizations.length < first.total) more.append(h("p", { class: "muted" }, `Showing ${organizations.length} of ${first.total}. `, h("button", { class: "btn sm sec", onclick: guard(async () => { const next = await api.call("GET", `/admin/orgs?limit=100&offset=${organizations.length}`); organizations.push(...next.organizations); render(); }) }, "Load next 100"))); };
  drawMore();
  el.append(h("div", { class: "card" }, h("h2", {}, `Organizations (${first.total})`), table([
    { label: "Name", render: o => h("span", {}, o.name, o.member ? " " : "", o.member && badge(`Barkalmo member · ${o.member.courses ?? 0} course(s)`, "ok"), o.aiEnabled === false ? " " : "", o.aiEnabled === false && badge("AI off", "warn")) }, { label: "Status", render: o => statusBadge(o.status) }, { label: "Members", key: "members" }, { label: "Created", render: o => fmtTime(o.createdAt) },
    { label: "Custom limits", render: o => (Object.keys(o.limits || {}).length ? JSON.stringify(o.limits) : "defaults") },
    { label: "", render: o => h("span", {}, o.status !== "active" && h("button", { class: "btn sm", onclick: () => setStatus(o.id, "active") }, "Approve / activate"), " ",
      o.status !== "suspended" && h("button", { class: "btn sm danger", onclick: () => confirm(`Suspend ${o.name}? All its API keys stop working immediately.`) && setStatus(o.id, "suspended") }, "Suspend"), " ",
      h("button", { class: "btn sm sec", onclick: () => editLimits(o) }, "Limits"), " ", h("button", { class: "btn sm sec", onclick: () => showMembers(o) }, "Members")) }
  ], organizations), more));
}

async function projectsView(el, arg) {
  const { projects, total } = await api.call("GET", "/admin/projects?limit=200");
  const detail = h("div");
  const create = h("div", { class: "row" });
  const nameIn = h("input", { placeholder: "New project name (legacy organization)" });
  create.append(nameIn, h("button", { class: "btn", onclick: guard(async () => {
    const r = await api.call("POST", "/admin/projects", { name: nameIn.value });
    detail.prepend(h("div", { class: "card" }, h("h2", {}, `Project ${r.project.name} created`), h("p", {}, "Copy this API key now. It will not be shown again."), h("div", { class: "keybox" }, r.apiKey), copyButton(r.apiKey)));
    toast("Project created");
  }) }, "Create project"));
  const open = guard(async p => {
    const [{ keys }, usage] = await Promise.all([api.call("GET", `/admin/projects/${p.id}/keys`), api.call("GET", `/admin/projects/${p.id}/usage`)]);
    clear(detail).append(h("div", { class: "card" }, h("h2", {}, `${p.name} (${p.id})`),
      h("div", { class: "grid" }, stat("Documents", `${fmtNum(usage.usage.documents)} / ${fmtNum(usage.limits.maxDocuments)}`), stat("Storage", `${fmtBytes(usage.usage.bytes)} / ${fmtBytes(usage.limits.maxStorageBytes)}`),
        stat("Requests today", `${fmtNum(usage.today.requests)} / ${fmtNum(usage.limits.maxRequestsPerDay)}`), stat("Errors today", fmtNum(usage.today.errors))),
      h("p", {}, p.status === "active" ? h("button", { class: "btn sm danger", onclick: guard(async () => { if (confirm("Disable this project? Its keys stop working.")) { await api.call("POST", `/admin/projects/${p.id}/disable`); render(); } }) }, "Disable project")
        : h("button", { class: "btn sm", onclick: guard(async () => { await api.call("POST", `/admin/projects/${p.id}/enable`); render(); }) }, "Enable project")),
      h("h3", {}, "API keys"), table([
        { label: "Name", key: "name" }, { label: "Prefix", render: k => h("code", {}, k.prefix) }, { label: "Scopes", render: k => k.scopes.join(", ") },
        { label: "State", render: k => (k.active ? badge("active", "ok") : badge("revoked/expired", "bad")) }, { label: "Last used", render: k => fmtTime(k.lastUsedAt) },
        { label: "", render: k => k.active && h("button", { class: "btn sm danger", onclick: guard(async () => { if (confirm("Revoke this key now?")) { await api.call("POST", `/admin/keys/${k.id}/revoke`, {}); open(p); } }) }, "Revoke") }
      ], keys, "No keys."),
      h("p", {}, h("button", { class: "btn sm", onclick: guard(async () => { const r = await api.call("POST", `/admin/keys/${p.id}/rotate`, {}); detail.prepend(h("div", { class: "card" }, h("p", {}, "New key (copy now, shown once):"), h("div", { class: "keybox" }, r.apiKey), copyButton(r.apiKey))); open(p); }) }, "Issue additional key")),
      h("h3", {}, "Usage history"), table([{ label: "Day", key: "day" }, { label: "Requests", key: "requests" }, { label: "Reads", key: "reads" }, { label: "Writes", key: "writes" }, { label: "Queries", key: "queries" }, { label: "Errors", key: "errors" }, { label: "Rejected", key: "rejected" }], usage.history, "No usage recorded yet.")));
  });
  el.append(h("div", { class: "card" }, h("h2", {}, `Projects (${total})`), total > projects.length && h("p", { class: "muted" }, `Showing the first ${projects.length}.`), create, table([
    { label: "Name", key: "name" }, { label: "ID", render: p => h("code", {}, p.id) }, { label: "Org", render: p => h("code", {}, p.orgId || "–") }, { label: "Status", render: p => statusBadge(p.status) },
    { label: "", render: p => h("button", { class: "btn sm sec", onclick: () => go(`#/projects/${encodeURIComponent(p.id)}`) }, "Open") }], projects)), detail);
  const wanted = arg && projects.find(x => x.id === arg);
  if (wanted) await open(wanted);
}

async function storageView(el) {
  const st = await api.call("GET", "/admin/storage");
  const out = h("div");
  const card = (label, r) => h("div", { class: "card" }, h("h2", {}, label), h("pre", {}, JSON.stringify(r, null, 2)));
  if (flash) { out.append(card(flash.label, flash.data)); flash = null; }
  // refresh=true re-renders the tab afterwards (to update tables) but keeps the result visible
  const run = guard(async (label, fn, refresh = false) => { const r = await fn(); if (refresh) { flash = { label, data: r }; render(); } else clear(out).append(card(label, r)); return r; });
  const dry = h("input", { type: "checkbox", checked: true }), prune = h("input", { type: "checkbox" }), retain = h("input", { type: "number", value: "3", min: "1", max: "100" });
  const confirmIn = h("input", { placeholder: 'type PRUNE to enable deleting' });
  const lsn = h("input", { type: "number", placeholder: "e.g. 1200", min: "0" }), ts = h("input", { type: "datetime-local" }), nm = h("input", { placeholder: "restore name (optional)" });
  el.append(
    h("div", { class: "card" }, h("h2", {}, "Write-ahead log"), h("p", { class: "muted" }, `Active segment ${st.stats.wal.active} (${fmtBytes(st.stats.wal.activeBytes)} of ${fmtBytes(st.stats.wal.segmentLimitBytes)} before rotation).`),
      table([{ label: "Segment", render: s => h("code", {}, s.name) }, { label: "First LSN", key: "firstLsn" }, { label: "Size", render: s => fmtBytes(s.bytes) }, { label: "", render: s => s.active && badge("active", "ok") }], st.segments)),
    h("div", { class: "card" }, h("h2", {}, "Snapshots"), h("button", { class: "btn", onclick: () => run("Snapshot created", () => api.call("POST", "/admin/storage/snapshot"), true) }, "Create snapshot now"), " ",
      h("button", { class: "btn", onclick: guard(async () => { const snap = await api.call("POST", "/admin/storage/snapshot"); await api.download(`/admin/storage/snapshots/${snap.id}/download`, `${snap.id}.tar`); toast("Snapshot created and downloaded."); render(); }) }, "Snapshot & download backup"), " ",
      h("button", { class: "btn sec", onclick: () => run("Integrity check", () => api.call("POST", "/admin/storage/verify")) }, "Verify WAL, indexes and snapshots"),
      table([{ label: "ID", render: s => h("code", {}, s.id) }, { label: "LSN", key: "lsn" }, { label: "Taken", render: s => fmtTime(s.ts) }, { label: "Size", render: s => fmtBytes(s.bytes) }, { label: "Documents", render: s => fmtNum(s.counts?.documents) }, { label: "", render: s => s.invalid ? badge("invalid", "bad") : h("button", { class: "btn sm sec", onclick: guard(async () => { await api.download(`/admin/storage/snapshots/${s.id}/download`, `${s.id}.tar`); toast("Backup downloaded. It contains ALL data: store it securely."); }) }, "Download backup") }], st.snapshots, "No snapshots yet."),
      h("p", { class: "muted" }, "Snapshots live on the same disk as the data. Download a backup regularly and keep it off the server (it contains everything, including password hashes: treat it as a secret). Restore with scripts/restore-from-backup.js.")),
    h("div", { class: "card" }, h("h2", {}, "Compaction"), h("p", { class: "muted" }, "Takes a snapshot, rewrites index files compactly, and reports which WAL segments and old snapshots are no longer needed. Nothing is deleted unless you untick Dry run AND enable pruning."),
      h("div", { class: "row" }, h("label", {}, "Dry run", dry), h("label", {}, "Snapshots to keep", retain), h("label", {}, "Pruning", confirmIn), h("label", {}, "Delete unneeded WAL/snapshots", prune)),
      h("button", { class: "btn", onclick: () => { if (prune.checked && confirmIn.value !== "PRUNE") return toast("Type PRUNE to enable deletion"); if (!dry.checked && prune.checked && !confirm("This permanently deletes old WAL segments and snapshots that are no longer needed. Continue?")) return; run(dry.checked ? "Compaction dry run" : "Compaction result", () => api.call("POST", "/admin/storage/compact", { dryRun: dry.checked, prune: prune.checked && confirmIn.value === "PRUNE", retainSnapshots: Number(retain.value) }), !dry.checked); } }, "Run")),
    h("div", { class: "card" }, h("h2", {}, "Point-in-time recovery"), h("p", { class: "muted" }, "Builds a NEW, verified data directory under restores/. The live database is never modified. Switching to a restore is a manual, documented step (docs/OPERATIONS.md)."),
      h("div", { class: "row" }, h("label", {}, "Target LSN", lsn), h("label", {}, "…or timestamp (your local time)", ts), h("label", {}, "Name", nm)),
      h("button", { class: "btn", onclick: () => { const body = lsn.value !== "" ? { lsn: Number(lsn.value) } : ts.value ? { timestamp: new Date(ts.value).toISOString() } : null; if (!body) return toast("Enter an LSN or a timestamp"); if (nm.value) body.name = nm.value; run("Restore built", () => api.call("POST", "/admin/storage/pitr", body), true); } }, "Build restore"),
      h("h3", {}, "Existing restores"), table([{ label: "Name", render: r => h("code", {}, r.name) }, { label: "LSN", key: "lsn" }, { label: "Point in time", render: r => fmtTime(r.ts) }, { label: "Documents", key: "documents" }, { label: "Built", render: r => fmtTime(r.restoredAt) }], st.restores, "No restores yet.")),
    out);
}

async function consoleView(el) {
  const { projects } = await api.call("GET", "/admin/projects");
  const sel = h("select", {}, projects.map(p => h("option", { value: p.id }, `${p.name} (${p.id})`)));
  const sql = h("textarea", { spellcheck: "false" }, sessionStorage.getItem("bdb_admin_sql") || "SHOW COLLECTIONS");
  sql.addEventListener("input", () => sessionStorage.setItem("bdb_admin_sql", sql.value));
  const write = h("input", { type: "checkbox" });
  const out = h("div"), hist = h("div", { class: "muted" });
  const history = JSON.parse(sessionStorage.getItem("bdb_admin_hist") || "[]");
  const drawHist = () => { clear(hist); history.slice(0, 8).forEach(q => hist.append(h("div", {}, h("a", { href: "#", onclick: e => { e.preventDefault(); sql.value = q; } }, q.length > 90 ? q.slice(0, 90) + "…" : q)))); };
  const run = guard(async () => {
    try { renderResult(out, await api.call("POST", `/admin/projects/${sel.value}/query`, { sql: sql.value, allowWrite: write.checked })); }
    catch (e) { clear(out).append(h("div", { class: "note bad" }, e.message)); }
    history.unshift(sql.value); sessionStorage.setItem("bdb_admin_hist", JSON.stringify([...new Set(history)].slice(0, 20))); drawHist();
  });
  sql.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") run(); });
  drawHist();
  el.append(h("div", { class: "card" }, h("h2", {}, "SQL-like console"), h("div", { class: "row" }, h("label", {}, "Project", sel), h("label", {}, "Allow writes (INSERT/UPDATE/DELETE/CREATE INDEX)", write)), sql,
    h("p", {}, h("button", { class: "btn", onclick: run }, "Run (Ctrl+Enter)")),
    h("p", { class: "muted" }, "Supported: SELECT/COUNT(*) … WHERE … ORDER BY … LIMIT, INSERT, UPDATE/DELETE (WHERE required, max 100 rows), CREATE [UNIQUE] INDEX, SHOW COLLECTIONS/INDEXES, EXPLAIN. Prefix a query with EXPLAIN to see whether an index is used."),
    out, h("h3", {}, "Recent statements (this tab)"), hist));
}

async function auditView(el) {
  const { events } = await api.call("GET", "/admin/audit?limit=200");
  el.append(h("div", { class: "card" }, h("h2", {}, "Audit log (newest first)"), table([{ label: "Time", render: e => fmtTime(e.ts) }, { label: "Actor", render: e => e.actor?.email || e.actor?.id || e.actor?.type || "–" }, { label: "Action", key: "action" }, { label: "Target", render: e => e.target || "" }, { label: "Detail", render: e => (e.detail ? JSON.stringify(e.detail) : "") }, { label: "IP", render: e => e.ip || "" }], events)));
}

const VIEWS = { "Overview": overviewView, "Organizations": orgsView, "Projects & keys": projectsView, "Storage & recovery": storageView, "Query console": consoleView, "Audit log": auditView };

async function render() {
  clear(root);
  if (!api.token) return root.append(loginView());
  const route = parseHash();
  const tab = ROUTES[route.slug] || TABS[0];
  const content = h("main");
  root.append(
    h("header", { class: "top" }, h("h1", {}, "Barkalmo DB · Administration"), h("span", { class: "sp" }), h("a", { class: "btn sec sm", href: "/portal" }, "Developer portal"), h("button", { class: "btn sec sm", onclick: () => { api.setToken(null); resetRoute(); render(); } }, "Sign out")),
    h("nav", { class: "tabs" }, TABS.map(t => h("button", { class: t === tab ? "on" : "", onclick: () => go(`#/${slugOf(t)}`) }, t))), content);
  try { await VIEWS[tab](content, route.arg); } catch (e) { if (e.status === 401) { api.setToken(null); return render(); } content.append(h("div", { class: "note bad" }, e.message)); }
}
window.addEventListener("hashchange", render);
render();
