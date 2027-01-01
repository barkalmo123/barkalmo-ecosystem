import templateCatalogue from "../../config/website-templates.example.json";
import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
import "../builder.css";
import { mountLocalMediaLibrary } from "./media-library.js";
import { createWebsiteAssetClient } from "./asset-client.js";

const root = document.querySelector("#builder-app");
const STORAGE_KEY = "barkalmo.website-builder.draft.v1";
const api = createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
// Cloud uploads remain opt-in until private storage and malware scanning are configured on the API.
const cloudAssetClient = import.meta.env.VITE_BARKALMO_WEBSITE_MEDIA_CLOUD_ENABLED === "true"
  ? createWebsiteAssetClient({ api })
  : null;
const templates = templateCatalogue.templates;
const PAGE_BUNDLE_PREFIX = "<!--BARKALMO_PAGES_V1-->";
function decodePages(value, fallback) {
  if (typeof value === "string" && value.startsWith(PAGE_BUNDLE_PREFIX)) {
    try { const pages = JSON.parse(value.slice(PAGE_BUNDLE_PREFIX.length)); if (Array.isArray(pages) && pages.length && pages.length <= 30) return pages; } catch {}
  }
  return [{ id: crypto.randomUUID(), name: "Home", path: "index", html: value || "", content: { ...(fallback || {}) } }];
}
function encodePages() { return PAGE_BUNDLE_PREFIX + JSON.stringify(state.pages); }
function syncPage() { if (state.mode === "code") readCodeFields(); const page = state.pages.find(item => item.id === state.currentPageId); if (page) { page.html = state.html; page.content = { ...state.content }; } }
function activatePage(id) { syncPage(); const page = state.pages.find(item => item.id === id); if (!page) return; state.currentPageId = id; state.html = page.html; state.content = { ...page.content }; state.notice = "Editing " + page.name + "."; render(); }
function uniquePagePath(name, exceptId = null) {
  const base = String(name || "page").toLowerCase().normalize("NFKD")
    .replace(/[\\u0300-\\u036f]/g, "").replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "").slice(0, 48) || "page";
  const used = new Set(state.pages.filter(page => page.id !== exceptId).map(page => page.path));
  let candidate = base, suffix = 2;
  while (used.has(candidate)) candidate = `${base}-${suffix++}`;
  return candidate;
}

const state = {
  projectName: "My Barkalmo Website",
  templateId: templates[0].id,
  mode: "visual",
  html: templates[0].html,
  css: templates[0].css,
  js: templates[0].js,
  content: { ...templates[0].contentFields },
  previewWidth: "desktop",
  mediaAssets: [],
  pages: [],
  currentPageId: null,
  projectId: null,
  currentVersion: null,
  authenticated: false,
  cloudProjects: [],
  notice: "Choose a template, edit its code and preview your changes."
};

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function currentTemplate() {
  return templates.find(template => template.id === state.templateId) ?? templates[0];
}

