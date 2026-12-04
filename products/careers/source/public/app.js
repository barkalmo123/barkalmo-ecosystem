const $ = s => document.querySelector(s);
const aiMarkup = value => {
 let s=String(value??'').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'');
 if(!s.includes('\n'))s=s.replace(/\\n/g,'\n');
 const safe=x=>x.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\"/g,'&quot;').replace(/'/g,'&#39;');
 s=safe(s);
 const code=[];s=s.replace(/```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g,(_,lang,v)=>{code.push('<pre class=\"ai-code\"><code>'+v.trim()+'</code></pre>');return 'CODEBLOCK'+(code.length-1)+'ENDCODE';});
 const fmt=x=>x.replace(/\x60([^\x60]+)\x60/g,'<code>$1</code>').replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/__([^_]+)__/g,'<strong>$1</strong>');
 return s.split(/\n{2,}/).map(p=>{const m=/^CODEBLOCK(\d+)ENDCODE$/.exec(p.trim());if(m)return code[+m[1]];const a=p.split('\n');if(a.every(x=>/^\s*[-*•]\s+/.test(x)))return '<ul>'+a.map(x=>'<li>'+fmt(x.replace(/^\s*[-*•]\s+/,''))+'</li>').join('')+'</ul>';if(a.every(x=>/^\s*\d+[.)]\s+/.test(x)))return '<ol>'+a.map(x=>'<li>'+fmt(x.replace(/^\s*\d+[.)]\s+/,''))+'</li>').join('')+'</ol>';if(/^#{1,3}\s/.test(a[0])){const n=a[0].match(/^#+/)[0].length;return '<h'+(n+2)+'>'+fmt(a.shift().replace(/^#{1,3}\s*/,''))+'</h'+(n+2)+'><p>'+a.map(fmt).join('<br>')+'</p>';}return '<p>'+a.map(fmt).join('<br>')+'</p>';}).join('');
};
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let cfg, sbc, token = null, me = null, allJobs = [];
const view = $("#view"), sheet = $("#sheet");

const toast = m => { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 3600); };
const CAREERS_API_PREFIX = location.pathname.startsWith("/digital/careers") ? "/digital/careers" : "";
const CAREERS_PATH_PREFIX = location.pathname.startsWith("/digital/careers") ? "/digital/careers" : "";
const careersPath = path => CAREERS_PATH_PREFIX + path;
async function api(url, o = {}) {
  const firstPartyPublicJobs = url === "/api/jobs" || /^\\/api\\/jobs\\/[0-9a-f-]{36}$/i.test(url);
  const targetUrl = firstPartyPublicJobs ? url : (url.startsWith("/api/") ? CAREERS_API_PREFIX + url : url);
  const h = { ...(o.headers || {}) };
  if (token) h.Authorization = "Bearer " + token;
  if (o.json) { h["Content-Type"] = "application/json"; o.body = JSON.stringify(o.json); }
  const r = await fetch(targetUrl, { ...o, headers: h });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Request failed");
  return d;
}
const fmt = d => d ? new Date(d).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "";
const LABEL = { submitted: "Submitted", under_review: "Under review", shortlisted: "Shortlisted", interview: "Called for interview", accepted: "Accepted", rejected: "Rejected", suspended: "Suspended" };
const TONE = { accepted: "good", shortlisted: "good", interview: "warn", rejected: "bad", suspended: "bad" };
const status = s => `<span class="badge ${TONE[s] || ""}">${LABEL[s] || esc(s)}</span>`;
const chips = (a, c) => (a || []).map(x => `<span class="chip ${c}">${esc(x)}</span>`).join("");
const rowsTxt = r => (r || []).map(x => `<li>${esc(x.filter(Boolean).join(" · "))}</li>`).join("") || "<li class='meta'>None added</li>";
const timeline = h => `<ul class="timeline">${(h || []).map(x => `<li>${fmt(x.created_at)} · <b>${LABEL[x.status] || esc(x.status)}</b>${x.note ? ": " + esc(x.note) : ""}</li>`).join("")}</ul>`;
const upskill = j => j.score != null && j.score < 100 ? `<div class="callout"><b>You meet ${j.matched.length} of ${j.qualifications.length} requirements.</b> Close the gap with a Barkalmo course and earn a certificate: <a href="${esc(cfg.courses_url)}" target="_blank" rel="noopener">enrol at barkalmo.co.ke</a>. A verified Barkalmo certificate qualifies you directly for an interview.</div>` : "";
const track = (n, p = {}) => { try { window.gtag && gtag("event", n, p); } catch { } };
const days = d => Math.ceil((new Date(d) - Date.now()) / 864e5);
const jobLink = id => `${location.origin}${careersPath(`/jobs/${encodeURIComponent(id)}`)}`;
const copyLink = async id => { try { await navigator.clipboard.writeText(jobLink(id)); toast("Link copied. Anyone with it can apply directly."); } catch { prompt("Copy this link", jobLink(id)); } };

/* ---------- modal ---------- */
function openSheet(html) { sheet.innerHTML = `<button class="x" aria-label="Close">×</button>${html}`; $("#modal").classList.add("on"); sheet.querySelector(".x").onclick = closeSheet; }
function closeSheet() { $("#modal").classList.remove("on"); }
$("#modal").addEventListener("click", e => { if (e.target.id === "modal") closeSheet(); });

/* ---------- public page ---------- */
function fillFilters() {
  const uniq = k => [...new Set(allJobs.map(j => j[k]).filter(Boolean))].sort();
  const opt = (el, vals) => { const cur = el.value; el.innerHTML = el.options[0].outerHTML + vals.map(v => `<option>${esc(v)}</option>`).join(""); el.value = cur; };
  opt($("#fd"), uniq("department")); opt($("#ft"), uniq("employment_type")); opt($("#sd"), uniq("department"));
}
function renderJobs() {
  const q = $("#q").value.toLowerCase(), d = $("#fd").value, t = $("#ft").value;
  const list = allJobs.filter(j => (!d || j.department === d) && (!t || j.employment_type === t) && `${j.title} ${j.department} ${j.description}`.toLowerCase().includes(q));
  $("#count").textContent = allJobs.length ? `${allJobs.length} open role${allJobs.length > 1 ? "s" : ""} right now` : "";
  $("#jobs").innerHTML = list.length ? list.map(j => {
    const isNew = Date.now() - new Date(j.created_at) < 7 * 864e5, left = j.deadline ? days(j.deadline) : null;
    const url = encodeURIComponent(jobLink(j.id)), text = encodeURIComponent(`${j.title} at Barkalmo`);
    return `<article class="card"><div class="sp"><h3><a href="${careersPath(`/jobs/${encodeURIComponent(j.id)}`)}">${esc(j.title)}</a></h3><span class="badge">${esc(j.employment_type || "Role")}</span></div>
    <div class="meta">${esc([j.department, j.location].filter(Boolean).join(" · "))}</div>
    <div>${isNew ? '<span class="badge good">New</span> ' : ""}${left != null && left >= 0 && left <= 7 ? `<span class="badge warn">Closes in ${left} day${left === 1 ? "" : "s"}</span>` : ""}</div>
    <p>${esc(j.description)}</p><div class="chips">${chips(j.qualifications, "")}</div>
    <div class="actions" style="margin:0"><button class="btn" data-apply="${esc(j.id)}">Apply now</button></div>
    <div class="share"><span class="meta">Share:</span><a href="https://wa.me/?text=${text}%20${url}" target="_blank" rel="noopener">WhatsApp</a><a href="https://www.linkedin.com/sharing/share-offsite/?url=${url}" target="_blank" rel="noopener">LinkedIn</a><button data-copy="${esc(j.id)}">Copy link</button></div></article>`;
  }).join("") : `<div class="empty">No open roles match your filters. Clear them, or turn on job alerts below to hear when a new role opens.</div>`;
  document.querySelectorAll("[data-apply]").forEach(b => b.onclick = () => { track("apply_click", { job_id: b.dataset.apply }); openApply(allJobs.find(j => j.id === b.dataset.apply)); });
  document.querySelectorAll("[data-copy]").forEach(b => b.onclick = () => copyLink(b.dataset.copy));
}
$("#q").oninput = renderJobs; $("#fd").onchange = $("#ft").onchange = renderJobs;
$("#sub").onsubmit = async e => {
  e.preventDefault();
  try { await api("/api/subscribe", { method: "POST", json: { email: $("#se").value, department: $("#sd").value } }); toast("You are subscribed. We will email you when a new role opens."); track("job_alert_signup"); e.target.reset(); } catch (err) { toast(err.message); }
};
async function loadPublic() {
  try { allJobs = (await api("/api/jobs")).jobs; fillFilters(); renderJobs(); } catch { $("#jobs").innerHTML = `<div class="empty">We could not load roles. Refresh the page to try again.</div>`; }
  try {
    const u = (await api("/api/updates")).updates;
    $("#ups").innerHTML = u.length ? u.map(x => `<article class="card"><h3>${esc(x.title)}</h3><p>${esc(x.body)}</p><span class="meta">${fmt(x.created_at)}</span></article>`).join("") : `<div class="empty">No updates yet.</div>`;
  } catch { }
}
function renderAcct() {
  $("#acct").innerHTML = me ? `<button class="btn gold sm" id="dash">${me.role === "applicant" ? "My portal" : "Recruitment portal"}</button>` : `<button class="btn line sm" id="login">Log in</button>`;
  ($("#dash") || $("#login")).onclick = () => me ? openPortal() : openAuth();
}

/* ---------- direct application ---------- */
function openJob(j) {
  openSheet(`<h2>${esc(j.title)}</h2><p class="meta">${esc([j.department, j.location, j.employment_type].filter(Boolean).join(" · "))}</p><p>${esc(j.description)}</p>
    <h3>Requirements</h3><div class="chips">${chips(j.qualifications, "")}</div><br>
    ${j.status === "published" ? `<button class="btn" id="goApply">Apply now</button>` : `<p class="note">This vacancy is closed.</p>`}`);
  if (j.status === "published") $("#goApply").onclick = () => openApply(j);
}
async function openApply(job) {
  if (!me) { sessionStorage.setItem("pendingJob", job.id); return openAuth(!cfg.demo); }
  let m, applied;
  try { [m, applied] = await Promise.all([api("/api/matches"), api("/api/applications")]); } catch (e) { return toast(e.message); }
  const j = m.jobs.find(x => x.id === job.id) || job;
  if (applied.applications.some(a => a.job_id === j.id)) return openSheet(`<h2>${esc(j.title)}</h2><p>You have already applied for this role. Follow it under My applications.</p><button class="btn" id="mine">Open my applications</button>`), $("#mine").onclick = () => { closeSheet(); openPortal("apps"); };
  openSheet(`<h2>Apply: ${esc(j.title)}</h2><p class="meta">${esc([j.department, j.location].filter(Boolean).join(" · "))}</p><p>${esc(j.description)}</p>
    <h3>Requirements</h3><div class="chips">${m.has_cv ? chips(j.matched, "ok") + chips(j.missing, "no") : chips(j.qualifications, "")}</div>
    ${m.has_cv && j.score != null ? `<p><b>Your CV matches ${j.score}% of the requirements.</b></p>` : ""}${m.has_cv ? upskill(j) : ""}
    <form id="apf" class="form">${me.full_name ? "" : `<div class="full"><label>Full name</label><input name="name" required></div>`}
    ${m.has_cv ? `<p class="full meta">We will use your saved CV${me.cv_name ? " (" + esc(me.cv_name) + ")" : ""} and profile. Update them in Profile & CV first if needed.</p>` : `<div class="full"><label>Upload your CV (PDF or DOCX, up to 4 MB)</label><input type="file" name="cv" accept=".pdf,.docx" required></div>`}
    <p class="full meta">Your CV is read automatically and compared with the requirements. A recruiter makes every decision.</p>
    <div class="full"><button class="btn">Submit application</button></div></form>`);
  $("#apf").onsubmit = async e => {
    e.preventDefault(); const btn = e.target.querySelector("button"); btn.disabled = true;
    try {
      const f = new FormData(e.target);
      if (f.get("name")) me = (await api("/api/me", { method: "PUT", json: { full_name: f.get("name") } })).profile;
      const file = f.get("cv");
      if (file && file.size) { const fd = new FormData(); fd.append("cv", file); me = (await api("/api/cv", { method: "POST", body: fd })).profile; }
      await api("/api/applications", { method: "POST", json: { job_id: j.id } });
      toast("Application submitted. It is now under review."); track("apply_submit", { job_id: j.id }); closeSheet(); openPortal("apps");
    } catch (err) { toast(err.message); btn.disabled = false; }
  };
}

/* ---------- auth ---------- */
function openAuth(signup = false) {
  if (cfg.demo) { openSheet(`<h2>Try the demo</h2><p class="meta">Demo mode uses sample data held in memory. Choose a portal to explore.</p><div class="actions"><button class="btn" id="dApp">Applicant portal</button><button class="btn gold" id="dAdm">Recruiter portal</button></div>`); $("#dApp").onclick = () => demoLogin("demo-applicant"); $("#dAdm").onclick = () => demoLogin("demo-admin"); return; }
  openSheet(`<h2>${signup ? "Create your applicant account" : "Log in"}</h2><form id="af" class="form">
    ${signup ? `<div class="full"><label>Full name</label><input id="an" required></div>` : ""}
    <div class="full"><label>Email</label><input id="ae" type="email" required autocomplete="email"></div>
    <div class="full"><label>Password</label><input id="ap" type="password" minlength="8" required autocomplete="${signup ? "new-password" : "current-password"}"></div>
    <div class="full"><button class="btn" style="width:100%">${signup ? "Create account" : "Log in"}</button></div>
    <p class="full meta" id="am"></p><p class="full">${signup ? "Already registered?" : "New here?"} <a href="#" id="sw">${signup ? "Log in" : "Create an account"}</a></p></form>`);
  $("#sw").onclick = e => { e.preventDefault(); openAuth(!signup); };
  $("#af").onsubmit = async e => {
    e.preventDefault(); $("#am").textContent = "Please wait…";
    try {
      const email = $("#ae").value.trim(), password = $("#ap").value;
      const r = signup ? await sbc.auth.signUp({ email, password, options: { data: { full_name: $("#an").value.trim() } } }) : await sbc.auth.signInWithPassword({ email, password });
      if (r.error) throw r.error;
      if (!r.data.session) { $("#am").textContent = "Account created. Confirm your email, then log in."; return; }
      token = r.data.session.access_token; closeSheet(); await enter();
    } catch (err) { $("#am").textContent = err.message; }
  };
}
async function demoLogin(t) { token = t; sessionStorage.setItem("demo", t); closeSheet(); await enter(); }
async function enter() {
  try {
    me = (await api("/api/me")).profile; renderAcct();
    const pj = sessionStorage.getItem("pendingJob");
    if (pj) { sessionStorage.removeItem("pendingJob"); const j = allJobs.find(x => x.id === pj) || (await api("/api/jobs/" + pj)).job; openPortal(); return openApply(j); }
    openPortal();
  } catch (e) { token = null; toast(e.message); }
}
async function logout() { if (sbc) await sbc.auth.signOut(); sessionStorage.removeItem("demo"); token = null; me = null; $("#portal").classList.remove("on"); renderAcct(); }
$("#out").onclick = logout; $("#close").onclick = () => $("#portal").classList.remove("on");
$("#heroLogin").onclick = () => me ? openPortal() : openAuth(!cfg.demo);

/* ---------- portal shell ---------- */
const TABS = {
  applicant: [["jobs", "Jobs for you"], ["profile", "Profile & CV"], ["apps", "My applications"], ["notes", "Notifications"]],
  admin: [["ov", "Overview"], ["pipe", "Applications"], ["inbox", "Inbox"], ["ajobs", "Vacancies"], ["certs", "Certificates"], ["aups", "Updates"], ["team", "Team"]],
  panel: [["pipe", "Applications"]]
};
const VIEWS = { inbox: vInbox, ov: vOverview, team: vTeam, jobs: vJobs, profile: vProfile, apps: vApps, notes: vNotes, pipe: vPipe, ajobs: vAJobs, certs: vCerts, aups: vAUps, ai: vAI };
function openPortal(tab) {
  $("#portal").classList.add("on"); $("#who").textContent = me.full_name || me.email || "Account";
  const tabs = [...(TABS[me.role] || TABS.applicant), ...(!cfg.demo ? [["ai", "Barkalmo AI"]] : [])];
  $("#nav").innerHTML = tabs.map(([k, l]) => `<button data-t="${k}">${l}</button>`).join("");
  $("#nav").querySelectorAll("button").forEach(b => b.onclick = () => go(b.dataset.t));
  go(tab || tabs[0][0]);
}
async function go(t) {
  $("#nav").querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.t === t));
  view.innerHTML = `<p class="meta">Loading…</p>`;
  try { await VIEWS[t](); } catch (e) { view.innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
}

let careersAIHistory = [];
async function vAI() {
  view.innerHTML = `<section class='ai-hero'><h2>Your Barkalmo career companion</h2><p>Get thoughtful support with CV writing, interview preparation, career decisions, applications and professional development.</p></section><section class='ai-chat-shell'><div id='career-ai-log' class='ai-chat-log' aria-live='polite'></div><form id='career-ai-form' class='ai-composer'><textarea id='career-ai-input' rows='3' maxlength='8000' required placeholder='Ask a career question…'></textarea><div class='ai-composer-foot'><span class='ai-disclaimer'>Barkalmo AI can make mistakes. Never share passwords or sensitive identity details.</span><button class='ai-send' type='submit'>Send message ↗</button></div></form></section>`;
  const log=$('#career-ai-log'),form=$('#career-ai-form'),input=$('#career-ai-input');
  const add=(who,text,kind)=>{const card=document.createElement('article');card.className='ai-message '+kind;const label=document.createElement('div');label.className='ai-who';label.textContent=who;const body=document.createElement('div');body.className='ai-rich';if(kind==='assistant')body.innerHTML=aiMarkup(text);else body.textContent=text;card.append(label,body);log.appendChild(card);log.scrollTop=log.scrollHeight;};
  add('Barkalmo AI','Hello '+(me.full_name||'there')+'! I can help you prepare for your next career opportunity. What would you like to work on?','assistant');
  form.onsubmit=async e=>{e.preventDefault();const message=input.value.trim();if(!message)return;add('You',message,'user');input.value='';const send=form.querySelector('button');send.disabled=true;send.textContent='Thinking…';const wait=document.createElement('div');wait.className='ai-message assistant';wait.textContent='Barkalmo AI is preparing a response…';log.appendChild(wait);log.scrollTop=log.scrollHeight;
    try{const r=await api('/api/ai/chat',{method:'POST',json:{message,history:careersAIHistory}});const answer=String(r.text||'No response received.');careersAIHistory=[...careersAIHistory,{role:'user',content:message},{role:'assistant',content:answer}].slice(-12);wait.remove();add('Barkalmo AI',answer,'assistant');}
    catch(err){wait.remove();add('Connection notice',err.message||'The assistant is temporarily unavailable. Please try again.','assistant');}
    finally{send.disabled=false;send.textContent='Send message ↗';input.focus();}
  };
}
/* ---------- applicant views ---------- */
async function vJobs() {
  const [m, a] = await Promise.all([api("/api/matches"), api("/api/applications")]);
  const applied = new Set(a.applications.map(x => x.job_id));
  view.innerHTML = `<h2>Jobs for you</h2>${m.has_cv ? `<p class="meta">Your CV is read automatically and compared with each vacancy. Roles are ranked by how many requirements you meet.</p>` : `<div class="note">Upload your CV under Profile & CV and we will show which roles match your qualifications. You can also apply to any role directly.</div>`}
  <div class="grid">${m.jobs.map(j => `<article class="card"><div class="sp"><h3>${esc(j.title)}</h3>${j.score != null ? `<span class="badge ${j.score >= 100 ? "good" : j.score >= 60 ? "" : "warn"}">${j.score}% match</span>` : ""}</div>
    <div class="meta">${esc([j.department, j.location, j.employment_type].filter(Boolean).join(" · "))}</div><p>${esc(j.description)}</p>
    <div class="chips">${chips(j.matched, "ok")}${chips(j.missing, "no")}${j.score == null ? chips(j.qualifications, "") : ""}</div>${upskill(j)}
    <button class="btn" data-j="${esc(j.id)}" ${applied.has(j.id) ? "disabled" : ""}>${applied.has(j.id) ? "Applied" : "Apply now"}</button></article>`).join("") || `<div class="empty">No open roles right now.</div>`}</div>`;
  view.querySelectorAll("[data-j]").forEach(b => b.onclick = () => openApply(m.jobs.find(j => j.id === b.dataset.j)));
}
const SEC = { education: ["Qualification", "Institution", "Year"], experience: ["Role", "Employer", "Period"], referees: ["Name", "Contact", "Relationship"] };
const rowH = (k, v = []) => `<div class="row">${SEC[k].map((l, i) => `<input placeholder="${l}" aria-label="${l}" value="${esc(v[i])}">`).join("")}<button type="button" class="x" aria-label="Remove row">×</button></div>`;
const secH = (k, t, d) => `<fieldset><legend>${t}</legend><div class="rows" data-k="${k}">${(d && d.length ? d : [[]]).map(v => rowH(k, v)).join("")}</div><button type="button" class="btn ghost sm" data-add="${k}">Add row</button></fieldset>`;
const collect = k => [...view.querySelectorAll(`.rows[data-k=${k}] .row`)].map(r => [...r.querySelectorAll("input")].map(i => i.value.trim())).filter(r => r.some(Boolean));
const CERT = { verified: "Verified. You qualify directly for interviews and still go through the process.", pending: "Received. We are verifying it.", rejected: "Could not be verified. Check the number and upload again." };
async function vProfile() {
  const p = (await api("/api/me")).profile; me = p;
  view.innerHTML = `<h2>Profile & CV</h2><form id="pf" class="panel"><div class="form">
    <div><label>Full name</label><input name="full_name" value="${esc(p.full_name)}" required></div><div><label>Phone (used for SMS updates)</label><input name="phone" value="${esc(p.phone)}" placeholder="0712 345 678"></div>
    <div><label>County</label><input name="county" value="${esc(p.county)}"></div><div><label>Email</label><input value="${esc(p.email)}" disabled></div></div><br>
    ${secH("education", "Academic qualifications", p.education)}${secH("experience", "Work experience", p.experience)}${secH("referees", "Referees", p.referees)}
    <label>Recommendations and achievements</label><textarea name="recommendations">${esc(p.recommendations)}</textarea><br><br>
    <label>CV (PDF or DOCX, up to 4 MB). It is read automatically to match you to vacancies.</label><input type="file" id="cvf" accept=".pdf,.docx"><p class="meta">${p.has_cv ? "Saved CV: " + esc(p.cv_name) + ". Upload a new file to replace it." : "No CV yet. Use a text-based file, not a scan."}</p>
    <button class="btn">Save profile</button></form>
  <form id="cf" class="panel"><h3>Barkalmo certificate</h3><p class="meta">Completed a Barkalmo course? Add your certificate number and upload the certificate. A verified Barkalmo certificate qualifies you directly for an interview. You still go through the recruitment process.</p>
    ${p.cert_status ? `<div class="callout"><b>${esc(p.cert_no)}${p.cert_course ? " · " + esc(p.cert_course) : ""}</b><br>${CERT[p.cert_status]}</div>` : ""}
    <div class="form"><div><label>Certificate number</label><input name="cert_no" placeholder="BRK-2026-0000" required></div><div><label>Certificate file</label><input type="file" name="cert" accept=".pdf,.docx,.png,.jpg,.jpeg" required></div></div><br><button class="btn">Submit certificate</button></form>`;
  view.onclick = e => {
    const add = e.target.closest("[data-add]"), x = e.target.closest(".x");
    if (add) view.querySelector(`.rows[data-k=${add.dataset.add}]`).insertAdjacentHTML("beforeend", rowH(add.dataset.add));
    if (x && view.contains(x)) x.closest(".row").remove();
  };
  $("#pf").onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target), btn = e.target.querySelector(".btn:last-child"); btn.disabled = true;
    try {
      await api("/api/me", { method: "PUT", json: { full_name: f.get("full_name"), phone: f.get("phone"), county: f.get("county"), recommendations: f.get("recommendations"), education: collect("education"), experience: collect("experience"), referees: collect("referees") } });
      const file = $("#cvf").files[0];
      if (file) { const fd = new FormData(); fd.append("cv", file); await api("/api/cv", { method: "POST", body: fd }); }
      toast("Profile saved."); go("profile");
    } catch (err) { toast(err.message); btn.disabled = false; }
  };
  $("#cf").onsubmit = async e => {
    e.preventDefault(); const btn = e.target.querySelector(".btn"); btn.disabled = true;
    try { const r = await api("/api/certificate", { method: "POST", body: new FormData(e.target) }); toast(r.cert_status === "verified" ? "Certificate verified." : "Certificate received."); go("profile"); }
    catch (err) { toast(err.message); btn.disabled = false; }
  };
}
async function vApps() {
  const a = (await api("/api/applications")).applications;
  view.innerHTML = `<h2>My applications</h2>${a.map(x => `<div class="panel"><div class="sp"><h3>${esc(x.job_title)}</h3>${status(x.status)}</div>
    <p class="meta">Applied ${fmt(x.created_at)}${x.match_score != null ? " · CV match " + x.match_score + "%" : ""}${x.certified ? " · Barkalmo certified" : ""}</p>
    ${x.status === "interview" ? `<div class="note"><b>${x.interview_type === "online" ? "Online" : "Physical"} interview</b> on ${fmt(x.interview_at)}<br>${x.interview_type === "online" ? "Meeting link: " + esc(x.interview_url) : "Location: " + esc(x.interview_location)}${x.interview_note ? "<br>Requirements: " + esc(x.interview_note) : ""}</div>` : ""}
    ${x.status === "rejected" ? `<div class="callout">Build the skills for next time with a Barkalmo course and certificate: <a href="${esc(cfg.courses_url)}" target="_blank" rel="noopener">barkalmo.co.ke</a></div>` : ""}
    <b class="meta">Progress</b>${timeline(x.history)}</div>`).join("") || `<div class="empty">You have not applied yet. Open Jobs for you to find a role.</div>`}`;
}
async function vNotes() {
  const n = (await api("/api/notifications")).notifications;
  view.innerHTML = `<h2>Notifications</h2>${n.map(x => `<div class="panel ${x.read ? "" : "unread"}"><div class="sp"><h3>${esc(x.subject)}</h3><span class="meta">${fmt(x.created_at)}</span></div><p>${esc(x.message)}</p>
    <span class="meta">Email: ${esc(x.channels?.email || "n/a")} · SMS: ${esc(x.channels?.sms || "n/a")} · Portal: sent</span></div>`).join("") || `<div class="empty">No notifications yet. Updates on your applications appear here.</div>`}`;
  api("/api/notifications/read", { method: "POST" }).catch(() => { });
}

/* ---------- staff views ---------- */
let jobFilter = "all", stageFilter = "all";
const flags = a => `${a.certified ? '<span class="badge good">Barkalmo certified</span> ' : ""}${a.auto_flag === "proposed" ? '<span class="badge good">Proposed</span> ' : a.auto_flag === "shortlist" ? '<span class="badge">Recommended</span> ' : a.auto_flag === "low" ? '<span class="badge bad">Below 50%</span> ' : ""}${a.ai_level === "high" ? '<span class="badge warn">AI signal: high</span>' : a.ai_level === "medium" ? '<span class="badge warn">AI signal: medium</span>' : ""}`;
async function vPipe() {
  const [{ applications: all }, { jobs }] = await Promise.all([api("/api/admin/applications"), api("/api/admin/jobs")]);
  let apps = all.filter(a => jobFilter === "all" || a.job_id === jobFilter);
  const list = apps.filter(a => stageFilter === "all" || a.stage === stageFilter).sort((x, y) => jobFilter === "all" ? 0 : (x.auto_rank ?? 99) - (y.auto_rank ?? 99));
  const T = [["all", "All"], ["screening", "Screening"], ["selection", "Selection"], ["final", "Final decision"]], job = jobs.find(j => j.id === jobFilter);
  const proposed = apps.find(a => a.auto_flag === "proposed"), rec = apps.filter(a => ["proposed", "shortlist"].includes(a.auto_flag));
  view.innerHTML = `<h2>Applications</h2><div class="sp" style="align-items:center"><select id="jf" style="max-width:320px"><option value="all">All vacancies</option>${jobs.map(j => `<option value="${esc(j.id)}" ${j.id === jobFilter ? "selected" : ""}>${esc(j.title)} (${esc(j.status)})</option>`).join("")}</select></div><br>
  ${job ? `<div class="panel"><h3>Automatic review</h3><p class="meta">Every application is reviewed on arrival. Applicants are ranked by CV match, with Barkalmo-certified applicants always recommended. Target shortlist: ${job.shortlist_count}. Recruiters and the panel make every final decision.</p>
    <p>${proposed ? `<b>Proposed for the role:</b> ${esc(proposed.name || proposed.email)} (${proposed.match_score ?? "n/a"}% match${proposed.certified ? ", Barkalmo certified" : ""})` : "No applicant meets the bar for a proposal yet."} · <b>${rec.length}</b> recommended for interview</p>
    <div class="actions" style="margin:0"><button class="btn sm" id="shl" ${rec.length ? "" : "disabled"}>Shortlist recommended</button><button class="btn ghost sm" id="rer">Re-run review</button></div></div>` : ""}
  <div class="tabs">${T.map(([k, l]) => `<button data-s="${k}" class="${stageFilter === k ? "on" : ""}">${l} (${apps.filter(a => k === "all" || a.stage === k).length})</button>`).join("")}</div>
  <div class="panel" style="overflow:auto"><table><thead><tr>${job ? "<th>#</th>" : ""}<th>Applicant</th><th>Role</th><th>CV match</th><th>Status</th><th></th></tr></thead><tbody>${list.map(a => `<tr>${job ? `<td>${a.auto_rank ?? ""}</td>` : ""}<td><b>${esc(a.name || a.email)}</b><div class="meta">${esc(a.county || "")}</div><div>${flags(a)}</div></td><td>${esc(a.job_title)}</td><td>${a.match_score != null ? a.match_score + "%" : "n/a"}</td><td>${status(a.status)}</td><td><button class="btn sm" data-r="${esc(a.id)}">Review</button></td></tr>`).join("") || `<tr><td colspan="6" class="meta">No applications here yet.</td></tr>`}</tbody></table></div>`;
  $("#jf").onchange = e => { jobFilter = e.target.value; vPipe(); };
  view.querySelectorAll("[data-s]").forEach(b => b.onclick = () => { stageFilter = b.dataset.s; vPipe(); });
  view.querySelectorAll("[data-r]").forEach(b => b.onclick = () => review(all.find(a => a.id === b.dataset.r)));
  if (job) {
    $("#rer").onclick = async () => { try { await api(`/api/admin/jobs/${job.id}/auto-review`, { method: "POST" }); toast("Review updated."); vPipe(); } catch (e) { toast(e.message); } };
    $("#shl").onclick = async () => { try { const r = await api(`/api/admin/jobs/${job.id}/shortlist`, { method: "POST" }); toast(`${r.shortlisted} applicant(s) shortlisted and notified.`); vPipe(); } catch (e) { toast(e.message); } };
  }
}
function review(a) {
  const admin = me.role === "admin", v = a.votes;
  openSheet(`<h2>${esc(a.name || a.email)}</h2><p class="meta">${esc(a.job_title)} · ${esc(a.email || "")} · ${esc(a.phone || "")} · ${esc(a.county || "")}</p><div>${flags(a)}</div>
  <p><b>CV match: ${a.match_score != null ? a.match_score + "%" : "n/a"}</b></p><div class="chips">${chips(a.matched, "ok")}${chips(a.missing, "no")}</div>
  ${a.ai_level && a.ai_level !== "unknown" ? `<div class="callout"><b>AI-writing signal: ${esc(a.ai_level)}${a.ai_score != null ? " (" + a.ai_score + "/100)" : ""}.</b> ${esc((a.ai_reasons || []).join(" "))}<br><span class="meta">This is a heuristic and can be wrong, especially for non-native English writers. Use it to ask questions at interview, not to reject.</span></div>` : ""}
  ${a.cert_status ? `<div class="callout"><b>Barkalmo certificate ${esc(a.cert_no)}${a.cert_course ? " · " + esc(a.cert_course) : ""}: ${esc(a.cert_status)}.</b> <button class="btn ghost sm" id="cf">Open file</button>${admin && a.cert_status === "pending" ? ` <button class="btn sm" id="cv1">Mark verified</button> <button class="btn ghost sm" id="cv0">Reject</button>` : ""}</div>` : ""}
  <h3 style="margin-top:14px">Education</h3><ul>${rowsTxt(a.education)}</ul><h3>Experience</h3><ul>${rowsTxt(a.experience)}</ul><h3>Referees</h3><ul>${rowsTxt(a.referees)}</ul>
  <h3>Recommendations</h3><p>${esc(a.recommendations) || "<span class='meta'>None</span>"}</p><button class="btn ghost sm" id="cv">Open CV</button>
  <h3 style="margin-top:18px">Panel votes</h3><p class="meta">${v.approve} approve · ${v.decline} decline · ${v.reserve} reserve. Acceptance needs ${a.panel_threshold} approval${a.panel_threshold > 1 ? "s" : ""}.</p>
  <div class="vote"><button class="btn ghost sm" data-v="approve">Approve</button><button class="btn ghost sm" data-v="decline">Decline</button><button class="btn ghost sm" data-v="reserve">Reserve</button></div>
  <h3>History</h3>${timeline(a.history)}
  ${admin ? `<hr style="border:0;border-top:1px solid var(--line);margin:16px 0"><form id="rf" class="form"><div><label>Update stage</label><select name="status">${Object.entries(LABEL).filter(([k]) => k !== "submitted").map(([k, l]) => `<option value="${k}" ${a.status === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
  <div id="iv" class="full form" style="display:none;padding:0"><div><label>Interview type</label><select name="interview_type"><option value="online">Online</option><option value="physical">Physical</option></select></div>
  <div><label>Date and time</label><input type="datetime-local" name="interview_at"></div><div class="full"><label id="ivl">Meeting link</label><input name="where" placeholder="https://meet.google.com/…"></div>
  <div class="full"><label>Short note on requirements (what to bring or prepare)</label><textarea name="interview_note" placeholder="Bring your ID, original certificates and a laptop."></textarea></div></div>
  <div class="full"><label>Message to applicant (shown in their portal, email and SMS)</label><textarea name="message"></textarea></div>
  <div class="full"><label>Internal notes (staff only)</label><textarea name="notes">${esc(a.notes)}</textarea></div><div class="full actions" style="margin:0"><button class="btn">Save and notify applicant</button><button type="button" class="btn ghost" id="delApp">Delete application</button></div></form>` : ""}`);
  $("#cv").onclick = async () => { try { const r = await api("/api/admin/cv/" + a.id); r.url ? window.open(r.url, "_blank", "noopener") : alert(r.text); } catch (e) { toast(e.message); } };
  if ($("#cf")) $("#cf").onclick = async () => { try { const r = await api("/api/admin/cert/" + a.applicant_id); r.url ? window.open(r.url, "_blank", "noopener") : alert(r.text); } catch (e) { toast(e.message); } };
  for (const [id, st] of [["cv1", "verified"], ["cv0", "rejected"]]) if ($("#" + id)) $("#" + id).onclick = async () => { try { await api("/api/admin/cert/" + a.applicant_id, { method: "PATCH", json: { status: st } }); toast("Certificate " + st + "."); closeSheet(); vPipe(); } catch (e) { toast(e.message); } };
  sheet.querySelectorAll("[data-v]").forEach(b => b.onclick = async () => { try { await api(`/api/admin/applications/${a.id}/vote`, { method: "POST", json: { vote: b.dataset.v } }); toast("Vote recorded."); closeSheet(); vPipe(); } catch (e) { toast(e.message); } });
  if (admin) {
    const f = $("#rf"), sync = () => { $("#iv").style.display = f.status.value === "interview" ? "grid" : "none"; $("#ivl").textContent = f.interview_type.value === "online" ? "Meeting link" : "Interview location"; f.where.placeholder = f.interview_type.value === "online" ? "https://meet.google.com/…" : "Venue, building and floor"; };
    f.status.onchange = f.interview_type.onchange = sync; sync();
    $("#delApp").onclick = async () => { if (!confirm("Delete this application permanently? To pause it instead, set the stage to Suspended.")) return; try { await api("/api/admin/applications/" + a.id, { method: "DELETE" }); toast("Application deleted."); closeSheet(); vPipe(); } catch (e) { toast(e.message); } };
    f.onsubmit = async e => {
      e.preventDefault();
      const b = { status: f.status.value, message: f.message.value, notes: f.notes.value };
      if (b.status === "interview") { b.interview_type = f.interview_type.value; b.interview_at = f.interview_at.value ? new Date(f.interview_at.value).toISOString() : ""; b[b.interview_type === "online" ? "interview_url" : "interview_location"] = f.where.value; b.interview_note = f.interview_note.value; }
      try { await api("/api/admin/applications/" + a.id, { method: "PATCH", json: b }); toast("Saved. The applicant has been notified."); closeSheet(); vPipe(); } catch (err) { toast(err.message); }
    };
  }
}
let editing = null;
async function vAJobs() {
  const jobs = (await api("/api/admin/jobs")).jobs, e0 = jobs.find(j => j.id === editing) || {};
  const v = (k, d = "") => esc(e0[k] ?? d);
  view.innerHTML = `<h2>Vacancies</h2><form id="jf" class="panel form"><h3 class="full">${editing ? "Edit vacancy" : "Post a vacancy"}</h3><div><label>Job title</label><input name="title" value="${v("title")}" required></div><div><label>Department</label><input name="department" value="${v("department")}"></div>
  <div><label>Location</label><input name="location" value="${v("location", "Nairobi, Kenya")}"></div><div><label>Employment type</label><select name="employment_type">${["Full-time", "Part-time", "Contract", "Internship"].map(o => `<option ${e0.employment_type === o ? "selected" : ""}>${o}</option>`).join("")}</select></div>
  <div><label>Application deadline</label><input type="date" name="deadline" value="${v("deadline")}"></div><div><label>Status</label><select name="status">${[["published", "Published"], ["draft", "Draft"], ["closed", "Closed"]].map(([k, l]) => `<option value="${k}" ${(e0.status || "published") === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
  <div><label>Applicants to shortlist for interview</label><input type="number" name="shortlist_count" min="1" value="${v("shortlist_count", 5)}"></div><div><label>Panel approvals needed to accept</label><input type="number" name="panel_threshold" min="1" value="${v("panel_threshold", 1)}"></div>
  <div class="full"><label>Description</label><textarea name="description" required>${v("description")}</textarea></div>
  <div class="full"><label>Qualifications (one per line). CVs are matched against these automatically. Changing them re-scores existing applications.</label><textarea name="quals">${esc((e0.qualifications || []).join("\n"))}</textarea></div>
  <div class="full actions" style="margin:0"><button class="btn">${editing ? "Save changes" : "Post vacancy"}</button>${editing ? '<button type="button" class="btn ghost" id="cancel">Cancel</button>' : ""}</div></form>
  ${jobs.map(j => `<div class="panel sp"><div><h3>${esc(j.title)}</h3><span class="meta">${esc(j.department || "")} · ${esc(j.status)} · shortlist ${j.shortlist_count}</span></div>
    <div class="actions" style="margin:0"><button class="btn ghost sm" data-e="${esc(j.id)}">Edit</button><button class="btn ghost sm" data-c="${esc(j.id)}">Copy apply link</button><button class="btn ghost sm" data-id="${esc(j.id)}" data-n="${j.status === "published" ? "closed" : "published"}">${j.status === "published" ? "Close" : "Publish"}</button><button class="btn ghost sm" data-d="${esc(j.id)}">Delete</button></div></div>`).join("")}`;
  $("#jf").onsubmit = async e => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); f.qualifications = f.quals.split("\n").map(s => s.trim()).filter(Boolean);
    try { await api(editing ? "/api/admin/jobs/" + editing : "/api/admin/jobs", { method: editing ? "PUT" : "POST", json: f }); toast(editing ? "Vacancy updated." : "Vacancy posted."); editing = null; loadPublic(); vAJobs(); } catch (err) { toast(err.message); }
  };
  if ($("#cancel")) $("#cancel").onclick = () => { editing = null; vAJobs(); };
  view.querySelectorAll("[data-e]").forEach(b => b.onclick = () => { editing = b.dataset.e; vAJobs(); scrollTo(0, 0); });
  view.querySelectorAll("[data-c]").forEach(b => b.onclick = () => copyLink(b.dataset.c));
  view.querySelectorAll("[data-id]").forEach(b => b.onclick = async () => { try { await api("/api/admin/jobs/" + b.dataset.id, { method: "PATCH", json: { status: b.dataset.n } }); loadPublic(); vAJobs(); } catch (e) { toast(e.message); } });
  view.querySelectorAll("[data-d]").forEach(b => b.onclick = async () => { if (!confirm("Delete this vacancy and all its applications? This cannot be undone. To keep the records, use Close instead.")) return; try { await api("/api/admin/jobs/" + b.dataset.d, { method: "DELETE" }); toast("Vacancy deleted."); loadPublic(); vAJobs(); } catch (e) { toast(e.message); } });
}
async function vCerts() {
  const c = (await api("/api/admin/certs")).certs;
  view.innerHTML = `<h2>Barkalmo certificates</h2><p class="meta">Register every certificate Barkalmo issues. When an applicant enters a matching number and name, the certificate is verified automatically and they qualify directly for an interview.</p>
  <form id="cf" class="panel form"><div><label>Certificate number</label><input name="cert_no" placeholder="BRK-2026-0000" required></div><div><label>Holder's full name</label><input name="holder_name" required></div>
  <div><label>Course</label><input name="course"></div><div><label>Issued on</label><input type="date" name="issued_on"></div><div class="full"><button class="btn">Register certificate</button></div></form>
  <div class="panel" style="overflow:auto"><table><thead><tr><th>Number</th><th>Holder</th><th>Course</th><th>Issued</th></tr></thead><tbody>${c.map(x => `<tr><td>${esc(x.cert_no)}</td><td>${esc(x.holder_name)}</td><td>${esc(x.course)}</td><td>${esc(x.issued_on || "")}</td></tr>`).join("") || `<tr><td colspan="4" class="meta">No certificates registered yet.</td></tr>`}</tbody></table></div>`;
  $("#cf").onsubmit = async e => { e.preventDefault(); try { await api("/api/admin/certs", { method: "POST", json: Object.fromEntries(new FormData(e.target)) }); toast("Certificate registered."); vCerts(); } catch (err) { toast(err.message); } };
}
async function vAUps() {
  const u = (await api("/api/admin/updates")).updates;
  view.innerHTML = `<h2>Updates</h2><form id="uf" class="panel"><label>Title</label><input name="title" required><br><br><label>Message (shown on the public page)</label><textarea name="body" required></textarea><br><button class="btn">Publish update</button></form>
  ${u.map(x => `<div class="panel"><div class="sp"><h3>${esc(x.title)}</h3><span class="badge ${x.published ? "good" : ""}">${x.published ? "Published" : "Hidden"}</span></div><p>${esc(x.body)}</p><span class="meta">${fmt(x.created_at)}</span>
    <div class="actions" style="margin:10px 0 0"><button class="btn ghost sm" data-t="${esc(x.id)}" data-p="${x.published ? 0 : 1}">${x.published ? "Hide" : "Show"}</button><button class="btn ghost sm" data-x="${esc(x.id)}">Delete</button></div></div>`).join("")}`;
  $("#uf").onsubmit = async e => { e.preventDefault(); try { await api("/api/admin/updates", { method: "POST", json: Object.fromEntries(new FormData(e.target)) }); toast("Update published."); loadPublic(); vAUps(); } catch (err) { toast(err.message); } };
  view.querySelectorAll("[data-t]").forEach(b => b.onclick = async () => { try { await api("/api/admin/updates/" + b.dataset.t, { method: "PATCH", json: { published: b.dataset.p === "1" } }); loadPublic(); vAUps(); } catch (e) { toast(e.message); } });
  view.querySelectorAll("[data-x]").forEach(b => b.onclick = async () => { if (!confirm("Delete this update?")) return; try { await api("/api/admin/updates/" + b.dataset.x, { method: "DELETE" }); loadPublic(); vAUps(); } catch (e) { toast(e.message); } });
}
async function vOverview() {
  const [{ applications: a }, { jobs }] = await Promise.all([api("/api/admin/applications"), api("/api/admin/jobs")]);
  const n = s => a.filter(x => x.status === s).length, upcoming = a.filter(x => x.status === "interview" && x.interview_at && new Date(x.interview_at) > Date.now()).sort((x, y) => new Date(x.interview_at) - new Date(y.interview_at)).slice(0, 6);
  const S = [["Open vacancies", jobs.filter(j => j.status === "published").length], ["Applications", a.length], ["Under review", n("under_review")], ["Shortlisted", n("shortlisted")], ["Interviews called", n("interview")], ["Accepted", n("accepted")], ["Barkalmo certified", a.filter(x => x.certified).length], ["Pending certificates", a.filter(x => x.cert_status === "pending").length]];
  view.innerHTML = `<h2>Overview</h2><div class="stats">${S.map(([l, v]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join("")}</div>
  <div class="panel"><h3>Upcoming interviews</h3>${upcoming.map(x => `<p><b>${esc(x.name || x.email)}</b> · ${esc(x.job_title)}<br><span class="meta">${fmt(x.interview_at)} · ${x.interview_type === "online" ? "Online" : "Physical: " + esc(x.interview_location)}</span></p>`).join("") || `<p class="meta">No interviews scheduled.</p>`}</div>
  <div class="panel"><h3>Needs attention</h3><p>${n("under_review")} application${n("under_review") === 1 ? "" : "s"} waiting for a decision. ${a.filter(x => x.cert_status === "pending").length} certificate${a.filter(x => x.cert_status === "pending").length === 1 ? "" : "s"} to verify.</p></div>`;
}
async function vInbox() {
  const m = (await api("/api/admin/messages")).messages;
  view.innerHTML = `<h2>Inbox</h2><p class="meta">Replies from applicants arrive here through Resend. Replies you send go out from your Barkalmo careers address.</p>
  ${m.map(x => `<div class="panel ${x.read ? "" : "unread"}"><div class="sp"><h3>${esc(x.subject || "(no subject)")}</h3><span class="meta">${fmt(x.created_at)}</span></div>
    <p class="meta">${esc(x.from_name || "")} &lt;${esc(x.from_email)}&gt;${x.applicant_id ? " · applicant" : ""}${x.replied_at ? " · replied" : ""}</p><p>${esc(String(x.body || "").slice(0, 280))}</p>
    <button class="btn sm" data-m="${esc(x.id)}">Open and reply</button></div>`).join("") || `<div class="empty">No messages yet. Replies to your emails will show up here once the Resend webhook is connected.</div>`}`;
  view.querySelectorAll("[data-m]").forEach(b => b.onclick = () => {
    const x = m.find(i => i.id === b.dataset.m);
    openSheet(`<h2>${esc(x.subject || "(no subject)")}</h2><p class="meta">From ${esc(x.from_name || "")} &lt;${esc(x.from_email)}&gt; · ${fmt(x.created_at)}</p><p style="white-space:pre-wrap">${esc(x.body)}</p>
      <form id="rp"><label>Your reply</label><textarea name="text" required></textarea><br><br><button class="btn">Send reply</button></form>`);
    if (!x.read) api("/api/admin/messages/" + x.id, { method: "PATCH", json: { read: true } }).catch(() => { });
    $("#rp").onsubmit = async e => { e.preventDefault(); try { await api(`/api/admin/messages/${x.id}/reply`, { method: "POST", json: { text: e.target.text.value } }); toast("Reply sent."); closeSheet(); vInbox(); } catch (err) { toast(err.message); } };
  });
}
async function vTeam() {
  const t = (await api("/api/admin/staff")).staff;
  view.innerHTML = `<h2>Team</h2><p class="meta">Recruiter admins have full control. Panel members can view applications and vote. The owner admin is set in the Netlify environment variables (ADMIN_EMAIL and ADMIN_PASSWORD).</p>
  <form id="tf" class="panel form"><div><label>Email</label><input type="email" name="email" required></div><div><label>Full name</label><input name="full_name"></div>
  <div><label>Role</label><select name="role"><option value="admin">Recruiter admin</option><option value="panel">Panel member</option></select></div><div><label>Temporary password (new accounts, 10+ characters)</label><input type="password" name="password" minlength="10" autocomplete="new-password"></div>
  <div class="full"><button class="btn">Add team member</button></div></form>
  <div class="panel" style="overflow:auto"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th></th></tr></thead><tbody>${t.map(x => `<tr><td>${esc(x.full_name || "")}${x.owner ? ' <span class="badge good">Owner</span>' : ""}</td><td>${esc(x.email)}</td><td>${x.role === "admin" ? "Recruiter admin" : "Panel member"}</td>
    <td>${x.owner || x.id === me.id ? "" : `<button class="btn ghost sm" data-r="${esc(x.id)}" data-to="${x.role === "admin" ? "panel" : "admin"}">Make ${x.role === "admin" ? "panel" : "admin"}</button> <button class="btn ghost sm" data-r="${esc(x.id)}" data-to="applicant">Remove access</button>`}</td></tr>`).join("")}</tbody></table></div>`;
  $("#tf").onsubmit = async e => { e.preventDefault(); try { await api("/api/admin/staff", { method: "POST", json: Object.fromEntries(new FormData(e.target)) }); toast("Team member added."); vTeam(); } catch (err) { toast(err.message); } };
  view.querySelectorAll("[data-r]").forEach(b => b.onclick = async () => { try { await api("/api/admin/staff/" + b.dataset.r, { method: "PATCH", json: { role: b.dataset.to } }); toast("Role updated."); vTeam(); } catch (e) { toast(e.message); } });
}

/* ---------- start ---------- */
(async () => {
  $("#yr").textContent = new Date().getFullYear();
  cfg = await api("/api/config");
  if (!cfg.demo) { sbc = supabase.createClient(cfg.url, cfg.anon); const s = (await sbc.auth.getSession()).data.session; if (s) token = s.access_token; }
  else token = sessionStorage.getItem("demo");
  if (token) try { me = (await api("/api/me")).profile; } catch { token = null; }
  if (location.search.includes("unsubscribed=1")) toast("You have been unsubscribed from job alerts.");
  renderAcct(); await loadPublic();
  const m = location.pathname.match(/^\/jobs\/([\w-]+)/);
  if (m) try { openJob((await api("/api/jobs/" + m[1])).job); } catch { toast("This vacancy was not found."); }
})();
