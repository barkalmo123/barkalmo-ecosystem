import { createConsole } from "/assets/console.js";
import { Api, h, clear, fmtBytes, fmtNum, fmtTime, table, badge, stat, statusBadge, toast, copyButton, renderResult, parseHash, go, resetRoute } from "/assets/ui.js";

const api = new Api("bdb_user_token");
const root = document.getElementById("app");
let me = null;   // page state lives in the URL hash (#/projects, #/projects/<id>, #/team, #/account) so refresh/back/bookmarks work
const guard = fn => async (...a) => { try { return await fn(...a); } catch (e) { if (e.status === 401) { api.setToken(null); render(); } toast(e.message); } };
const can = role => ["owner", "admin", "developer", "viewer"].indexOf(me.user.role) <= ["owner", "admin", "developer", "viewer"].indexOf(role);
const { consoleCard, healthCard } = createConsole({ api, can: role => can(role), guard: fn => guard(fn) });

const OAUTH_MESSAGES = {
  denied: "You cancelled the sign-in.", state: "The sign-in session expired or could not be verified. Please try again.",
  provider: "The sign-in provider returned an error. Please try again.", email: "The provider did not share a usable email address.",
  email_unverified: "Your account at that provider has no verified email address. Verify it there, then try again.",
  closed: "New registrations are currently closed.", suspended: "This account or its organization is suspended.",
  unavailable: "That sign-in method is not available.", failed: "Sign-in failed. Please try again.", conflict: "Account conflict. Please try again."
};