function buildPreviewDocument() {
  const safeJs = state.js.replace(/<\/script/gi, "<\\/script");
  const renderedHtml = Object.entries(state.content).reduce(
    (html, [key, value]) => html.replaceAll(`{{${key}}}`, escapeHtml(value)),
    state.html
  );
  const csp = "default-src 'none'; img-src data: blob: https:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data: https:; connect-src 'none'; form-action 'none'; base-uri 'none'";
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${state.css}</style></head><body>${renderedHtml}<script>${safeJs}<\/script></body></html>`;
}

function renderPreview() {
  const frame = root.querySelector("#site-preview");
  if (frame) frame.srcdoc = buildMultiPageExport();
}

function renderPageMarkup(page) {
  return Object.entries(page.content || {}).reduce(
    (html, [key, value]) => html.replaceAll(`{{${key}}}`, escapeHtml(value)),
    page.html || ""
  );
}

function buildMultiPageExport() {
  syncPage();
  const pages = state.pages.length ? state.pages : [{
    id: "home", name: "Home", path: "index", html: state.html, content: state.content
  }];
  const safePages = pages.map((page, index) => ({
    id: String(page.id || index),
    name: String(page.name || `Page ${index + 1}`),
    path: String(page.path || `page-${index + 1}`),
    html: renderPageMarkup(page)
  }));
  const nav = safePages.map((page, index) =>
    `<a href="#/${encodeURIComponent(page.path)}" data-site-page="${index}">${escapeHtml(page.name)}</a>`
  ).join("");
  const sections = safePages.map((page, index) =>
    `<section class="barkalmo-site-page" data-site-section="${index}" ${index ? "hidden" : ""}>${page.html}</section>`
  ).join("");
  const pageData = JSON.stringify(safePages.map(page => page.path)).replace(/</g, "\\u003c");
  const safeJs = state.js.replace(/<\/script/gi, "<\\/script");
  const csp = "default-src 'none'; img-src data: blob: https:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data: https:; connect-src 'none'; form-action 'none'; base-uri 'none'";
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<title>${escapeHtml(state.projectName)}</title><style>${state.css}
[hidden]{display:none!important}.barkalmo-site-navigation{display:flex;flex-wrap:wrap;gap:12px;padding:12px 18px}.barkalmo-site-navigation a{color:inherit;text-decoration:none}
</style></head><body>
<nav class="barkalmo-site-navigation" aria-label="Website navigation">${nav}</nav>
<main id="barkalmo-site-pages">${sections}</main>
<script>
(function(){
 const paths=${pageData};
 const sections=[...document.querySelectorAll("[data-site-section]")];
 function showPage(){
   const raw=decodeURIComponent(location.hash.replace(/^#\//,""));
   let index=paths.indexOf(raw);
   if(index<0) index=0;
   sections.forEach((section,i)=>{section.hidden=i!==index;});
   document.querySelectorAll("[data-site-page]").forEach((link,i)=>{
     if(i===index) link.setAttribute("aria-current","page");
     else link.removeAttribute("aria-current");
   });
 }
 window.addEventListener("hashchange",showPage);
 if(!location.hash) location.hash="#/"+encodeURIComponent(paths[0]);
 showPage();
 const script=document.createElement("script");
 script.id="barkalmo-custom-site-script";
 script.textContent=${JSON.stringify(safeJs)};
 document.body.appendChild(script);
})();
</script></body></html>`;
}

