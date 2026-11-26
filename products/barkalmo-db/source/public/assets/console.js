// SQL console (scripts, history, saved queries), AI assistant panel and project health card for the developer portal.
import { h, clear, fmtTime, fmtBytes, fmtNum, table, badge, toast, renderResult } from "/assets/ui.js";

const QUICK = [
  ["Diagnose my project", "Something may be wrong with my project. Check its health and recent API errors, tell me what is wrong, the most likely root cause, and exactly how to fix it."],
  ["Explain my SQL", "Explain what the SQL in my editor does, step by step, and point out any problems:\n\n```sql\n{SQL}\n```"],
  ["Fix / optimize my SQL", "Fix or improve this SQL for the Barkalmo dialect (check it with a read query if useful) and tell me what you changed:\n\n```sql\n{SQL}\n```"],
  ["Convert from MySQL/Postgres", "Convert this SQL from standard SQL to the Barkalmo dialect. Say what is not supported and what to do instead:\n\n```sql\n{SQL}\n```"],
  ["Suggest indexes", "Look at my collections and recent statements and suggest which indexes I should create, with the exact CREATE INDEX statements and why."]
];

export function createConsole({ api, can, guard }) {
  function safeAIHtml(value) {
    let s=String(value??'').replace(/\r\n?/g,'\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'');
    if(!s.includes('\n'))s=s.replace(/\\n/g,'\n').replace(/\\t/g,'\t');
    s=s.replace(/\\u([0-9a-f]{4})/gi,(_,x)=>String.fromCharCode(parseInt(x,16)));
    s=s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\"/g,'&quot;').replace(/'/g,'&#39;');
    const blocks=[];s=s.replace(/```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g,(_,lang,v)=>{blocks.push('<pre class=\"db-ai-code\"><code>'+v.trim()+'</code></pre>');return 'DBAICODE'+(blocks.length-1)+'END';});
    const fmt=x=>x.replace(/\x60([^\x60]+)\x60/g,'<code>$1</code>').replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>').replace(/__([^_]+)__/g,'<strong>$1</strong>');
    return s.split(/\n{2,}/).map(p=>{const m=/^DBAICODE(\d+)END$/.exec(p.trim());if(m)return blocks[+m[1]];const a=p.split('\n');if(a.every(x=>/^\s*[-*•]\s+/.test(x)))return '<ul>'+a.map(x=>'<li>'+fmt(x.replace(/^\s*[-*•]\s+/,''))+'</li>').join('')+'</ul>';if(a.every(x=>/^\s*\d+[.)]\s+/.test(x)))return '<ol>'+a.map(x=>'<li>'+fmt(x.replace(/^\s*\d+[.)]\s+/,''))+'</li>').join('')+'</ol>';if(/^#{1,3}\s/.test(a[0])){const n=a[0].match(/^#+/)[0].length;return '<h'+(n+2)+'>'+fmt(a.shift().replace(/^#{1,3}\s*/,''))+'</h'+(n+2)+'><p>'+a.map(fmt).join('<br>')+'</p>';}return '<p>'+a.map(fmt).join('<br>')+'</p>';}).join('');
  }
  /** Splits assistant text on ```fences``` so SQL gets "use in editor" / "run" buttons. */
  function rich(text, editor, run) {
    const out = []; const re = /```(\w*)\n?([\s\S]*?)```/g; let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) out.push(h("div", {}, text.slice(last, m.index).trim()));
      const code = m[2].trim();
      out.push(h("pre", { class: "sql" }, code));
      if (/^(sql|)$/i.test(m[1])) out.push(h("div", { class: "codebar" },
        h("button", { class: "btn sm sec", onclick: () => { editor.value = code; editor.dispatchEvent(new Event("input")); toast("Copied into the editor"); } }, "Use in editor"),
        h("button", { class: "btn sm sec", onclick: () => { editor.value = code; editor.dispatchEvent(new Event("input")); run(); } }, "Run it")));
      last = m.index + m[0].length;
    }
    if (last < text.length) out.push(h("div", {}, text.slice(last).trim()));
    return out;
  }

  function renderScript(out, r, askFix) {
    clear(out);
    out.append(h("p", { class: "muted" }, `${r.statements} statement(s): ${r.executed} ran, ${r.failed} failed${r.stopped ? " (stopped at the first error)" : ""} · ${r.elapsedMs} ms`));
    for (const x of r.results) {
      const box = h("div", {}, h("h3", {}, `#${x.index + 1} ${x.skipped ? "skipped" : x.ok ? "✔" : "✘"}  ${x.sql.replace(/\s+/g, " ").slice(0, 90)}`));
      if (x.skipped) box.append(h("p", { class: "muted" }, "Not run because an earlier statement failed."));
      else if (x.ok) { const d = h("div"); renderResult(d, x.result); box.append(d); }
      else box.append(h("div", { class: "note bad" }, `${x.error.code}: ${x.error.message}`), h("button", { class: "btn sm sec", onclick: () => askFix(x.sql, x.error.message) }, "Ask the AI to fix this"));
      out.append(box);
    }
  }

  function consoleCard(p, askRef) {
    const sqlKey = `bdb_portal_sql_${p.id}`;
    const editor = h("textarea", { spellcheck: "false", class: "editor", "aria-label": "SQL editor" }, sessionStorage.getItem(sqlKey) || "SHOW COLLECTIONS;");
    editor.addEventListener("input", () => sessionStorage.setItem(sqlKey, editor.value));
    const out = h("div"), cont = h("input", { type: "checkbox" });
    const histSel = h("select", {}, h("option", { value: "" }, "History…")), savedSel = h("select", {}, h("option", { value: "" }, "Saved queries…"));
    let saved = [];
    const refresh = async () => {
      try {
        const [hs, ss] = await Promise.all([api.call("GET", `/account/projects/${p.id}/sql/history?limit=30`), api.call("GET", `/account/projects/${p.id}/sql/saved`)]);
        clear(histSel).append(h("option", { value: "" }, "History…"), ...hs.history.map(x => h("option", { value: x.sql }, `${x.ok ? "✔" : "✘"} ${x.source === "ai" ? "[AI] " : ""}${x.sql.replace(/\s+/g, " ").slice(0, 60)}`)));
        saved = ss.saved; clear(savedSel).append(h("option", { value: "" }, "Saved queries…"), ...saved.map(x => h("option", { value: x.id }, x.name)));
      } catch { /* optional */ }
    };
    const selected = () => (editor.selectionEnd > editor.selectionStart ? editor.value.slice(editor.selectionStart, editor.selectionEnd) : editor.value);
    const run = guard(async () => {
      const sql = selected(); clear(out).append(h("p", { class: "muted" }, "Running…"));
      try { renderScript(out, await api.call("POST", `/account/projects/${p.id}/script`, { sql, continueOnError: cont.checked }), (s, e) => askRef.fix?.(s, e)); }
      catch (e) { clear(out).append(h("div", { class: "note bad" }, e.message), h("button", { class: "btn sm sec", onclick: () => askRef.fix?.(sql, e.message) }, "Ask the AI to fix this")); }
      refresh();
    });
    histSel.addEventListener("change", () => { if (histSel.value) { editor.value = histSel.value; editor.dispatchEvent(new Event("input")); } histSel.value = ""; });
    savedSel.addEventListener("change", () => { const q = saved.find(x => x.id === savedSel.value); if (q) { editor.value = q.sql; editor.dispatchEvent(new Event("input")); } });
    editor.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); run(); } });
    refresh();
    const left = h("div", { class: "card" }, h("h2", {}, "SQL console"),
      h("p", { class: "muted" }, can("developer") ? "Run one statement or a whole script (separate statements with ;). Select text to run only the selection. Scripts are not atomic: each statement is its own transaction." : "Your role is read-only (SELECT, SHOW, EXPLAIN)."),
      editor,
      h("div", { class: "toolbar" }, h("button", { class: "btn", onclick: run }, "Run (Ctrl+Enter)"), h("label", { class: "row" }, cont, " continue after errors"), histSel, savedSel,
        h("button", { class: "btn sm sec", onclick: guard(async () => { const name = prompt("Name for this query:"); if (!name) return; await api.call("POST", `/account/projects/${p.id}/sql/saved`, { name, sql: editor.value }); toast("Saved"); refresh(); }) }, "Save"),
        h("button", { class: "btn sm sec", onclick: guard(async () => { const q = saved.find(x => x.id === savedSel.value); if (!q || !confirm(`Delete saved query "${q.name}"?`)) return; await api.call("DELETE", `/account/projects/${p.id}/sql/saved/${q.id}`); refresh(); }) }, "Delete saved")),
      out);
    return h("div", {}, h("div", { class: "split" }, left, aiPanel(p, editor, run, askRef)), sharedAIPanel(p));
  }

  function aiPanel(p, editor, run, askRef) {
    const box = h("div", { class: "card" });
    let status = null, chat = { display: [], pending: [], permission: null }, sharedHistory = [], busy = false, showSettings = false, showAttach = false;
    const attach = h("textarea", { placeholder: "Paste application logs, error messages or code here (do not paste passwords or API keys)", spellcheck: "false" });
    const input = h("textarea", { placeholder: "Ask anything: debug an error, write a query, explain results, find why your app fails…" });
    input.addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); send(input.value); } });

    async function load() {
      try { status = await api.call("GET", "/account/ai/status"); if (status.enabled && status.preferences.consentAt) chat = await api.call("GET", `/account/projects/${p.id}/ai/chat`); } catch (e) { status = { enabled: false, error: e.message }; }
      draw();
    }
    async function send(message, extra = {}) {
      if (busy || !message.trim()) return;
      busy = true; chat.display.push({ role: "user", text: message }); chat.thinking = true; draw();
      try {
        if (!status.enabled) {
          const result = await api.call("POST", `/account/projects/${p.id}/ai/shared-chat`, { message, history: sharedHistory, ...extra });
          const answer = String(result.text || "No response received.");
          sharedHistory = [...sharedHistory, { role: "user", content: message }, { role: "assistant", content: answer }].slice(-12);
          chat.display.push({ role: "assistant", text: answer });
        } else {
          const attachments = showAttach && attach.value.trim() ? [{ name: "pasted-text", text: attach.value }] : [];
          chat = await api.call("POST", `/account/projects/${p.id}/ai/chat`, { message, attachments, permission: status.preferences.permission, ...extra });
          status.usage = { messages: chat.usage.messages, limit: chat.limit };
        }
        input.value = ""; attach.value = "";
      } catch (e) { chat.display.push({ role: "assistant", text: `⚠ ${e.message}` }); }
      busy = false; chat.thinking = false; draw();
    }
    async function decide(approve) {
      busy = true; chat.thinking = true; draw();
      try { chat = await api.call("POST", `/account/projects/${p.id}/ai/decide`, { decisions: chat.pending.map(x => ({ id: x.id, approve })) }); if (approve) toast("Action approved"); }
      catch (e) { chat.display.push({ role: "assistant", text: `⚠ ${e.message}` }); }
      busy = false; chat.thinking = false; draw();
    }
    askRef.ask = msg => { box.scrollIntoView?.({ block: "nearest" }); return send(msg); };
    askRef.fix = (sql, error) => send(`This statement failed:\n\n\`\`\`sql\n${sql}\n\`\`\`\n\nError: ${error}\n\nPlease explain why and give me a corrected statement.`);

    function draw() {
      clear(box);
      if (!status) return box.append(h("h2", {}, "AI assistant"), h("p", { class: "muted" }, "Loading…"));
      box.append(h("h2", {}, "AI assistant"));
      if (!status.enabled) return box.append(h("p", { class: "muted" }, "The Anthropic tool-enabled SQL assistant is unavailable. Use the Barkalmo Shared AI panel below for questions and suggestions."));
      if (!status.orgEnabled) return box.append(h("div", { class: "note" }, "Your organization has switched the assistant off."), can("admin") && h("button", { class: "btn sm", onclick: guard(async () => { await api.call("PUT", "/account/ai/organization", { enabled: true }); load(); }) }, "Switch it on"));
      if (!status.preferences.consentAt) {
        return box.append(h("div", { class: "note" }, "Before you start: the assistant sends your messages, your project's schema (collection and field names, and — unless you turn it off — sample values with secrets masked), and the results of queries it runs to Anthropic's API to generate answers. It can only act inside this project, only with the permission mode you choose, and every change is shown to you first. Do not paste passwords or API keys."),
          h("button", { class: "btn", onclick: guard(async () => { await api.call("POST", "/account/ai/consent", { accept: true }); load(); }) }, "I understand — enable the assistant"));
      }
      const pr = status.preferences, canChange = status.canChange;
      const perm = h("select", {}, [["readonly", "Read-only (never changes data)"], ["ask", "Ask before every change"], ["auto", "Auto-run safe changes (still asks for DELETE)"]].map(([v, l]) => h("option", { value: v, ...(pr.permission === v ? { selected: true } : {}) }, l)));
      if (!canChange) { perm.disabled = true; }
      perm.addEventListener("change", guard(async () => { status.preferences = await api.call("PUT", "/account/ai/preferences", { permission: perm.value }); draw(); }));
      box.append(h("div", { class: "toolbar" }, perm, h("span", { class: "muted" }, `${status.usage.messages}/${status.usage.limit} messages today`),
        h("button", { class: "btn sm sec", onclick: () => { showSettings = !showSettings; draw(); } }, "Settings"),
        h("button", { class: "btn sm sec", onclick: guard(async () => { if (confirm("Clear this conversation?")) { await api.call("DELETE", `/account/projects/${p.id}/ai/chat`); chat = { display: [], pending: [] }; draw(); } }) }, "Clear")));
      if (!canChange) box.append(h("p", { class: "muted" }, "Your role is read-only, so the assistant can explain and investigate but cannot change anything."));
      if (showSettings) {
        const lang = h("input", { value: pr.language, placeholder: "Answer language (e.g. English, Kiswahili)" }), style = h("select", {}, ["beginner", "balanced", "expert"].map(v => h("option", { value: v, ...(pr.style === v ? { selected: true } : {}) }, v)));
        const notes = h("textarea", { placeholder: "Anything the assistant should know about you or your project (stack, level, preferences)" }, pr.notes);
        const rows = h("input", { type: "checkbox", ...(pr.dataAccess === "rows" ? { checked: true } : {}) });
        box.append(h("div", { class: "card" }, h("h3", {}, "Personalize"), lang, h("label", {}, "Explanation level", style), notes, h("label", { class: "row" }, rows, " Let the assistant read row values (secrets are masked). Off = counts, SHOW and EXPLAIN only."),
          h("button", { class: "btn sm", onclick: guard(async () => { status.preferences = await api.call("PUT", "/account/ai/preferences", { language: lang.value, style: style.value, notes: notes.value, dataAccess: rows.checked ? "rows" : "none" }); showSettings = false; toast("Saved"); draw(); }) }, "Save")));
      }
      const log = h("div", { class: "chat" });
      if (!chat.display.length) log.append(h("p", { class: "muted" }, "Hi! I can debug SQL errors, write and explain queries, diagnose your whole project (API errors, limits, keys, indexes) and — with your permission — make changes for you."));
      for (const m of chat.display) {
        if (m.role === "assistant") log.append(h("div", { class: "msg assistant" }, ...rich(m.text, editor, run)));
        else if (m.role === "tool") log.append(h("div", { class: `msg tool ${m.ok === false ? "bad" : ""}` }, "• " + m.text));
        else log.append(h("div", { class: "msg user" }, m.text, m.attachments?.length ? `  📎 ${m.attachments.join(", ")}` : ""));
      }
      if (chat.thinking) log.append(h("div", { class: "msg tool" }, "Thinking…"));
      box.append(log);
      for (const a of chat.pending ?? []) box.append(h("div", { class: "approval" }, h("b", {}, a.tool === "revoke_api_key" ? "The assistant wants to revoke an API key" : "The assistant wants to change your data"), a.reason && h("p", {}, `Reason: ${a.reason}`), a.sql ? h("pre", { class: "sql" }, a.sql) : h("p", {}, a.summary),
        h("div", { class: "toolbar" }, h("button", { class: "btn", disabled: busy, onclick: () => decide(true) }, "Approve and run"), h("button", { class: "btn sec", disabled: busy, onclick: () => decide(false) }, "Deny"))));
      if (!chat.pending?.length) {
        box.append(h("div", { class: "chips" }, QUICK.map(([label, tpl]) => h("button", { class: "btn sm sec", disabled: busy, onclick: () => send(tpl.replace("{SQL}", editor.value)) }, label))),
          input, showAttach && attach,
          h("div", { class: "toolbar" }, h("button", { class: "btn", disabled: busy, onclick: () => send(input.value) }, "Send (Ctrl+Enter)"), h("button", { class: "btn sm sec", onclick: () => { showAttach = !showAttach; draw(); } }, showAttach ? "Remove attachment" : "Attach logs / code")));
      }
    }
    load();
    return box;
  }


  function sharedAIPanel(p) {
    if(!document.getElementById('db-ai-polish-style')){const style=document.createElement('style');style.id='db-ai-polish-style';style.textContent='.db-ai-panel{margin-top:18px;padding:0;overflow:hidden;border-radius:20px;border:1px solid var(--line,#dce5e9);background:var(--surface,#fff);box-shadow:0 14px 38px #122b3a0d}.db-ai-head{padding:22px;background:radial-gradient(circle at 90% 0%,#ffffff22,transparent 38%),linear-gradient(135deg,#102a43,#176b72);color:#fff}.db-ai-head h2{margin:0 0 6px;color:#fff}.db-ai-head p{margin:0;color:#d9edf0}.db-ai-log{padding:18px;display:flex;flex-direction:column;gap:12px;max-height:520px;overflow:auto;background:#f7fafb}.db-ai-msg{max-width:92%;padding:13px 16px;border-radius:15px;line-height:1.7;overflow-wrap:anywhere;box-shadow:0 3px 12px #122b3a0a}.db-ai-msg.user{align-self:flex-end;background:#e5f1f3;border:1px solid #d2e5e8;border-bottom-right-radius:5px}.db-ai-msg.assistant{align-self:flex-start;background:#fff;border:1px solid #e3eaee;border-bottom-left-radius:5px}.db-ai-rich p{margin:0 0 9px}.db-ai-rich p:last-child{margin:0}.db-ai-rich h3,.db-ai-rich h4{margin:12px 0 7px}.db-ai-rich ul,.db-ai-rich ol{padding-left:22px;margin:8px 0}.db-ai-rich code{font:.88em ui-monospace,monospace;background:#edf3f6;padding:2px 5px;border-radius:5px}.db-ai-code{background:#102a43;color:#e8f3f5;border-radius:11px;padding:13px;overflow:auto;white-space:pre;font:12px/1.6 ui-monospace,monospace}.db-ai-compose{padding:14px 18px;border-top:1px solid #e2eaed;background:#fff}.db-ai-compose textarea{width:100%;min-height:82px;resize:vertical;padding:12px;border:1px solid #d6e1e5;border-radius:12px;font:inherit}.db-ai-actions{display:flex;justify-content:space-between;gap:10px;align-items:center;margin-top:10px}.db-ai-actions .muted{font-size:12px}.db-ai-actions button{border-radius:10px}@media(max-width:650px){.db-ai-log{max-height:60vh;padding:12px}.db-ai-msg{max-width:98%}.db-ai-actions{align-items:stretch;flex-direction:column}}';document.head.appendChild(style)}
    const box = h('section', { class: 'db-ai-panel' });
    let status=null,history=[],display=[],busy=false;
    const input=h('textarea',{placeholder:'Ask about SQL, APIs, debugging, data modelling or your project…'});
    async function loadStatus(){try{status=await api.call('GET','/account/ai/status')}catch(e){status={error:e.message}}draw()}
    async function send(){const message=input.value.trim();if(!message||busy||!status?.preferences?.consentAt||!status.orgEnabled)return;busy=true;display.push({role:'user',text:message});draw();
      try{const result=await api.call('POST','/account/projects/'+encodeURIComponent(p.id)+'/ai/shared-chat',{message,history});const answer=String(result.text||'No response received.');history=[...history,{role:'user',content:message},{role:'assistant',content:answer}].slice(-12);display.push({role:'assistant',text:answer});input.value=''}
      catch(e){display.push({role:'assistant',text:'⚠ '+e.message})}busy=false;draw()}
    input.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();send()}});
    function draw(){clear(box);
      const head=h('div',{class:'db-ai-head'},h('h2',{},'✦ Barkalmo AI'),h('p',{},'Your development companion · Groq primary · Gemini fallback'));box.append(head);
      if(!status){box.append(h('p',{class:'muted'},'Loading AI settings…'));return}
      if(status.error){box.append(h('div',{class:'note bad'},status.error));return}
      if(!status.orgEnabled){box.append(h('div',{class:'note'},'Your organisation has switched AI off.'),can('admin')&&h('button',{class:'btn sm',onclick:guard(async()=>{await api.call('PUT','/account/ai/organization',{enabled:true});await loadStatus()})},'Switch it on'));return}
      if(!status.preferences?.consentAt){box.append(h('div',{class:'note'},'Before using the shared assistant: your message and conversation history are sent to Barkalmo AI Engine using Groq with Gemini fallback. Project schema, database rows, API keys and SQL results are not automatically sent. AI responses may be inaccurate; do not paste passwords or secrets.'),h('button',{class:'btn',onclick:guard(async()=>{await api.call('POST','/account/ai/consent',{accept:true});await loadStatus()})},'I understand — enable Barkalmo AI'));return}
      const log=h('div',{class:'db-ai-log'});if(!display.length){const welcome=h('div',{class:'db-ai-msg assistant'},'Hello! Ask me about your database project, SQL, API integration or troubleshooting. I explain and suggest; I do not execute database changes.');log.append(welcome)}
      for(const m of display){const node=h('article',{class:'db-ai-msg '+(m.role==='assistant'?'assistant':'user')});const body=h('div',{class:'db-ai-rich'});if(m.role==='assistant')body.innerHTML=safeAIHtml(m.text);else body.textContent=m.text;node.append(body);log.append(node)}
      if(busy)log.append(h('div',{class:'db-ai-msg assistant'},'Barkalmo AI is preparing a response…'));
      const compose=h('div',{class:'db-ai-compose'},input,h('div',{class:'db-ai-actions'},h('span',{class:'muted'},'Ctrl + Enter to send · Do not share passwords or API keys'),h('div',{class:'toolbar'},h('button',{class:'btn',disabled:busy,onclick:send},'Send ↗'),h('button',{class:'btn sm sec',onclick:()=>{history=[];display=[];draw()}},'Clear chat'))));
      box.append(log,compose);
    }
    loadStatus();return box;
  }
  function healthCard(p, askRef) {
    const out = h("div");
    const check = guard(async () => {
      clear(out).append(h("p", { class: "muted" }, "Checking…"));
      const r = await api.call("GET", `/account/projects/${p.id}/health`);
      clear(out).append(
        r.warnings.length ? r.warnings.map(w => h("div", { class: "note" }, w)) : h("div", { class: "note ok" }, "No problems detected."),
        h("p", { class: "muted" }, `Clients calling with your keys: ${r.integration.sdkClients.join(", ") || "none seen yet (curl/other)"} · last API call: ${r.integration.lastApiCallAt ? fmtTime(r.integration.lastApiCallAt) : "never"} · errors since the server last started: ${r.recentErrorCount}`),
        r.recentErrorGroups.length ? table([{ label: "Status", key: "status" }, { label: "Code", key: "code" }, { label: "Request", render: g => `${g.method} ${g.path}` }, { label: "Times", key: "count" }, { label: "Client", render: g => g.sdk || "–" }, { label: "Example", key: "example" }], r.recentErrorGroups) : null,
        h("h3", {}, "API keys"), table([{ label: "Name", key: "name" }, { label: "Key", render: k => h("code", {}, k.prefix + "…") }, { label: "State", render: k => (k.active ? badge("active", "ok") : badge("inactive", "bad")) }, { label: "Last used", render: k => fmtTime(k.lastUsedAt) }, { label: "Client", render: k => k.client?.sdk || "–" }], r.keys, "No keys."));
    });
    return h("div", { class: "card" }, h("h2", {}, "Project health & integration"), h("p", { class: "muted" }, "Is your app connected and healthy? Shows limits, keys, which SDK calls, and recent API errors."),
      h("div", { class: "toolbar" }, h("button", { class: "btn", onclick: check }, "Check project health"), h("button", { class: "btn sec", onclick: () => askRef.ask?.(QUICK[0][1]) }, "Ask the AI to diagnose")), out);
  }

  return { consoleCard, healthCard };
}