/** Sign-in / sign-up / forgot password / "check your email". Social buttons appear only for providers the server has configured. */
async function authView(initial = {}) {
  let providers = [], offer = null;
  try { const info = await api.call("GET", "/auth/providers"); providers = [...info.providers].sort((a, b) => (b.id === "barkalmo") - (a.id === "barkalmo")); offer = info.member?.offer; } catch { /* the email form still works */ }
  const hasBarkalmo = providers.some(x => x.id === "barkalmo");
  const state = { mode: initial.mode || "signin", notice: initial.notice || null, kind: initial.kind || "", email: "" };
  const box = h("div", { class: "card" });
  const setMode = (mode, notice = null, kind = "") => { state.mode = mode; state.notice = notice; state.kind = kind; draw(); };

  function draw() {
    clear(box);
    const email = h("input", { type: "email", placeholder: "Email", autocomplete: "username", value: state.email });
    const pw = h("input", { type: "password", placeholder: "Password (12+ characters)", autocomplete: state.mode === "signup" ? "new-password" : "current-password" });
    const org = h("input", { placeholder: "Organization name", autocomplete: "organization" });
    const remember = () => { state.email = email.value; };
    const busy = async (fn) => { try { await fn(); } catch (e) { state.notice = e.message; state.kind = "bad"; if (e.code === "EMAIL_NOT_VERIFIED") { remember(); state.mode = "unverified"; } draw(); } };
    const notice = state.notice && h("div", { class: `note ${state.kind}` }, state.notice);
    const social = state.mode === "signin" || state.mode === "signup" ? providers.map(p => h("button", { class: "btn sec", type: "button", onclick: () => {
      const name = org.value.trim();
      location.href = `/auth/${p.id}/start${state.mode === "signup" && name.length >= 2 ? `?org=${encodeURIComponent(name)}` : ""}`;
    } }, `Continue with ${p.label}`)) : [];
    const promo = hasBarkalmo && offer && (state.mode === "signin" || state.mode === "signup") ? h("div", { class: "perk" }, h("span", { class: "hl" }, "Barkalmo Digital Platform members get free database storage: "), `${fmtBytes(offer.maxStorageBytes)} free (+${fmtBytes(offer.courseBonusBytes)} for each course you enroll in). Sign in with your Barkalmo account — or create one there — and start your first project.`) : null;
    const socialBlock = social.length ? [promo, h("div", { class: "stack" }, social), h("div", { class: "divider" }, "or use email")] : [];
    const submitOnEnter = el => el.addEventListener("keydown", e => e.key === "Enter" && go());
    let go = () => {};

    if (state.mode === "signin") {
      go = () => busy(async () => { const r = await api.call("POST", "/auth/login", { email: email.value, password: pw.value }); api.setToken(r.token); render(); });
      box.append(h("h2", {}, "Sign in to Barkalmo DB"), notice, ...socialBlock, email, pw, h("button", { class: "btn", onclick: go }, "Sign in"),
        h("div", { class: "links" }, h("button", { class: "link", onclick: () => { remember(); setMode("forgot"); } }, "Forgot password?"), h("button", { class: "link", onclick: () => { remember(); setMode("signup"); } }, "Create an account")));
    } else if (state.mode === "signup") {
      go = () => busy(async () => {
        const r = await api.call("POST", "/auth/register", { email: email.value, password: pw.value, orgName: org.value });
        state.email = email.value;
        if (r.emailConfirmationRequired) return setMode("check-email", r.message, r.emailSent ? "ok" : "");
        const login = await api.call("POST", "/auth/login", { email: email.value, password: pw.value }); api.setToken(login.token); render();
      });
      box.append(h("h2", {}, "Create your account"), notice, org, ...socialBlock, email, pw, h("button", { class: "btn", onclick: go }, "Create account"),
        h("p", { class: "muted" }, "We will email you a link to confirm your address before your first sign-in. New organizations may also need administrator approval."),
        h("div", { class: "links" }, h("button", { class: "link", onclick: () => { remember(); setMode("signin"); } }, "Already have an account? Sign in")));
    } else if (state.mode === "check-email" || state.mode === "unverified") {
      const resend = () => busy(async () => { await api.call("POST", "/auth/resend-confirmation", { email: state.email }); setMode(state.mode, "If that address has an unconfirmed account, a new confirmation email is on its way.", "ok"); });
      box.append(h("h2", {}, state.mode === "check-email" ? "Check your email" : "Confirm your email to sign in"), notice,
        h("p", {}, "We sent a confirmation link to ", h("b", {}, state.email), ". Open it to activate your account, then sign in. The link works once and expires in 24 hours. Check your spam folder if you do not see it."),
        h("div", { class: "stack" }, h("button", { class: "btn", onclick: resend }, "Resend confirmation email"), h("button", { class: "btn sec", onclick: () => setMode("signin") }, "Back to sign in")));
    } else {
      go = () => busy(async () => { remember(); await api.call("POST", "/auth/forgot", { email: email.value }); setMode("forgot", "If that address has an account, we sent a password reset link. It expires in 60 minutes.", "ok"); });
      box.append(h("h2", {}, "Reset your password"), notice, h("p", { class: "muted" }, "Enter your account email and we will send you a link to choose a new password. (Accounts created with Google or GitHub can use this to add a password.)"), email,
        h("button", { class: "btn", onclick: go }, "Send reset link"), h("div", { class: "links" }, h("button", { class: "link", onclick: () => setMode("signin") }, "Back to sign in")));
    }
    for (const el of [email, pw]) submitOnEnter(el);
  }
  if (api.expired) { state.notice = "Your session expired. Please sign in again."; api.expired = false; }
  draw();
  return h("div", { class: "login" }, box);
}

/** Landing page for the link in the confirmation email: #/confirm/<token> (the token never reaches server logs). */
function confirmView(token) {
  const card = h("div", { class: "card" }, h("h2", {}, "Confirming your email…"));
  const toSignIn = () => { resetRoute(); render(); };
  api.call("POST", "/auth/confirm", { token }).then(r => {
    clear(card).append(h("h2", {}, r.alreadyConfirmed ? "Email already confirmed" : "Email confirmed"), h("div", { class: "note ok" }, "Your email address is confirmed. You can now sign in."), h("button", { class: "btn", onclick: toSignIn }, "Continue to sign in"));
  }).catch(e => {
    const email = h("input", { type: "email", placeholder: "Your email address" });
    const msg = h("p", { class: "muted" });
    clear(card).append(h("h2", {}, "This link did not work"), h("div", { class: "note bad" }, e.message), h("p", {}, "Request a new confirmation email:"), email,
      h("button", { class: "btn", onclick: async () => { try { await api.call("POST", "/auth/resend-confirmation", { email: email.value }); msg.textContent = "If that address has an unconfirmed account, a new email is on its way."; } catch (err) { msg.textContent = err.message; } } }, "Send a new link"), msg,
      h("p", {}, h("button", { class: "link", onclick: toSignIn }, "Back to sign in")));
  });
  return h("div", { class: "login" }, card);
}