function render() {
  root.innerHTML = `
    <div class="builder-shell">
      <header class="builder-topbar">
        <a class="builder-brand" href="/"><span class="builder-mark">b</span><span>barkalmo<span>.</span></span></a>
        <div class="builder-project"><span class="builder-status-dot"></span><input id="project-name" aria-label="Website project name" value="${escapeHtml(state.projectName)}"></div>
        <div class="builder-actions"><span class="builder-local-note">${state.authenticated ? "Account cloud + local recovery" : "Guest preview · local recovery"}</span>${state.authenticated ? "" : '<a class="builder-button secondary" href="/account.html?mode=signin&amp;returnTo=%2Fdigital%2Fwebsite-builder%2F">Sign in to sync</a>'}<button id="save-draft" class="builder-button secondary">Save draft</button><button id="export-site" class="builder-button primary">Export multi-page site</button></div>
      </header>
      <main class="builder-layout">
        <aside class="builder-sidebar">
          <div class="builder-side-heading"><span>YOUR WEBSITE</span><small>START HERE</small></div>
          <label class="builder-label" for="template-select">Template</label>
          <select id="template-select">${templates.map(t => `<option value="${escapeHtml(t.id)}" ${state.templateId===t.id?"selected":""}>${escapeHtml(t.name)}</option>`).join("")}</select>
          <p class="builder-template-description">${escapeHtml(currentTemplate().description)}</p>
          <div class="builder-divider"></div>
          <label class="builder-label" for="cloud-project-select">Cloud projects</label>
          <select id="cloud-project-select"><option value="">Open a saved project…</option>${state.cloudProjects.map(project => `<option value="${escapeHtml(project.projectId)}" ${state.projectId===project.projectId?"selected":""}>${escapeHtml(project.name)} · v${project.currentVersion}</option>`).join("")}</select>
          <button id="new-cloud-project" class="builder-button secondary" type="button">＋ New project</button>
          <div class="builder-divider"></div>
          <span class="builder-label">Editor mode</span>
          <div class="builder-mode-switch">
            <button data-mode="visual" class="${state.mode==="visual"?"active":""}">Visual</button>
            <button data-mode="code" class="${state.mode==="code"?"active":""}">Custom code</button>
          </div>
          <div class="builder-divider"></div>
          <div class="builder-help"><strong>What's included</strong><p>Start with a template, then use custom HTML, CSS and JavaScript to shape your website.</p><p>Save account-owned cloud projects with version history, or keep a local recovery draft. Online publishing and custom-domain hosting are still being developed.</p></div>
          <a class="builder-back-link" href="/">← Back to ecosystem</a>
        </aside>
        <section class="builder-workspace">
          <section class="publish-panel" aria-labelledby="publish-title">
            <div><span class="publish-kicker">GO LIVE</span><strong id="publish-title">Publish your website</strong><p>Reserve a free Barkalmo website address and publish the latest saved version.</p></div>
            <div class="publish-controls"><label for="site-slug">Your website address</label><div class="publish-domain-input"><input id="site-slug" maxlength="48" pattern="[a-z0-9-]+" placeholder="your-business"><span>.sites.barkalmo.co.ke</span></div><button id="publish-site" class="builder-button primary" type="button" ${state.authenticated ? "" : "disabled"}>Publish website</button></div>
            <p id="publish-status" class="publish-status" role="status">Publishing requires a saved cloud project. Your site will be public after DNS and hosting are connected.</p>
          </section>
          <div class="page-manager" aria-label="Website pages"><div class="page-tabs">${state.pages.map(page => `<button type="button" data-page-id="${escapeHtml(page.id)}" class="page-tab ${page.id===state.currentPageId?"active":""}">${escapeHtml(page.name)}</button>`).join("")}</div><div class="page-actions"><button id="add-page" type="button">＋ Add page</button><button id="rename-page" type="button">Rename</button><button id="delete-page" type="button" ${state.pages.length<=1?"disabled":""}>Delete</button></div></div>
          <div class="workspace-toolbar">
            <div><strong>${state.mode==="visual"?"Page preview":"Custom code editor"}</strong><span>${state.mode==="visual"?"Edit your project and see the result":"HTML · CSS · JavaScript"}</span></div>
            <div class="preview-controls"><button id="open-media-library" class="media-open-button" type="button">Media library</button><button data-width="desktop" class="${state.previewWidth==="desktop"?"active":""}">Desktop</button><button data-width="mobile" class="${state.previewWidth==="mobile"?"active":""}">Mobile</button></div>
          </div>
          ${state.mode==="visual" ? `
            <div class="visual-fields">
              ${Object.entries(state.content).map(([key, value]) => `<label><span>${escapeHtml(key==="headline"?"Page heading":key==="description"?"Introduction":"Call-to-action text")}</span><input data-content-field="${escapeHtml(key)}" value="${escapeHtml(value)}"></label>`).join("")}
            </div>
            <div class="visual-toolbar"><span>Live preview</span><button id="refresh-preview">Refresh preview</button></div>
            <div class="preview-stage"><iframe id="site-preview" title="Website preview" sandbox="allow-scripts"></iframe></div>
          ` : `
            <div class="code-editors">
              <label><span>HTML</span><textarea id="html-code" spellcheck="false">${escapeHtml(state.html)}</textarea></label>
              <label><span>CSS</span><textarea id="css-code" spellcheck="false">${escapeHtml(state.css)}</textarea></label>
              <label><span>JavaScript</span><textarea id="js-code" spellcheck="false">${escapeHtml(state.js)}</textarea></label>
            </div>
            <div class="code-footer"><span>Preview runs in a sandboxed frame with network requests blocked by its preview policy.</span><button id="apply-code" class="builder-button primary">Apply and preview</button></div>
          `}
          <section id="media-library-panel" class="media-library-panel" hidden aria-labelledby="media-library-title">
            <div class="media-library-heading">
              <div><span class="media-kicker">CREATIVE ASSETS</span><h2 id="media-library-title">Media library</h2><p>Bring images into your page while you build.</p></div>
              <button id="close-media-library" class="media-close" type="button">Close</button>
            </div>
            <div class="media-library-tools">
              <label class="media-upload-label" for="media-file-input">＋ Add images</label>
              <input id="media-file-input" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" multiple hidden>
              <span>JPEG · PNG · WebP · GIF · AVIF · up to 8 MiB each</span>
            </div>
            <div id="media-library-list" class="media-library-list"></div>
            <p id="media-library-status" class="media-library-status" role="status">Images are stored on this device. Cloud media storage is not enabled yet.</p>
          </section>
          <div class="builder-notice" role="status">${escapeHtml(state.notice)}</div>
        </section>
      </main>
    </div>
  `;

  root.querySelector("#project-name").addEventListener("input", event => { state.projectName = event.target.value; });
  root.querySelectorAll("[data-page-id]").forEach(button => button.addEventListener("click", () => activatePage(button.dataset.pageId)));
  root.querySelector("#add-page").addEventListener("click", () => { syncPage(); if (state.pages.length >= 30) { state.notice = "A website can contain up to 30 pages."; render(); return; } const name = window.prompt("Name this page", "New page"); if (!name || !name.trim()) return; const clean = name.trim().slice(0,60); const path = uniquePagePath(clean); const page = {id:crypto.randomUUID(),name:clean,path,html:"<main><h1>"+escapeHtml(clean)+"</h1><p>Start building this page.</p></main>",content:{}}; state.pages.push(page); state.currentPageId=page.id; state.html=page.html; state.content={}; state.notice=clean+" page added. Save draft to keep it."; render(); });
  root.querySelector("#rename-page").addEventListener("click", () => { const page=state.pages.find(item=>item.id===state.currentPageId); if(!page)return; const name=window.prompt("Rename page",page.name); if(!name||!name.trim())return; page.name=name.trim().slice(0,60); page.path=uniquePagePath(page.name,page.id); state.notice="Page renamed. Save draft to keep the change."; render(); });
  root.querySelector("#delete-page").addEventListener("click", () => { if(state.pages.length<=1)return; const page=state.pages.find(item=>item.id===state.currentPageId); if(!page||!window.confirm("Delete "+page.name+"? This cannot be undone after saving."))return; state.pages=state.pages.filter(item=>item.id!==page.id); const next=state.pages[0]; state.currentPageId=next.id; state.html=next.html; state.content={...next.content}; state.notice=page.name+" deleted from this draft."; render(); });
  root.querySelector("#template-select").addEventListener("change", event => {
    const selected = templates.find(template => template.id === event.target.value);
    if (!selected) return;
    syncPage();
    state.templateId = selected.id;
    state.html = selected.html;
    state.css = selected.css;
    state.js = selected.js;
    state.content = { ...selected.contentFields };
    state.pages = [{id:crypto.randomUUID(),name:"Home",path:"index",html:selected.html,content:{...selected.contentFields}}]; state.currentPageId=state.pages[0].id;
    state.notice = `Loaded ${selected.name}. You can customize it now.`;
    render();
  });
  root.querySelectorAll("[data-mode]").forEach(button => button.addEventListener("click", () => {
    if (state.mode === "code") readCodeFields();
    state.mode = button.dataset.mode;
    render();
  }));
  root.querySelectorAll("[data-width]").forEach(button => button.addEventListener("click", () => {
    state.previewWidth = button.dataset.width;
    render();
  }));
  root.querySelector("#publish-site").addEventListener("click", publishWebsite);
  root.querySelector("#save-draft").addEventListener("click", saveDraft);
  root.querySelector("#cloud-project-select").addEventListener("change", event => { if(event.target.value) openCloudProject(event.target.value); });
  root.querySelector("#new-cloud-project").addEventListener("click", () => {
    state.projectId = null; state.currentVersion = null; state.projectName = "My Barkalmo Website";
    state.templateId = templates[0].id; state.mode = "visual"; state.html = templates[0].html;
    state.css = templates[0].css; state.js = templates[0].js; state.content = {...templates[0].contentFields};
    state.pages=[{id:crypto.randomUUID(),name:"Home",path:"index",html:state.html,content:{...state.content}}]; state.currentPageId=state.pages[0].id;
    state.notice = "New project ready. Save draft to create it in your account cloud."; render();
  });
  root.querySelector("#export-site").addEventListener("click", exportSite);

  if (state.mode === "code") {
    root.querySelector("#apply-code").addEventListener("click", () => {
      readCodeFields();
      state.notice = "Code applied to the sandboxed preview.";
      state.mode = "visual";
      render();
    });
  } else {
    root.querySelector("#refresh-preview").addEventListener("click", renderPreview);
    root.querySelectorAll("[data-content-field]").forEach(input => input.addEventListener("input", event => {
      state.content[event.target.dataset.contentField] = event.target.value;
      renderPreview();
    }));
    renderPreview();
  }
  const frame = root.querySelector("#site-preview");
  if (frame) frame.classList.toggle("mobile-preview", state.previewWidth === "mobile");

  mountLocalMediaLibrary({
    root,
    assets: state.mediaAssets,
    cloudClient: cloudAssetClient,
    projectId: state.projectId,
    onInsert: async ({ name, dataUrl }) => {
      if (state.mode === "code") readCodeFields();
      const alt = escapeHtml(name);
      const imageTag = `<img src="${dataUrl}" alt="${alt}" loading="lazy" />`;
      state.html = state.html.includes("</body>")
        ? state.html.replace("</body>", `${imageTag}</body>`)
        : `${state.html}\n${imageTag}`;
      const editor = root.querySelector("#html-code");
      if (editor) editor.value = state.html;
      renderPreview();
    }
  });
}

function readCodeFields() {
  const html = root.querySelector("#html-code");
  const css = root.querySelector("#css-code");
  const js = root.querySelector("#js-code");
  if (html) state.html = html.value;
  if (css) state.css = css.value;
  if (js) state.js = js.value;
}

async function saveDraft() {
  if (state.mode === "code") readCodeFields();
  syncPage();
  const draft = {
    projectName: state.projectName, templateId: state.templateId, html: encodePages(),
    css: state.css, js: state.js, content: state.content, pages: state.pages, savedAt: new Date().toISOString()
  };
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(draft)); } catch {}
  const button = root.querySelector("#save-draft");
  if (button) { button.disabled = true; button.textContent = "Saving…"; }
  try {
    const token = await window.barkalmoAuth?.getAccessToken?.();
    if (!token) { state.notice = "Draft saved in this browser. Sign in to sync projects to your Barkalmo account."; return; }
    syncPage();
    const snapshot = {templateId:state.templateId,mode:state.mode==="code"?"custom-code":state.mode,html:encodePages(),css:state.css,js:state.js,contentFields:state.content,customCodeEnabled:true};
    const result = state.projectId
      ? await api.request("/api/v1/builder/projects/"+encodeURIComponent(state.projectId),{method:"PUT",body:{name:state.projectName,expectedVersion:state.currentVersion,snapshot}})
      : await api.request("/api/v1/builder/projects",{method:"POST",body:{name:state.projectName,snapshot}});
    const project = result.data;
    state.projectId = project.projectId; state.currentVersion = project.currentVersion;
    state.cloudProjects = [project,...state.cloudProjects.filter(item=>item.projectId!==project.projectId)];
    state.notice = "Project saved securely to your Barkalmo account · version "+project.currentVersion+".";
  } catch(error) {
    state.notice = error?.status===409 ? "This project was updated elsewhere. Reload it before saving again." : (error.message||"Cloud save failed. Your browser recovery draft is still available.");
  } finally { render(); }
}