/** Landing page for the link in the reset email: #/reset/<token>. */
function resetView(token) {
  const pw = h("input", { type: "password", placeholder: "New password (12+ characters)", autocomplete: "new-password" });
  const card = h("div", { class: "card" });
  const note = h("div");
  const submit = async () => {
    try { await api.call("POST", "/auth/reset", { token, newPassword: pw.value }); clear(card).append(h("h2", {}, "Password updated"), h("div", { class: "note ok" }, "Your password was changed and your email is confirmed. Sign in with your new password."), h("button", { class: "btn", onclick: () => { resetRoute(); render(); } }, "Continue to sign in")); }
    catch (e) { clear(note).append(h("div", { class: "note bad" }, e.message)); }
  };
  pw.addEventListener("keydown", e => e.key === "Enter" && submit());
  card.append(h("h2", {}, "Choose a new password"), note, pw, h("button", { class: "btn", onclick: submit }, "Set password"), h("p", {}, h("button", { class: "link", onclick: () => { resetRoute(); render(); } }, "Back to sign in")));
  return h("div", { class: "login" }, card);
}

function pendingNote() {
  return me.org.status === "pending" ? h("div", { class: "note" }, "Your organization is awaiting administrator approval. You can sign in, but projects and API keys are disabled until it is approved.") : me.org.status === "suspended" ? h("div", { class: "note bad" }, "Your organization is suspended.") : null;
}

async function projectsView(el) {
  if (me.org.status !== "active") return;
  const { projects } = await api.call("GET", "/account/projects");
  const name = h("input", { placeholder: "New project name" });
  el.append(h("div", { class: "card" }, h("h2", {}, "Projects"), membershipPanel(), can("developer") && h("div", { class: "row" }, name, h("button", { class: "btn", onclick: guard(async () => { await api.call("POST", "/account/projects", { name: name.value }); render(); }) }, "Create project")),
    table([{ label: "Name", key: "name" }, { label: "ID", render: p => h("code", {}, p.id) }, { label: "Documents", render: p => fmtNum(p.usage.documents) }, { label: "Storage", render: p => fmtBytes(p.usage.bytes) }, { label: "Status", render: p => statusBadge(p.status) },
      { label: "", render: p => h("button", { class: "btn sm", onclick: () => go(`#/projects/${encodeURIComponent(p.id)}`) }, "Open") }], projects, "No projects yet - create your first one above.")));
}

function snippets(baseUrl, projectId) {
  const base = baseUrl;
  return h("div", { class: "card" }, h("h2", {}, "Quick start"), h("p", { class: "muted" }, "Use your API key from server-side code only. Never put it in a web page or mobile app."),
    h("h3", {}, "curl"), h("pre", {}, `curl -X POST ${base}/v1/customers \\\n  -H "x-api-key: $BARKALMO_API_KEY" -H "Content-Type: application/json" \\\n  -d '{"name":"Amina","city":"Bungoma"}'`),
    h("h3", {}, "JavaScript"), h("pre", {}, `import { BarkalmoClient } from "@barkalmo/db";\nconst db = new BarkalmoClient({ baseUrl: "${base}", apiKey: process.env.BARKALMO_API_KEY });\nawait db.insert("customers", { name: "Amina" });`),
    h("h3", {}, "Python"), h("pre", {}, `from barkalmo import BarkalmoClient\ndb = BarkalmoClient("${base}", api_key=os.environ["BARKALMO_API_KEY"])\ndb.insert("customers", {"name": "Amina"})`),
    h("h3", {}, "PHP"), h("pre", {}, `$db = new Barkalmo\\BarkalmoClient('${base}', getenv('BARKALMO_API_KEY'));\n$db->insert('customers', ['name' => 'Amina']);`));
}