async function publishWebsite() {
  const token = await window.barkalmoAuth?.getAccessToken?.().catch?.(() => null);
  if (!token) { state.authenticated = false; state.notice = "Sign in to your Barkalmo account to publish. Your guest draft remains saved in this browser."; render(); return; }
  if (!state.projectId || !state.currentVersion) { state.notice = "Save this website to your account cloud before publishing."; render(); return; }
  const input = root.querySelector("#site-slug");
  const button = root.querySelector("#publish-site");
  const slug = (input?.value || "").trim().toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/.test(slug)) { state.notice = "Enter a valid subdomain using lowercase letters, numbers and hyphens."; render(); return; }
  if (button) { button.disabled = true; button.textContent = "Publishing…"; }
  try {
    const result = await api.request("/api/v1/builder/projects/"+encodeURIComponent(state.projectId)+"/publish",{method:"POST",body:{slug}});
    state.notice = "Publication reserved: "+result.data.url+". DNS and public-host verification must be completed before visitors can reach it.";
  } catch(error) { state.notice = error?.status===409 ? "That website address is already taken. Choose another." : (error.message||"The website could not be published."); }
  finally { render(); }
}

async function loadCloudProjects() {
  try {
    const token = await window.barkalmoAuth?.getAccessToken?.();
    if (!token) return;
    const result = await api.request("/api/v1/builder/projects");
    state.cloudProjects = result.data?.items || [];
    if (state.cloudProjects.length) state.notice = "Your account projects are ready. Choose one to continue editing.";
    render();
  } catch(error) {
    state.notice = error?.status===401 ? "Sign in again to access your cloud projects." : "Cloud projects are temporarily unavailable. You can continue with a local draft.";
    render();
  }
}