async function projectView(el, id) {
  // Load by id from the URL (not from in-memory state) so a refresh lands on the same project.
  let p;
  try { p = (await api.call("GET", `/account/projects/${encodeURIComponent(id)}`)).project; }
  catch (e) { if (e.status === 404) { el.append(h("div", { class: "note bad" }, "That project was not found in your organization."), h("p", {}, h("button", { class: "btn sec sm", onclick: () => go("#/projects") }, "← All projects"))); return; } throw e; }
  const [{ keys }, usage] = await Promise.all([api.call("GET", `/account/projects/${p.id}/keys`), api.call("GET", `/account/projects/${p.id}/usage`)]);
  const askRef = {};   // lets the health card and console errors talk to the AI panel
  const shown = h("div");
  const showKey = (title, r) => clear(shown).append(h("div", { class: "card" }, h("h2", {}, title), h("div", { class: "note" }, "Copy this key now. For security it is shown only once and cannot be recovered."), h("div", { class: "keybox" }, r.apiKey), copyButton(r.apiKey)));
  const kname = h("input", { placeholder: "Key name, e.g. production" }), scopes = h("select", {}, h("option", { value: "read,write" }, "read + write"), h("option", { value: "read" }, "read only"));
  const exp = h("input", { type: "number", min: "1", max: "3650", placeholder: "days (optional)" });
  const lim = usage.limits, pct = (a, b) => Math.min(100, Math.round((a / (b || 1)) * 100));
  const meter = (label, used, max, fmt = fmtNum) => { const bar = h("div", { class: "bar" }, h("i", { class: pct(used, max) > 90 ? "hot" : "" })); bar.firstChild.style.width = `${pct(used, max)}%`; return h("div", { class: "stat" }, h("b", {}, `${fmt(used)}`), h("span", {}, `${label} of ${fmt(max)}`), bar); };
  el.append(
    h("p", {}, h("button", { class: "btn sec sm", onclick: () => go("#/projects") }, "← All projects")),
    h("div", { class: "card" }, h("h2", {}, `${p.name}`), h("p", { class: "muted" }, "Project ID: ", h("code", {}, p.id)),
      h("div", { class: "grid" }, meter("Documents", usage.usage.documents, lim.maxDocuments), meter("Storage", usage.usage.bytes, lim.maxStorageBytes, fmtBytes), meter("Requests today", usage.today.requests, lim.maxRequestsPerDay), stat("Rate limit", `${fmtNum(lim.requestsPerMinute)}/min`), stat("Errors today", fmtNum(usage.today.errors)))),
    shown,
    h("div", { class: "card" }, h("h2", {}, "API keys"),
      can("developer") && h("div", { class: "row" }, h("label", {}, "Name", kname), h("label", {}, "Access", scopes), h("label", {}, "Expires in", exp),
        h("button", { class: "btn", onclick: guard(async () => { const r = await api.call("POST", `/account/projects/${p.id}/keys`, { name: kname.value, scopes: scopes.value.split(","), expiresInDays: exp.value ? Number(exp.value) : undefined }); showKey("New API key", r); await refreshKeys(); }) }, "Create key")),
      h("div", { id: "keys" }, keyTable(keys, showKey))),
    h("div", { class: "card" }, h("h2", {}, "Usage history"), table([{ label: "Day", key: "day" }, { label: "Requests", key: "requests" }, { label: "Reads", key: "reads" }, { label: "Writes", key: "writes" }, { label: "Queries", key: "queries" }, { label: "Errors", key: "errors" }, { label: "Rejected (limits)", key: "rejected" }], usage.history, "No usage yet.")),
    healthCard(p, askRef), consoleCard(p, askRef), snippets(location.origin, p.id));
  async function refreshKeys() { const r = await api.call("GET", `/account/projects/${p.id}/keys`); const box = el.querySelector("#keys"); clear(box).append(keyTable(r.keys, showKey)); }
  function keyTable(list, show) {
    return table([{ label: "Name", key: "name" }, { label: "Key", render: k => h("code", {}, k.prefix + "…") }, { label: "Access", render: k => k.scopes.join(", ") },
      { label: "State", render: k => (k.active ? badge(k.revokedAt ? "revoking" : "active", k.revokedAt ? "warn" : "ok") : badge(k.revokedAt && Date.parse(k.revokedAt) <= Date.now() ? "revoked" : "expired", "bad")) },
      { label: "Created", render: k => fmtTime(k.createdAt) }, { label: "Last used", render: k => fmtTime(k.lastUsedAt) }, { label: "Expires", render: k => (k.expiresAt ? fmtTime(k.expiresAt) : "never") },
      { label: "", render: k => can("developer") && k.active && h("span", {},
        h("button", { class: "btn sm sec", onclick: guard(async () => { const g = prompt("Keep the OLD key working for how many minutes after rotation? (0 = revoke immediately)", "10"); if (g === null) return; const r = await api.call("POST", `/account/keys/${k.id}/rotate`, { graceMinutes: Number(g) || 0 }); show("Rotated key", r); await refreshKeys(); }) }, "Rotate"), " ",
        h("button", { class: "btn sm danger", onclick: guard(async () => { if (!confirm(`Revoke "${k.name}" now? Applications using it will immediately get 401 errors.`)) return; await api.call("POST", `/account/keys/${k.id}/revoke`, {}); toast("Key revoked"); await refreshKeys(); }) }, "Revoke")) }], list, "No keys yet.");
  }
}

async function teamView(el) {
  if (!can("admin")) return el.append(h("div", { class: "note" }, "Only owners and admins manage team members."));
  const { members } = await api.call("GET", "/account/members");
  const email = h("input", { type: "email", placeholder: "Email" }), pw = h("input", { type: "password", placeholder: "Temporary password (12+ chars)" }), role = h("select", {}, ["developer", "viewer", "admin"].map(r => h("option", { value: r }, r)));
  el.append(h("div", { class: "card" }, h("h2", {}, "Team"), h("div", { class: "row" }, email, pw, role, h("button", { class: "btn", onclick: guard(async () => { await api.call("POST", "/account/members", { email: email.value, password: pw.value, role: role.value }); render(); }) }, "Add member")),
    table([{ label: "Email", key: "email" }, { label: "Role", key: "role" }, { label: "Status", key: "status" }, { label: "Last login", render: m => fmtTime(m.lastLoginAt) },
      { label: "", render: m => m.role !== "owner" && m.status === "active" && h("button", { class: "btn sm danger", onclick: guard(async () => { if (confirm(`Remove ${m.email}?`)) { await api.call("DELETE", `/account/members/${m.id}`); render(); } }) }, "Remove") }], members)));
}

function membershipPanel() {
  const m = me.member;
  if (m.isMember) return h("div", { class: "perk" }, h("span", { class: "hl" }, "Barkalmo Digital Platform member"), ` — free database storage: ${fmtBytes(me.limits.maxStorageBytes)} · up to ${fmtNum(me.limits.maxDocuments)} documents. Courses enrolled: ${m.courses}${m.courses ? "" : " (each course you enroll in adds free storage)"}. `, h("a", { href: m.coursesUrl, target: "_blank", rel: "noopener" }, "Browse and enroll in courses →"));
  if (me.providers.includes("barkalmo")) return h("div", { class: "perk" }, h("span", { class: "hl" }, "Get free database storage with Barkalmo Digital Platform. "), `Connect your Barkalmo account to raise your free storage to ${fmtBytes(m.offer.maxStorageBytes)} (+${fmtBytes(m.offer.courseBonusBytes)} per course you enroll in). `, h("a", { href: m.platformUrl, target: "_blank", rel: "noopener" }, "Don't have an account yet? Create one →"));
  return null;
}

function connectedAccounts() {
  const names = { google: "Google", github: "GitHub", barkalmo: "Barkalmo Digital Platform" };
  return h("div", { class: "stack" }, me.providers.map(id => h("div", { class: "row" }, h("span", {}, names[id] ?? id), me.user[id] ? badge("connected", "ok") : h("button", { class: "btn sm", onclick: guard(async () => { const r = await api.call("POST", `/account/providers/${id}/link`); location.href = r.url; }) }, "Connect"))));
}