async function openCloudProject(projectId) {
  try {
    const result = await api.request("/api/v1/builder/projects/"+encodeURIComponent(projectId));
    const project = result.data;
    state.projectId = project.projectId; state.currentVersion = project.currentVersion;
    state.projectName = project.name; state.templateId = project.templateId;
    state.mode = project.mode==="custom-code"?"code":"visual";
    state.pages = decodePages(project.html, project.contentFields); state.currentPageId=state.pages[0].id;
    state.html = state.pages[0].html; state.css = project.css; state.js = project.js;
    state.content = {...state.pages[0].content};
    state.notice = "Loaded "+project.name+" · version "+project.currentVersion+".";
  } catch(error) { state.notice = error.message||"The selected project could not be loaded."; }
  render();
}

function exportSite() {
  if (state.mode === "code") readCodeFields();
  syncPage();
  const blob = new Blob([buildMultiPageExport()], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${(state.projectName || "barkalmo-website").trim().replace(/[^a-z0-9-_]+/gi, "-").toLowerCase() || "barkalmo-website"}.html`;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  state.notice = `Exported ${state.pages.length} website page${state.pages.length === 1 ? "" : "s"} into one navigable HTML file. Online hosting and custom domains are still under development.`;
  render();
}

function restoreDraft() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (!saved || !templates.some(template => template.id === saved.templateId)) return;
    state.projectName = saved.projectName || state.projectName;
    state.templateId = saved.templateId;
    state.pages = Array.isArray(saved.pages) && saved.pages.length ? saved.pages : decodePages(saved.html, saved.content); state.currentPageId=state.pages[0].id;
    state.html = state.pages[0].html || "";
    state.css = saved.css || "";
    state.js = saved.js || "";
    state.content = { ...state.pages[0].content };
    state.notice = "Restored the draft saved in this browser.";
  } catch {
    state.notice = "A saved draft could not be read; starting with a template.";
  }
}

async function startAuthenticatedBuilder() {
  const auth = window.barkalmoAuth;
  let accessToken = null;
  try {
    if (auth?.isConfigured) {
      const session = await auth.getSession?.();
      accessToken = session?.data?.session?.access_token || await auth.getAccessToken?.();
    }
  } catch {}
  state.authenticated = Boolean(accessToken);
  restoreDraft();
  if (!state.pages.length) {
    state.pages=[{id:crypto.randomUUID(),name:"Home",path:"index",html:state.html,content:{...state.content}}];
    state.currentPageId=state.pages[0].id;
  }
  if (state.authenticated) {
    state.notice = "Your account workspace is ready. Save drafts to sync them to your Barkalmo account.";
  } else {
    state.notice = "Guest preview is ready. Edit, preview, export and save drafts in this browser. Sign in to sync cloud projects or publish.";
  }
  render();
  if (state.authenticated) loadCloudProjects();
  auth?.onAuthStateChange?.((_event, session) => {
    state.authenticated = Boolean(session?.access_token);
    if (state.authenticated) {
      state.notice = "Signed in. Your Barkalmo cloud projects are available.";
      loadCloudProjects();
    } else {
      state.cloudProjects = [];
      state.projectId = null;
      state.currentVersion = null;
      state.notice = "You are in guest preview. Local drafts remain in this browser; sign in to sync or publish.";
      render();
    }
  });
}

startAuthenticatedBuilder();