async function accountView(el) {
  const cur = h("input", { type: "password", placeholder: "Current password" }), nw = h("input", { type: "password", placeholder: "New password (12+ chars)" });
  el.append(h("div", { class: "card" }, h("h2", {}, "Account"), h("p", {}, `${me.user.email} · ${me.user.role} · `, statusBadge(me.org.status)), h("p", { class: "muted" }, `Organization: ${me.org.name}`),
    membershipPanel(),
    h("h3", {}, "Connected accounts"), connectedAccounts(),
    h("h3", {}, "Sign-in methods"), h("p", {}, [me.user.hasPassword && "Email + password", me.user.google && "Google", me.user.github && "GitHub"].filter(Boolean).join(" · ") || "–", " ", me.user.emailVerified ? badge("email confirmed", "ok") : badge("email not confirmed", "warn")),
    !me.user.hasPassword && h("p", { class: "muted" }, "You signed in with a provider and have no password yet. Sign out and use \"Forgot password?\" on the sign-in page to add one."),
    h("h3", {}, "Your plan limits"), h("pre", {}, JSON.stringify(me.limits, null, 2)),
    me.user.hasPassword && h("h3", {}, "Change password"), me.user.hasPassword && h("div", { class: "row" }, cur, nw, h("button", { class: "btn", onclick: guard(async () => { await api.call("POST", "/account/password", { currentPassword: cur.value, newPassword: nw.value }); toast("Password changed"); cur.value = nw.value = ""; }) }, "Change"))));
}

function errorView(message, canRetry = true) {
  return h("div", { class: "login" }, h("div", { class: "card" }, h("h2", {}, "Could not load your account"), h("div", { class: "note bad" }, message),
    canRetry && h("button", { class: "btn", onclick: () => render() }, "Try again"), " ",
    h("button", { class: "btn sec", onclick: () => { api.setToken(null); resetRoute(); render(); } }, "Sign out")));
}

async function render() {
  clear(root);
  const early = parseHash();
  // These routes work whether or not someone is signed in: they are opened from emails and from the provider redirect.
  if (early.slug === "confirm" && early.arg) return root.append(confirmView(early.arg));
  if (early.slug === "reset" && early.arg) return root.append(resetView(early.arg));
  if (early.slug === "forgot") { history.replaceState(null, "", location.pathname); return root.append(await authView({ mode: "forgot" })); }
  if (early.slug === "oauth" && early.arg) {
    try { const r = await api.call("POST", "/auth/exchange", { code: early.arg }); api.setToken(r.token); history.replaceState(null, "", `${location.pathname}#/projects`); return render(); }
    catch (e) { history.replaceState(null, "", location.pathname); return root.append(await authView({ notice: e.message, kind: "bad" })); }
  }
  if (early.slug === "linked" && api.token) { history.replaceState(null, "", `${location.pathname}#/account`); toast(`Connected your ${early.arg === "barkalmo" ? "Barkalmo Digital Platform" : early.arg} account`); return render(); }
  if (early.slug === "oauth-error") {
    history.replaceState(null, "", api.token ? `${location.pathname}#/account` : location.pathname);   // so a refresh does not show the message again
    if (api.token) { toast(OAUTH_MESSAGES[early.arg] || OAUTH_MESSAGES.failed); return render(); }
    return root.append(await authView({ notice: OAUTH_MESSAGES[early.arg] || OAUTH_MESSAGES.failed, kind: "bad" }));
  }
  if (!api.token) return root.append(await authView());
  // Only a genuine 401 ends the session. Network errors, 5xx or rate limiting keep the user signed in and offer a retry.
  try { me = await api.call("GET", "/account/me"); }
  catch (e) {
    if (e.status === 401) { api.setToken(null); return render(); }
    return root.append(errorView(e.status === 403 ? e.message : `${e.message}. Your session is still active.`, e.status !== 403));
  }
  const route = parseHash();
  const slug = ["projects", "team", "account"].includes(route.slug) ? route.slug : "projects";
  const labels = { projects: "Projects", team: "Team", account: "Account" };
  const content = h("main", {}, pendingNote());
  root.append(h("header", { class: "top" }, h("h1", {}, "Barkalmo DB · Developer portal"), h("span", { class: "muted" }, me.org.name), h("span", { class: "sp" }), h("button", { class: "btn sec sm", onclick: () => { api.setToken(null); resetRoute(); render(); } }, "Sign out")),
    h("nav", { class: "tabs" }, Object.entries(labels).map(([k, label]) => h("button", { class: k === slug ? "on" : "", onclick: () => go(`#/${k}`) }, label))), content);
  try {
    if (slug === "projects" && route.arg && me.org.status === "active") await projectView(content, route.arg);
    else await { projects: projectsView, team: teamView, account: accountView }[slug](content);
  } catch (e) {
    if (e.status === 401) { api.setToken(null); return render(); }
    content.append(h("div", { class: "note bad" }, e.message));
  }
}
window.addEventListener("hashchange", render);
render();
