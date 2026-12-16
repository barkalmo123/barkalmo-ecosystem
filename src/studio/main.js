import "./studio.css";
import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
import {validateCreativeDesignSnapshot} from "./document-model.js";
import {booleanPolygonPaths} from "./polygon-boolean.js";
import {parseSvgDesign} from "./svg-import.js";
const studioCloudApi=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
const studioCloudState={};
async function studioCloudToken(){const token=await window.barkalmoAuth?.getAccessToken?.();if(!token){if(window.barkalmoAuth?.isConfigured){const u=new URL("/account.html",location.origin);u.searchParams.set("mode","signin");u.searchParams.set("returnTo",location.pathname);location.href=u.href;}throw new Error("Sign in to save Creative Studio work to your Barkalmo account.");}}
async function saveStudioCloud(kind,name,data){await studioCloudToken();const html=JSON.stringify(data);if(html.length>190000)throw new Error("This design is too large for cloud project storage. Reduce imported image sizes or export it locally.");const snapshot={templateId:"barkalmo-creative-studio-"+kind+"-v1",mode:"visual",html,css:"",js:"",contentFields:{kind,product:"creative-studio"},customCodeEnabled:false};const saved=studioCloudState[kind]||JSON.parse(localStorage.getItem("barkalmo.creative-studio."+kind+".cloud")||"null");const result=saved?.projectId?await studioCloudApi.request("/api/v1/builder/projects/"+encodeURIComponent(saved.projectId),{method:"PUT",body:{name,expectedVersion:saved.currentVersion,snapshot}}):await studioCloudApi.request("/api/v1/builder/projects",{method:"POST",body:{name,snapshot}});const project=result.data;studioCloudState[kind]={projectId:project.projectId,currentVersion:project.currentVersion};try{localStorage.setItem("barkalmo.creative-studio."+kind+".cloud",JSON.stringify(studioCloudState[kind]));}catch{}return project;}
async function openStudioCloud(kind,apply){await studioCloudToken();const result=await studioCloudApi.request("/api/v1/builder/projects"),items=(result.data?.items||[]).filter(x=>x.templateId==="barkalmo-creative-studio-"+kind+"-v1");if(!items.length)throw new Error("No saved "+kind+" documents were found in this account.");const choice=Number(prompt("Choose a saved "+kind+" document:\n"+items.map((x,i)=>(i+1)+". "+x.name).join("\n"),"1"));if(!Number.isInteger(choice)||choice<1||choice>items.length)return null;const project=await studioCloudApi.request("/api/v1/builder/projects/"+encodeURIComponent(items[choice-1].projectId));const data=JSON.parse(project.data.html||"{}");studioCloudState[kind]={projectId:project.data.projectId,currentVersion:project.data.currentVersion};try{localStorage.setItem("barkalmo.creative-studio."+kind+".cloud",JSON.stringify(studioCloudState[kind]));}catch{}await apply(data);return project.data;}

const root = document.querySelector("#studio-app");
const state = {
  tab: "cv",
  image: null,
  rotation: 0,
  filter: "none",
  letter: ""
};

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);

function shell() {
  root.innerHTML = `
    <div class="studio-shell">
      <header class="studio-header">
        <a class="studio-brand" href="/"><span class="studio-mark">b</span>barkalmo<span>.</span></a>
        <nav><a href="/">Ecosystem</a><a href="/builder.html">Website builder</a><a class="active" href="/studio.html">Creative Studio</a></nav>
        <span class="studio-plan">Account drafts · plan access</span>
      </header>
      <main class="studio-main">
        <section class="studio-hero">
          <div><span class="studio-eyebrow">CREATE WITH BARKALMO</span><h1>Your ideas, <em>professionally presented.</em></h1><p>Build professional documents, edit images and create layered visual designs in one workspace.</p></div>
          <div class="studio-orbit"><span>CV</span><span>AI</span><span>IMG</span><b>b</b></div>
        </section>
        <div class="studio-tabs" role="tablist" aria-label="Creative tools">
          <button data-tab="cv" class="active" role="tab">CV & Resume</button>
          <button data-tab="letter" role="tab">Application letters</button>
          <button data-tab="image" role="tab">Image editor</button>
          <button data-tab="canvas" role="tab">Design studio</button>
        </div>
        <section id="studio-workspace" class="studio-workspace"></section>
        <p class="studio-footnote">The design canvas supports layers, text, shapes, imported images and PNG / SVG exports. CVs, application letters, layered designs and compressed edited-image snapshots can be saved to your Barkalmo account. Full-resolution media-library sync, AI generation, collaboration, publishing and paid usage controls are still pending.</p>
      </main>
      <footer class="studio-footer"><span>Learn. Innovate. Create.</span><span>© ${new Date().getFullYear()} Barkalmo</span></footer>
    </div>`;
  root.querySelectorAll("[data-tab]").forEach(button => button.addEventListener("click", () => {
    state.tab = button.dataset.tab;
    root.querySelectorAll("[data-tab]").forEach(item => item.classList.toggle("active", item === button));
    renderWorkspace();
  }));
  renderWorkspace();
}

function renderWorkspace() {
  const workspace = root.querySelector("#studio-workspace");
  if (state.tab === "cv") renderCv(workspace);
  if (state.tab === "letter") renderLetter(workspace);
  if (state.tab === "image") renderImage(workspace);
  if (state.tab === "canvas") renderCanvas(workspace);
}

function renderCv(workspace) {
  workspace.innerHTML = `
    <div class="studio-editor">
      <div class="studio-panel">
        <div class="panel-heading"><span>01 / YOUR DETAILS</span><strong>CV & resume builder</strong></div>
        <label>Full name<input id="cv-name" placeholder="Your full name"></label>
        <label>Professional title<input id="cv-role" placeholder="e.g. Data Analyst"></label>
        <div class="two-fields"><label>Email<input id="cv-email" type="email" placeholder="you@example.com"></label><label>Phone<input id="cv-phone" placeholder="+254 ..."></label></div>
        <label>Professional summary<textarea id="cv-summary" rows="4" placeholder="Write a concise professional profile..."></textarea></label>
        <label>Skills <small>Separate with commas</small><input id="cv-skills" placeholder="Excel, Python, Communication"></label>
        <label>Experience<textarea id="cv-experience" rows="4" placeholder="Role, organisation, dates and achievements"></textarea></label>
        <label>Education<textarea id="cv-education" rows="3" placeholder="Qualification, institution and dates"></textarea></label>
        <div class="image-actions"><button id="cv-save" class="studio-secondary">Save draft in this browser</button><button id="cv-restore" class="studio-secondary">Restore saved draft</button><button id="cv-cloud-save" class="studio-secondary">Save to Barkalmo account</button><button id="cv-cloud-open" class="studio-secondary">Open cloud CV</button></div>
        <button id="cv-print" class="studio-primary">Print / save CV as PDF</button>
      </div>
      <div class="studio-preview-wrap"><div class="preview-label">LIVE DOCUMENT PREVIEW <span>A4 layout</span></div>
        <article id="cv-preview" class="cv-paper">
          <h2 id="preview-name">Your Name</h2><h3 id="preview-role">Professional Title</h3>
          <p id="preview-contact" class="cv-contact">Email · Phone</p>
          <section><h4>PROFILE</h4><p id="preview-summary">Your professional summary will appear here.</p></section>
          <section><h4>CORE SKILLS</h4><p id="preview-skills">Your skills will appear here.</p></section>
          <section><h4>EXPERIENCE</h4><p id="preview-experience">Your experience will appear here.</p></section>
          <section><h4>EDUCATION</h4><p id="preview-education">Your education will appear here.</p></section>
        </article>
      </div>
    </div>`;
  const pairs = [["cv-name","preview-name","Your Name"],["cv-role","preview-role","Professional Title"],["cv-summary","preview-summary","Your professional summary will appear here."],["cv-skills","preview-skills","Your skills will appear here."],["cv-experience","preview-experience","Your experience will appear here."],["cv-education","preview-education","Your education will appear here."]];
  for (const [inputId, outputId, fallback] of pairs) {
    workspace.querySelector("#"+inputId).addEventListener("input", event => {
      workspace.querySelector("#"+outputId).textContent = event.target.value.trim() || fallback;
    });
  }
  const updateContact = () => {
    const email=workspace.querySelector("#cv-email").value.trim();
    const phone=workspace.querySelector("#cv-phone").value.trim();
    workspace.querySelector("#preview-contact").textContent=[email,phone].filter(Boolean).join(" · ") || "Email · Phone";
  };
  workspace.querySelector("#cv-email").addEventListener("input",updateContact);
  workspace.querySelector("#cv-phone").addEventListener("input",updateContact);
  const cvFields=["cv-name","cv-role","cv-email","cv-phone","cv-summary","cv-skills","cv-experience","cv-education"];
  workspace.querySelector("#cv-save").addEventListener("click",()=>{
    try{
      const draft=Object.fromEntries(cvFields.map(id=>[id,workspace.querySelector("#"+id).value]));
      localStorage.setItem("barkalmo.creative-studio.cv.v1",JSON.stringify(draft));
      workspace.querySelector("#cv-save").textContent="Saved in this browser";
    }catch{workspace.querySelector("#cv-save").textContent="Browser storage unavailable";}
  });
  workspace.querySelector("#cv-restore").addEventListener("click",()=>{
    try{
      const draft=JSON.parse(localStorage.getItem("barkalmo.creative-studio.cv.v1")||"null");
      if(!draft){workspace.querySelector("#cv-restore").textContent="No saved draft";return;}
      for(const id of cvFields){if(typeof draft[id]==="string")workspace.querySelector("#"+id).value=draft[id];}
      for(const [inputId,outputId,fallback] of pairs){
        workspace.querySelector("#"+outputId).textContent=workspace.querySelector("#"+inputId).value.trim()||fallback;
      }
      updateContact();
      workspace.querySelector("#cv-restore").textContent="Draft restored";
    }catch{workspace.querySelector("#cv-restore").textContent="Could not restore draft";}
  });
  workspace.querySelector("#cv-cloud-save").addEventListener("click",async()=>{try{const data=Object.fromEntries(cvFields.map(id=>[id,workspace.querySelector("#"+id).value]));const project=await saveStudioCloud("cv",(data["cv-name"]||"Professional")+" CV",data);workspace.querySelector("#cv-cloud-save").textContent="Saved to account · v"+project.currentVersion;}catch(error){alert(error.message||"Cloud save failed.");}});
  workspace.querySelector("#cv-cloud-open").addEventListener("click",async()=>{try{const project=await openStudioCloud("cv",data=>{for(const id of cvFields)if(typeof data[id]==="string")workspace.querySelector("#"+id).value=data[id];for(const [inputId,outputId,fallback] of pairs)workspace.querySelector("#"+outputId).textContent=workspace.querySelector("#"+inputId).value.trim()||fallback;updateContact();});if(project)workspace.querySelector("#cv-cloud-open").textContent="Loaded from account";}catch(error){alert(error.message||"Could not open cloud CV.");}});
  workspace.querySelector("#cv-print").addEventListener("click", () => window.print());
}

function renderLetter(workspace) {
  workspace.innerHTML = `
    <div class="letter-layout">
      <div class="studio-panel">
        <div class="panel-heading"><span>02 / APPLICATION SUPPORT</span><strong>Application letter assistant</strong></div>
        <label>Your name<input id="letter-name" placeholder="Full name"></label>
        <label>Position applied for<input id="letter-position" placeholder="Job title"></label>
        <label>Organisation<input id="letter-company" placeholder="Company or institution"></label>
        <label>Relevant experience and skills<textarea id="letter-experience" rows="6" placeholder="Share your real qualifications, experience and achievements."></textarea></label>
        <label>Why are you interested?<textarea id="letter-reason" rows="4" placeholder="What attracts you to this opportunity?"></textarea></label>
        <button id="letter-outline" class="studio-primary">Prepare editable letter draft</button>
        <div class="image-actions"><button id="letter-cloud-save" class="studio-secondary">Save to Barkalmo account</button><button id="letter-cloud-open" class="studio-secondary">Open cloud letter</button></div>
        <p class="studio-note">This creates a structured, editable starter draft. AI-powered generation will be connected through Barkalmo AI after its authenticated API is configured. Review every claim before sending.</p>
      </div>
      <div class="studio-panel letter-output"><div class="panel-heading"><span>YOUR DOCUMENT</span><strong>Editable application letter</strong></div>
        <textarea id="letter-output" rows="22" placeholder="Your draft will appear here. You can edit it before copying or exporting."></textarea>
        <div class="letter-actions"><button id="letter-copy" class="studio-secondary">Copy letter</button><button id="letter-print" class="studio-secondary">Print / save PDF</button></div>
        <p id="letter-status" class="studio-note" role="status">No AI provider is connected yet. This tool will not invent qualifications or work history.</p>
      </div>
    </div>`;
  workspace.querySelector("#letter-outline").addEventListener("click", () => {
    const name=workspace.querySelector("#letter-name").value.trim();
    const position=workspace.querySelector("#letter-position").value.trim();
    const company=workspace.querySelector("#letter-company").value.trim();
    const experience=workspace.querySelector("#letter-experience").value.trim();
    const reason=workspace.querySelector("#letter-reason").value.trim();
    if (!name || !position || !company || !experience) {
      workspace.querySelector("#letter-status").textContent="Please provide your name, position, organisation and genuine experience before preparing the draft.";
      return;
    }
    state.letter = `Dear Hiring Manager,

I am writing to apply for the ${position} position at ${company}. I am interested in this opportunity because ${reason || "it aligns with my professional interests and career direction"}.

My relevant experience and skills include:
${experience}

I would welcome the opportunity to discuss how my background and capabilities could contribute to your organisation. Thank you for considering my application.

Yours faithfully,
${name}`;
    workspace.querySelector("#letter-output").value=state.letter;
    workspace.querySelector("#letter-status").textContent="Starter draft prepared locally. It is not AI-generated; edit it carefully and ensure every statement is accurate.";
  });
  const letterFields=["letter-name","letter-position","letter-company","letter-experience","letter-reason"];
  workspace.querySelector("#letter-cloud-save").addEventListener("click",async()=>{
    const data={fields:Object.fromEntries(letterFields.map(id=>[id,workspace.querySelector("#"+id).value])),letter:workspace.querySelector("#letter-output").value};
    if(!data.letter.trim()){workspace.querySelector("#letter-status").textContent="Prepare or enter a letter before saving.";return;}
    try{const project=await saveStudioCloud("letter",(data.fields["letter-position"]||"Application")+" letter",data);workspace.querySelector("#letter-status").textContent="Saved to your Barkalmo account · version "+project.currentVersion;}
    catch(error){workspace.querySelector("#letter-status").textContent=error.message||"Cloud save failed. Your current letter remains available in this browser.";}
  });
  workspace.querySelector("#letter-cloud-open").addEventListener("click",async()=>{
    try{const project=await openStudioCloud("letter",data=>{
      if(!data||typeof data!=="object"||!data.fields||typeof data.letter!=="string")throw new Error("Saved letter snapshot is invalid.");
      for(const id of letterFields)workspace.querySelector("#"+id).value=typeof data.fields[id]==="string"?data.fields[id]:"";
      workspace.querySelector("#letter-output").value=data.letter;state.letter=data.letter;
    });
    if(project)workspace.querySelector("#letter-status").textContent="Letter restored from your Barkalmo account · version "+project.currentVersion;}
    catch(error){workspace.querySelector("#letter-status").textContent=error.message||"Could not open cloud letter.";}
  });
  workspace.querySelector("#letter-copy").addEventListener("click", async () => {
    const output=workspace.querySelector("#letter-output");
    if (!output.value.trim()) return;
    try { await navigator.clipboard.writeText(output.value); workspace.querySelector("#letter-status").textContent="Letter copied."; }
    catch { output.select(); workspace.querySelector("#letter-status").textContent="Select the letter and copy it manually."; }
  });
  workspace.querySelector("#letter-print").addEventListener("click", () => {
    const text=workspace.querySelector("#letter-output").value;
    if (!text.trim()) return;
    const win=window.open("","_blank");
    if (win) win.opener = null;
    if (!win) { workspace.querySelector("#letter-status").textContent="Allow pop-ups to print the letter."; return; }
    const pre=win.document.createElement("pre");
    pre.textContent=text;
    pre.style.cssText="white-space:pre-wrap;font:12pt/1.7 Georgia,serif;max-width:760px;margin:60px auto;padding:0 30px;color:#172536";
    win.document.body.append(pre);
    win.document.title="Application letter";
    win.print();
  });
}


const design = { width:1200,height:800,background:"#ffffff",layers:[],selected:null,history:[],historyIndex:-1 };
const cloneDesign=()=>JSON.parse(JSON.stringify({width:design.width,height:design.height,background:design.background,layers:design.layers,selected:design.selected}));
function renderCanvas(workspace){
 workspace.innerHTML=`
 <div class="design-layout">
  <aside class="design-tools">
   <div class="panel-heading"><span>04 / VISUAL DESIGN</span><strong>Creative canvas</strong></div>
   <label>Start from a format<select id="design-preset"><option value="custom">Custom canvas</option><option value="1200x800">Presentation · 3:2</option><option value="1080x1080">Social post · square</option><option value="1080x1920">Story / reel cover</option><option value="1920x1080">Widescreen presentation</option><option value="794x1123">A4 poster</option></select></label>
   <label>Design template<select id="design-template"><option value="">Choose a starter layout</option><option value="business-flyer">Business flyer</option><option value="social-post">Social media post</option><option value="quote-card">Quote card</option><option value="profile-banner">Professional profile banner</option></select></label><button id="design-apply-template" class="studio-secondary">Apply starter template</button>
   <div class="design-control-grid"><label>Width<input id="design-width" type="number" min="320" max="3000" value="1200"></label><label>Height<input id="design-height" type="number" min="320" max="3000" value="800"></label></div>
   <label>Canvas background<input id="design-background" type="color" value="#ffffff"></label>
   <div class="design-divider"></div>
   <label>Text content<input id="design-text" placeholder="Add a heading or caption"></label>
   <div class="design-control-grid"><label>Font size<input id="design-font-size" type="number" min="8" max="220" value="64"></label><label>Text colour<input id="design-color" type="color" value="#172b4d"></label></div>
   <label>Font family<select id="design-font"><option>Arial</option><option>Georgia</option><option>Verdana</option><option>Trebuchet MS</option><option>Courier New</option></select></label>
   <div class="design-control-grid"><label>Alignment<select id="design-align"><option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option></select></label><label>Weight<select id="design-weight"><option value="400">Regular</option><option value="600" selected>Semibold</option><option value="700">Bold</option></select></label></div>
   <label>Selected layer opacity<input id="design-opacity" type="range" min="10" max="100" value="100"></label>
   <label>Selected layer rotation<input id="design-rotation" type="range" min="-180" max="180" step="1" value="0"></label>
   <button id="design-add-text" class="studio-primary">Add text</button>
   <div class="design-control-grid"><button id="design-add-rect" class="studio-secondary">Rectangle</button><button id="design-add-circle" class="studio-secondary">Circle</button><button id="design-add-triangle" class="studio-secondary">Triangle</button><button id="design-add-star" class="studio-secondary">Star</button><button id="design-add-line" class="studio-secondary">Line</button><button id="design-add-image" class="studio-secondary">Add image</button></div>
   <div class="design-divider"></div><strong class="studio-note">VECTOR PATH TOOLS</strong><div class="design-control-grid"><button id="design-pen-tool" class="studio-secondary" aria-pressed="false">Pen tool</button><button id="design-finish-path" class="studio-secondary" disabled>Finish path</button><button id="design-node-tool" class="studio-secondary" aria-pressed="false">Edit nodes</button><button id="design-smooth-path" class="studio-secondary">Add curve handles</button></div>
   <div class="design-divider"></div><strong class="studio-note">BOOLEAN PATH OPERATIONS</strong><label>First closed path<select id="design-boolean-a"><option value="">Choose first path</option></select></label><label>Second closed path<select id="design-boolean-b"><option value="">Choose second path</option></select></label><div class="design-control-grid"><button id="design-boolean-union" class="studio-secondary">Union</button><button id="design-boolean-subtract" class="studio-secondary">Subtract</button><button id="design-boolean-intersect" class="studio-secondary">Intersect</button></div><p id="design-boolean-status" class="studio-note" role="status">Choose two closed straight-sided paths. Results are added as a new editable path.</p>
   <input id="design-image-file" type="file" accept="image/png,image/jpeg,image/webp" hidden>
   <div class="design-divider"></div>
   <div class="design-control-grid"><button id="design-undo" class="studio-secondary">↶ Undo</button><button id="design-redo" class="studio-secondary">↷ Redo</button></div>
   <div class="design-control-grid"><button id="design-duplicate" class="studio-secondary">Duplicate</button><button id="design-delete" class="studio-secondary">Delete layer</button></div>
   <div class="design-control-grid"><button id="design-front" class="studio-secondary">Bring forward</button><button id="design-back" class="studio-secondary">Send backward</button></div>
   <div class="design-divider"></div>
   <button id="design-save" class="studio-secondary">Save design in this browser</button>
   <button id="design-cloud-save" class="studio-secondary">Save to Barkalmo account</button>
   <button id="design-cloud-open" class="studio-secondary">Open cloud design</button>
   <button id="design-restore" class="studio-secondary">Restore saved design</button>
   <button id="design-export-png" class="studio-primary">Export PNG</button>
   <button id="design-export-svg" class="studio-secondary">Export SVG</button>
   <button id="design-import-svg" class="studio-secondary">Import SVG as editable layers</button>
   <input id="design-svg-file" type="file" accept=".svg,image/svg+xml" hidden>
   <p class="studio-note">Drag layers to position them. Use Pen tool to create paths, Finish path to close them, and Edit nodes to reshape individual points. SVG export preserves vector paths.</p>
  </aside>
  <section class="design-workarea">
   <div class="design-toolbar"><span id="design-size-label">1200 × 800 px</span><span id="design-tool-status" role="status">Select a layer or choose Pen tool to draw a vector path.</span></div>
   <div class="design-stage"><canvas id="design-canvas" width="1200" height="800"></canvas></div>
   <div class="design-layers"><strong>Layers</strong><div id="design-layer-list"></div></div>
  </section>
 </div>`;
 const canvas=workspace.querySelector("#design-canvas"),ctx=canvas.getContext("2d"),imageCache=new Map();
 const selected=()=>design.layers.find(x=>x.id===design.selected)||null;
 const record=()=>{design.history=design.history.slice(0,design.historyIndex+1);design.history.push(cloneDesign());if(design.history.length>40)design.history.shift();design.historyIndex=design.history.length-1;};
 const applySnapshot=s=>{const document=validateCreativeDesignSnapshot(s);design.width=document.width;design.height=document.height;design.background=document.background;design.layers=document.layers;design.selected=document.selected;sync();};
 const sync=()=>{canvas.width=design.width;canvas.height=design.height;workspace.querySelector("#design-width").value=design.width;workspace.querySelector("#design-height").value=design.height;workspace.querySelector("#design-background").value=design.background;workspace.querySelector("#design-size-label").textContent=design.width+" × "+design.height+" px";draw();renderLayers();};
 const draw=()=>{
  ctx.clearRect(0,0,canvas.width,canvas.height);ctx.fillStyle=design.background;ctx.fillRect(0,0,canvas.width,canvas.height);
  for(const layer of design.layers){
   if(layer.visible===false)continue;
   ctx.save();const layerBounds=bounds(layer),centerX=layerBounds.x+layerBounds.w/2,centerY=layerBounds.y+layerBounds.h/2;ctx.translate(centerX,centerY);ctx.rotate((layer.rotation||0)*Math.PI/180);ctx.translate(-centerX,-centerY);ctx.globalAlpha=layer.opacity??1;ctx.fillStyle=layer.color||"#172b4d";ctx.strokeStyle=layer.color||"#172b4d";ctx.lineWidth=layer.strokeWidth||5;
   if(layer.type==="text"){ctx.font=(layer.fontWeight||"600")+" "+layer.fontSize+"px "+layer.fontFamily;ctx.textAlign=layer.align||"left";ctx.textBaseline="top";String(layer.text||"").split("\n").forEach((line,i)=>ctx.fillText(line,layer.x,layer.y+i*layer.fontSize*1.2));}
   if(layer.type==="rect"){ctx.fillRect(layer.x,layer.y,layer.width,layer.height);if(layer.outline){ctx.strokeRect(layer.x,layer.y,layer.width,layer.height);}}
   if(layer.type==="circle"){ctx.beginPath();ctx.arc(layer.x,layer.y,layer.radius,0,Math.PI*2);ctx.fill();}
   if(layer.type==="triangle"||layer.type==="star"){const pts=layer.type==="triangle"?[[layer.x+layer.width/2,layer.y],[layer.x+layer.width,layer.y+layer.height],[layer.x,layer.y+layer.height]]:Array.from({length:10},(_,i)=>{const a=-Math.PI/2+i*Math.PI/5,r=i%2?layer.height*.22:layer.height*.48;return[layer.x+layer.width/2+Math.cos(a)*r,layer.y+layer.height/2+Math.sin(a)*r]});ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();ctx.fill();}
   if(layer.type==="line"){ctx.beginPath();ctx.moveTo(layer.x,layer.y);ctx.lineTo(layer.x2,layer.y2);ctx.stroke();}
   if(layer.type==="path"&&Array.isArray(layer.points)&&layer.points.length){ctx.beginPath();ctx.moveTo(layer.points[0].x,layer.points[0].y);for(let i=1;i<layer.points.length;i++){const prev=layer.points[i-1],next=layer.points[i];if(prev.out||next.in)ctx.bezierCurveTo(prev.out?.x??prev.x,prev.out?.y??prev.y,next.in?.x??next.x,next.in?.y??next.y,next.x,next.y);else ctx.lineTo(next.x,next.y);}if(layer.closed){const last=layer.points[layer.points.length-1],first=layer.points[0];if(last.out||first.in)ctx.bezierCurveTo(last.out?.x??last.x,last.out?.y??last.y,first.in?.x??first.x,first.in?.y??first.y,first.x,first.y);ctx.closePath();}ctx.stroke();if(layer.closed)ctx.fill();if(layer.id===design.selected&&nodeMode){ctx.save();ctx.setLineDash([4,4]);ctx.strokeStyle="#e28b36";ctx.fillStyle="#fff";for(const p of layer.points){for(const h of ["in","out"]){if(p[h]){ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p[h].x,p[h].y);ctx.stroke();ctx.beginPath();ctx.arc(p[h].x,p[h].y,5,0,Math.PI*2);ctx.fill();ctx.stroke();}}ctx.beginPath();ctx.arc(p.x,p.y,4,0,Math.PI*2);ctx.fill();ctx.stroke();}ctx.restore();}}
   if(layer.type==="image"&&layer.src){let img=imageCache.get(layer.id);if(img&&img.complete&&img.naturalWidth)ctx.drawImage(img,layer.x,layer.y,layer.width,layer.height);else if(!img){img=new Image();imageCache.set(layer.id,img);img.onload=()=>draw();img.src=layer.src;}}
   ctx.restore();
   if(layer.id===design.selected){ctx.save();ctx.strokeStyle="#287bd1";ctx.lineWidth=3;ctx.setLineDash([9,6]);const b=bounds(layer);ctx.strokeRect(b.x-7,b.y-7,b.w+14,b.h+14);ctx.restore();}
  }
 };
 const bounds=l=>{if(l.type==="path"&&Array.isArray(l.points)&&l.points.length){const all=l.points.flatMap(p=>[p,p.in,p.out].filter(Boolean)),xs=all.map(p=>p.x),ys=all.map(p=>p.y),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);return{x:minX,y:minY,w:Math.max(1,maxX-minX),h:Math.max(1,maxY-minY)};}if(l.type==="rect"||l.type==="image"||l.type==="triangle"||l.type==="star")return{x:l.x,y:l.y,w:l.width,h:l.height};if(l.type==="circle")return{x:l.x-l.radius,y:l.y-l.radius,w:l.radius*2,h:l.radius*2};if(l.type==="line")return{x:Math.min(l.x,l.x2),y:Math.min(l.y,l.y2),w:Math.abs(l.x2-l.x),h:Math.abs(l.y2-l.y)};ctx.save();ctx.font=(l.fontWeight||"600")+" "+l.fontSize+"px "+l.fontFamily;const w=Math.max(40,...String(l.text||"").split("\n").map(x=>ctx.measureText(x).width));ctx.restore();return{x:l.align==="center"?l.x-w/2:l.align==="right"?l.x-w:l.x,y:l.y,w,h:l.fontSize*1.25*Math.max(1,String(l.text||"").split("\n").length)};};
 const hit=(x,y)=>{for(let i=design.layers.length-1;i>=0;i--){const layer=design.layers[i];if(layer.visible===false)continue;const b=bounds(layer),cx=b.x+b.w/2,cy=b.y+b.h/2,angle=-(layer.rotation||0)*Math.PI/180,dx=x-cx,dy=y-cy,localX=cx+dx*Math.cos(angle)-dy*Math.sin(angle),localY=cy+dx*Math.sin(angle)+dy*Math.cos(angle);if(localX>=b.x-8&&localX<=b.x+b.w+8&&localY>=b.y-8&&localY<=b.y+b.h+8)return layer;}return null;};
 const refreshBooleanChoices=()=>{for(const id of ["design-boolean-a","design-boolean-b"]){const select=workspace.querySelector("#"+id),previous=select.value,paths=design.layers.filter(l=>l.type==="path"&&l.closed&&l.points.length>=3&&!l.points.some(p=>p.in||p.out));select.innerHTML='<option value="">Choose '+(id.endsWith("-a")?"first":"second")+' path</option>'+paths.map(p=>'<option value="'+escapeHtml(p.id)+'">'+escapeHtml(p.name||p.id)+'</option>').join("");if(paths.some(p=>p.id===previous))select.value=previous;}};
 const renderLayers=()=>{const box=workspace.querySelector("#design-layer-list");box.innerHTML=design.layers.map(l=>'<div class="design-layer-row"><button class="design-layer '+(l.id===design.selected?'selected':'')+'" data-layer="'+escapeHtml(l.id)+'">'+l.type.toUpperCase()+' · '+escapeHtml(l.name||l.text||l.id)+'</button><button type="button" class="design-layer-state" data-layer-action="visibility" data-layer="'+escapeHtml(l.id)+'">'+(l.visible===false?'Show':'Hide')+'</button><button type="button" class="design-layer-state" data-layer-action="lock" data-layer="'+escapeHtml(l.id)+'">'+(l.locked?'Unlock':'Lock')+'</button></div>').reverse().join("")||'<span class="studio-note">No layers yet.</span>';refreshBooleanChoices();};
 const add=(layer)=>{layer.id="layer-"+Math.random().toString(36).slice(2,11);design.layers.push(layer);design.selected=layer.id;record();sync();};
 const download=(blob,name)=>{const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);};
 const selectedText=()=>{const l=selected();if(!l)return;workspace.querySelector("#design-color").value=l.color||"#172b4d";workspace.querySelector("#design-opacity").value=Math.round((l.opacity??1)*100);workspace.querySelector("#design-rotation").value=Math.max(-180,Math.min(180,l.rotation||0));if(l.type==="text"){workspace.querySelector("#design-text").value=l.text;workspace.querySelector("#design-font-size").value=l.fontSize;workspace.querySelector("#design-font").value=l.fontFamily;workspace.querySelector("#design-align").value=l.align||"left";workspace.querySelector("#design-weight").value=l.fontWeight||"600";}};
 workspace.querySelector("#design-apply-template").onclick=()=>{
  const choice=workspace.querySelector("#design-template").value;if(!choice)return alert("Choose a starter template.");
  const templates={
   "business-flyer":{width:1200,height:1600,background:"#f4efe5",layers:[{type:"rect",name:"Accent panel",x:0,y:0,width:1200,height:430,color:"#173d56"},{type:"text",name:"Business headline",text:"YOUR BUSINESS",x:90,y:105,fontSize:92,fontFamily:"Arial",fontWeight:"700",color:"#ffffff"},{type:"text",name:"Flyer subtitle",text:"Ideas into impact.",x:95,y:560,fontSize:58,fontFamily:"Georgia",color:"#173d56"},{type:"text",name:"Details",text:"Services · Experience · Contact",x:95,y:680,fontSize:32,fontFamily:"Arial",color:"#536b7b"}]},
   "social-post":{width:1080,height:1080,background:"#101e35",layers:[{type:"circle",name:"Decorative circle",x:850,y:180,radius:260,color:"#315f7c"},{type:"text",name:"Social headline",text:"MAKE IT\nMATTER.",x:90,y:250,fontSize:120,fontFamily:"Arial",fontWeight:"700",color:"#ffffff"},{type:"text",name:"Social caption",text:"Share your next big idea.",x:100,y:650,fontSize:38,fontFamily:"Georgia",color:"#a8d9e7"}]},
   "quote-card":{width:1080,height:1080,background:"#efe3d1",layers:[{type:"rect",name:"Border",x:45,y:45,width:990,height:990,color:"#efe3d1",outline:true,strokeWidth:4},{type:"text",name:"Quote",text:"“Great work\nstarts with\ncuriosity.”",x:120,y:230,fontSize:94,fontFamily:"Georgia",fontWeight:"600",color:"#473b32"},{type:"text",name:"Attribution",text:"— YOUR NAME",x:130,y:760,fontSize:30,fontFamily:"Arial",color:"#9a624a"}]},
   "profile-banner":{width:1600,height:600,background:"#0c2437",layers:[{type:"circle",name:"Banner accent",x:1370,y:270,radius:260,color:"#245b70"},{type:"text",name:"Profile name",text:"YOUR NAME",x:100,y:170,fontSize:104,fontFamily:"Arial",fontWeight:"700",color:"#ffffff"},{type:"text",name:"Professional title",text:"Your profession · Your impact",x:108,y:330,fontSize:42,fontFamily:"Georgia",color:"#a8d9e7"}]}
  };
  const t=templates[choice];if(!t)return;design.width=t.width;design.height=t.height;design.background=t.background;design.layers=t.layers.map((l,i)=>({...l,id:"layer-template-"+i}));design.selected=design.layers.at(-1)?.id||null;record();sync();
 };
 workspace.querySelector("#design-add-text").onclick=()=>{const text=workspace.querySelector("#design-text").value.trim();if(!text)return alert("Enter text first.");add({type:"text",name:"Text",text,x:90,y:90,fontSize:Number(workspace.querySelector("#design-font-size").value)||64,fontFamily:workspace.querySelector("#design-font").value,color:workspace.querySelector("#design-color").value,align:workspace.querySelector("#design-align").value,fontWeight:workspace.querySelector("#design-weight").value});};
 workspace.querySelector("#design-add-rect").onclick=()=>add({type:"rect",name:"Rectangle",x:100,y:100,width:320,height:180,color:workspace.querySelector("#design-color").value});
 workspace.querySelector("#design-add-circle").onclick=()=>add({type:"circle",name:"Circle",x:260,y:250,radius:100,color:workspace.querySelector("#design-color").value});
 workspace.querySelector("#design-add-triangle").onclick=()=>add({type:"triangle",name:"Triangle",x:120,y:120,width:300,height:260,color:workspace.querySelector("#design-color").value});
 workspace.querySelector("#design-add-star").onclick=()=>add({type:"star",name:"Star",x:120,y:120,width:300,height:300,color:workspace.querySelector("#design-color").value});
 workspace.querySelector("#design-add-line").onclick=()=>add({type:"line",name:"Line",x:100,y:100,x2:500,y2:100,color:workspace.querySelector("#design-color").value});
 let penMode=false,nodeMode=false,nodeDrag=null;
 const penButton=workspace.querySelector("#design-pen-tool"),nodeButton=workspace.querySelector("#design-node-tool"),finishButton=workspace.querySelector("#design-finish-path"),smoothButton=workspace.querySelector("#design-smooth-path"),toolStatus=workspace.querySelector("#design-tool-status");
 const setToolStatus=()=>{const path=selected()?.type==="path"?selected():null;penButton.setAttribute("aria-pressed",String(penMode));nodeButton.setAttribute("aria-pressed",String(nodeMode));finishButton.disabled=!penMode||!path||path.points.length<2;toolStatus.textContent=penMode?"Pen tool: tap the canvas to add points, then Finish path.":nodeMode?"Node editor: drag a point on the selected path.":"Select a layer or choose Pen tool to draw a vector path.";};
 penButton.onclick=()=>{penMode=!penMode;nodeMode=false;canvas.style.cursor=penMode?"crosshair":"default";setToolStatus();};
 nodeButton.onclick=()=>{nodeMode=!nodeMode;penMode=false;canvas.style.cursor=nodeMode?"move":"default";setToolStatus();};
 smoothButton.onclick=()=>{const path=selected();if(path?.type!=="path"||path.points.length<2)return;const pts=path.points;for(let i=0;i<pts.length;i++){const prev=pts[Math.max(0,i-1)],next=pts[Math.min(pts.length-1,i+1)],dx=(next.x-prev.x)/6,dy=(next.y-prev.y)/6;pts[i].in={x:pts[i].x-dx,y:pts[i].y-dy};pts[i].out={x:pts[i].x+dx,y:pts[i].y+dy};}record();nodeMode=true;penMode=false;canvas.style.cursor="move";draw();setToolStatus();}; 
 const runBoolean=operation=>{const a=design.layers.find(l=>l.id===workspace.querySelector("#design-boolean-a").value),b=design.layers.find(l=>l.id===workspace.querySelector("#design-boolean-b").value),status=workspace.querySelector("#design-boolean-status");if(!a||!b||a.id===b.id){status.textContent="Choose two different closed paths.";return;}try{const points=booleanPolygonPaths(a.points,b.points,operation);if(points.length<3){status.textContent="The result is empty; the source paths were left unchanged.";return;}add({type:"path",name:"Boolean "+operation,x:points[0].x,y:points[0].y,points,closed:true,color:a.color||"#172b4d",strokeWidth:a.strokeWidth||5});status.textContent="Created a new "+operation+" path. Original paths remain editable.";workspace.querySelector("#design-node-tool").click();}catch(error){status.textContent=error.message||"This boolean operation could not be completed.";}}; 
 workspace.querySelector("#design-boolean-union").onclick=()=>runBoolean("union");workspace.querySelector("#design-boolean-subtract").onclick=()=>runBoolean("subtract");workspace.querySelector("#design-boolean-intersect").onclick=()=>runBoolean("intersect");
 finishButton.onclick=()=>{const path=selected();if(!path||path.type!=="path"||path.points.length<2)return;path.closed=path.points.length>=3;record();draw();renderLayers();setToolStatus();};
 workspace.querySelector("#design-import-svg").onclick=()=>workspace.querySelector("#design-svg-file").click();
 workspace.querySelector("#design-svg-file").onchange=async e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;if(file.size>1024*1024){alert("Choose an SVG file smaller than 1 MB.");return;}try{const source=await file.text(),layers=parseSvgDesign(source,undefined,{width:design.width,height:design.height});if(design.layers.length+layers.length>100)throw new Error("This document can contain at most 100 layers.");const next=validateCreativeDesignSnapshot({...cloneDesign(),layers:[...design.layers,...layers],selected:layers.at(-1)?.id||design.selected});design.layers=next.layers;design.selected=next.selected;record();sync();workspace.querySelector("#design-tool-status").textContent="Imported "+layers.length+" editable SVG vector layers.";}catch(error){alert(error.message||"This SVG could not be imported safely.");}};
 workspace.querySelector("#design-add-image").onclick=()=>workspace.querySelector("#design-image-file").click();
 workspace.querySelector("#design-image-file").onchange=e=>{const file=e.target.files?.[0];if(!file)return;if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>3*1024*1024)return alert("Choose a PNG, JPEG or WebP image up to 3 MB.");const reader=new FileReader();reader.onload=()=>{const img=new Image();img.onload=()=>{const scale=Math.min(1,900/Math.max(img.width,img.height)),w=Math.max(1,Math.round(img.width*scale)),h=Math.max(1,Math.round(img.height*scale)),compressed=document.createElement("canvas");compressed.width=w;compressed.height=h;compressed.getContext("2d").drawImage(img,0,0,w,h);const src=compressed.toDataURL("image/webp",0.68);add({type:"image",name:file.name,src,x:80,y:80,width:Math.min(520,w),height:Math.min(420,h)});};img.src=reader.result;};reader.readAsDataURL(file);};
 workspace.querySelector("#design-background").oninput=e=>{design.background=e.target.value;draw();};workspace.querySelector("#design-background").onchange=()=>record();
 workspace.querySelector("#design-width").onchange=e=>{const n=Math.max(320,Math.min(3000,Number(e.target.value)||1200));design.width=n;record();sync();};
 workspace.querySelector("#design-height").onchange=e=>{const n=Math.max(320,Math.min(3000,Number(e.target.value)||800));design.height=n;record();sync();};
 workspace.querySelector("#design-preset").onchange=e=>{const v=e.target.value;if(v==="custom")return;const [w,h]=v.split("x").map(Number);design.width=w;design.height=h;record();sync();};
 workspace.querySelector("#design-undo").onclick=()=>{if(design.historyIndex<=0)return;design.historyIndex--;applySnapshot(design.history[design.historyIndex]);};
 workspace.querySelector("#design-redo").onclick=()=>{if(design.historyIndex>=design.history.length-1)return;design.historyIndex++;applySnapshot(design.history[design.historyIndex]);};
 workspace.querySelector("#design-delete").onclick=()=>{if(!selected())return;design.layers=design.layers.filter(x=>x.id!==design.selected);design.selected=null;record();sync();};
 workspace.querySelector("#design-duplicate").onclick=()=>{const l=selected();if(!l)return;const copy={...l,id:undefined,name:(l.name||l.type)+" copy",x:l.x+30,y:l.y+30};add(copy);};
 workspace.querySelector("#design-front").onclick=()=>{const i=design.layers.findIndex(x=>x.id===design.selected);if(i<0||i===design.layers.length-1)return;const [l]=design.layers.splice(i,1);design.layers.push(l);record();sync();};
 workspace.querySelector("#design-back").onclick=()=>{const i=design.layers.findIndex(x=>x.id===design.selected);if(i<=0)return;const [l]=design.layers.splice(i,1);design.layers.unshift(l);record();sync();};
 workspace.querySelector("#design-save").onclick=()=>{try{localStorage.setItem("barkalmo.creative-studio.design.v1",JSON.stringify(cloneDesign()));workspace.querySelector("#design-save").textContent="Saved in this browser";}catch{alert("This design is too large for browser storage. Export the PNG or reduce image sizes.");}};
 workspace.querySelector("#design-restore").onclick=()=>{try{const s=JSON.parse(localStorage.getItem("barkalmo.creative-studio.design.v1")||"null");if(!s)return alert("No saved design found.");record();applySnapshot(s);}catch{alert("Saved design could not be restored.");}};
 workspace.querySelector("#design-cloud-save").onclick=async()=>{try{const project=await saveStudioCloud("design","Creative Studio Design",cloneDesign());workspace.querySelector("#design-cloud-save").textContent="Saved to account · v"+project.currentVersion;}catch(error){alert(error.message||"Cloud design save failed.");}};
 workspace.querySelector("#design-cloud-open").onclick=async()=>{try{const project=await openStudioCloud("design",saved=>{if(!saved||!Array.isArray(saved.layers))throw new Error("Saved design snapshot is invalid.");applySnapshot(saved);record();});if(project)workspace.querySelector("#design-cloud-open").textContent="Loaded from account";}catch(error){alert(error.message||"Could not open cloud design.");}};
 workspace.querySelector("#design-export-png").onclick=async()=>{await Promise.all(design.layers.filter(l=>l.type==="image"&&l.src).map(l=>new Promise(resolve=>{let img=imageCache.get(l.id);if(img&&img.complete&&img.naturalWidth)return resolve();if(!img){img=new Image();imageCache.set(l.id,img);}img.onload=resolve;img.onerror=resolve;img.src=l.src;})));draw();canvas.toBlob(blob=>blob&&download(blob,"barkalmo-design.png"),"image/png");};
 workspace.querySelector("#design-export-svg").onclick=()=>{
  const esc=s=>String(s??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  const elements=design.layers.filter(l=>l.visible!==false).map(l=>{
   const opacity=Math.max(0,Math.min(1,l.opacity??1));let shape="";
   if(l.type==="text")shape='<text x="'+l.x+'" y="'+l.y+'" fill="'+esc(l.color)+'" font-family="'+esc(l.fontFamily)+'" font-size="'+l.fontSize+'" text-anchor="'+(l.align||"left")+'" font-weight="'+(l.fontWeight||600)+'">'+String(l.text||"").split("\n").map((t,i)=>'<tspan x="'+l.x+'" dy="'+(i?l.fontSize*1.2:0)+'">'+esc(t)+'</tspan>').join("")+'</text>';
   else if(l.type==="rect")shape='<rect x="'+l.x+'" y="'+l.y+'" width="'+l.width+'" height="'+l.height+'" fill="'+esc(l.color)+'"/>';
   else if(l.type==="circle")shape='<circle cx="'+l.x+'" cy="'+l.y+'" r="'+l.radius+'" fill="'+esc(l.color)+'"/>';
   else if(l.type==="triangle"||l.type==="star"){const pts=l.type==="triangle"?[[l.x+l.width/2,l.y],[l.x+l.width,l.y+l.height],[l.x,l.y+l.height]]:Array.from({length:10},(_,i)=>{const a=-Math.PI/2+i*Math.PI/5,r=i%2?l.height*.22:l.height*.48;return[l.x+l.width/2+Math.cos(a)*r,l.y+l.height/2+Math.sin(a)*r]});shape='<polygon points="'+pts.map(p=>p.join(",")).join(" ")+'" fill="'+esc(l.color)+'"/>';}
   else if(l.type==="line")shape='<line x1="'+l.x+'" y1="'+l.y+'" x2="'+l.x2+'" y2="'+l.y2+'" stroke="'+esc(l.color)+'" stroke-width="'+(l.strokeWidth||5)+'"/>';
   else if(l.type==="path"&&Array.isArray(l.points)&&l.points.length){let d="M"+l.points[0].x+" "+l.points[0].y;for(let i=1;i<l.points.length;i++){const a=l.points[i-1],b=l.points[i];d+=(a.out||b.in)?" C"+(a.out?.x??a.x)+" "+(a.out?.y??a.y)+" "+(b.in?.x??b.x)+" "+(b.in?.y??b.y)+" "+b.x+" "+b.y:" L"+b.x+" "+b.y;}if(l.closed){const a=l.points[l.points.length-1],b=l.points[0];d+=(a.out||b.in)?" C"+(a.out?.x??a.x)+" "+(a.out?.y??a.y)+" "+(b.in?.x??b.x)+" "+(b.in?.y??b.y)+" "+b.x+" "+b.y:"";d+=" Z";}shape='<path d="'+d+'" fill="'+(l.closed?esc(l.color):"none")+'" stroke="'+esc(l.color)+'" stroke-width="'+(l.strokeWidth||5)+'" stroke-linecap="round" stroke-linejoin="round"/>';}
   else if(l.type==="image")shape='<image href="'+esc(l.src)+'" x="'+l.x+'" y="'+l.y+'" width="'+l.width+'" height="'+l.height+'" preserveAspectRatio="none"/>';
   const box=bounds(l),cx=box.x+box.w/2,cy=box.y+box.h/2,rotation=Number(l.rotation)||0;return shape?'<g opacity="'+opacity+'" transform="rotate('+rotation+' '+cx+' '+cy+')">'+shape+'</g>':"";
  }).join("");
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+design.width+'" height="'+design.height+'" viewBox="0 0 '+design.width+' '+design.height+'"><rect width="100%" height="100%" fill="'+design.background+'"/>'+elements+'</svg>';
  download(new Blob([svg],{type:"image/svg+xml"}),"barkalmo-design.svg");
 };
 workspace.querySelector("#design-layer-list").onclick=e=>{const action=e.target.closest("[data-layer-action]");if(action){const layer=design.layers.find(item=>item.id===action.dataset.layer);if(!layer)return;if(action.dataset.layerAction==="visibility")layer.visible=layer.visible===false;else if(action.dataset.layerAction==="lock")layer.locked=!layer.locked;record();draw();renderLayers();return;}const b=e.target.closest(".design-layer[data-layer]");if(!b)return;design.selected=b.dataset.layer;selectedText();draw();renderLayers();setToolStatus();};
 let drag=null;
 canvas.onpointerdown=e=>{const r=canvas.getBoundingClientRect(),x=(e.clientX-r.left)*canvas.width/r.width,y=(e.clientY-r.top)*canvas.height/r.height;if(penMode){let path=selected();if(!path||path.type!=="path"||path.closed){add({type:"path",name:"Vector path",x,y,points:[{x,y}],closed:false,color:workspace.querySelector("#design-color").value,strokeWidth:5});}else{path.points.push({x,y});draw();renderLayers();}setToolStatus();canvas.setPointerCapture(e.pointerId);return;}const current=selected();if(nodeMode&&current?.type==="path"&&!current.locked){let best=null,distance=18;current.points.forEach((p,i)=>{for(const handle of ["in","out"]){if(!p[handle])continue;const d=Math.hypot(p[handle].x-x,p[handle].y-y);if(d<distance){distance=d;best={index:i,handle};}}const d=Math.hypot(p.x-x,p.y-y);if(d<distance){distance=d;best={index:i,handle:"node"};}});if(best){nodeDrag={id:current.id,...best};canvas.setPointerCapture(e.pointerId);return;}}const l=hit(x,y);design.selected=l?.id||null;if(l&&!l.locked)drag={id:l.id,dx:x-l.x,dy:y-l.y,origin:cloneDesign()};selectedText();draw();renderLayers();setToolStatus();canvas.setPointerCapture(e.pointerId);};
 canvas.onpointermove=e=>{const r=canvas.getBoundingClientRect(),x=(e.clientX-r.left)*canvas.width/r.width,y=(e.clientY-r.top)*canvas.height/r.height;if(nodeDrag){const path=selected();if(path?.type==="path"){const point=path.points[nodeDrag.index];if(nodeDrag.handle==="node"){const dx=x-point.x,dy=y-point.y;point.x=x;point.y=y;for(const handle of ["in","out"])if(point[handle]){point[handle].x+=dx;point[handle].y+=dy;}}else{point[nodeDrag.handle]={x,y};}draw();}return;}if(!drag)return;const l=selected();if(!l)return;l.x=x-drag.dx;l.y=y-drag.dy;if(l.type==="line"){const original=drag.origin.layers.find(item=>item.id===l.id);const dx=l.x-original.x,dy=l.y-original.y;l.x2=original.x2+dx;l.y2=original.y2+dy;}if(l.type==="path"){const original=drag.origin.layers.find(item=>item.id===l.id),dx=l.x-original.x,dy=l.y-original.y;l.points=original.points.map(p=>({x:p.x+dx,y:p.y+dy}));}draw();};
 canvas.onpointerup=()=>{if(nodeDrag){record();nodeDrag=null;draw();return;}if(drag){record();drag=null;renderLayers();}};
 canvas.onpointercancel=()=>{if(drag){drag=null;}if(nodeDrag){nodeDrag=null;draw();}};
 workspace.querySelector("#design-color").oninput=e=>{const l=selected();if(l){l.color=e.target.value;draw();}};workspace.querySelector("#design-color").onchange=()=>record();
 workspace.querySelector("#design-font-size").onchange=e=>{const l=selected();if(l?.type==="text"){l.fontSize=Math.max(8,Math.min(220,Number(e.target.value)||64));record();draw();}};
 workspace.querySelector("#design-font").onchange=e=>{const l=selected();if(l?.type==="text"){l.fontFamily=e.target.value;record();draw();}};
 workspace.querySelector("#design-align").onchange=e=>{const l=selected();if(l?.type==="text"){l.align=e.target.value;record();draw();}};
 workspace.querySelector("#design-weight").onchange=e=>{const l=selected();if(l?.type==="text"){l.fontWeight=e.target.value;record();draw();}};
 workspace.querySelector("#design-opacity").oninput=e=>{const l=selected();if(l){l.opacity=Number(e.target.value)/100;draw();}};workspace.querySelector("#design-opacity").onchange=()=>record();
 workspace.querySelector("#design-rotation").oninput=e=>{const l=selected();if(l){l.rotation=Number(e.target.value);draw();}};workspace.querySelector("#design-rotation").onchange=()=>record();
 workspace.querySelector("#design-text").onchange=e=>{const l=selected();if(l?.type==="text"){l.text=e.target.value;record();draw();renderLayers();}};
 record();sync();
}

function renderImage(workspace) {
  workspace.innerHTML = `
    <div class="image-layout">
      <div class="studio-panel">
        <div class="panel-heading"><span>03 / IMAGE WORKSPACE</span><strong>Image editor</strong></div>
        <label class="upload-zone">Choose an image<input id="image-file" type="file" accept="image/png,image/jpeg,image/webp"></label>
        <label>Filter<select id="image-filter"><option value="none">Original</option><option value="grayscale(1)">Grayscale</option><option value="sepia(.8)">Sepia</option><option value="contrast(1.25) saturate(1.15)">Contrast + colour</option><option value="brightness(1.15)">Brighten</option></select></label>
        <div class="design-divider"></div>
        <strong class="image-adjust-heading">Non-destructive adjustments</strong>
        <label>Brightness <output id="image-brightness-value">100%</output><input id="image-brightness" type="range" min="25" max="200" value="100"></label>
        <label>Contrast <output id="image-contrast-value">100%</output><input id="image-contrast" type="range" min="25" max="200" value="100"></label>
        <label>Saturation <output id="image-saturation-value">100%</output><input id="image-saturation" type="range" min="0" max="200" value="100"></label>
        <label>Grayscale <output id="image-grayscale-value">0%</output><input id="image-grayscale" type="range" min="0" max="100" value="0"></label>
        <div class="design-divider"></div>
        <strong class="image-adjust-heading">Selection, crop & paint tools</strong>
        <div class="design-control-grid"><button id="image-tool-select" class="studio-secondary" aria-pressed="true">Marquee select</button><button id="image-tool-crop" class="studio-secondary" aria-pressed="false">Crop select</button><button id="image-tool-brush" class="studio-secondary" aria-pressed="false">Brush</button><button id="image-tool-eraser" class="studio-secondary" aria-pressed="false">Overlay eraser</button></div>
        <label>Brush colour<input id="image-brush-color" type="color" value="#e64b35"></label>
        <label>Brush size <output id="image-brush-size-value">18 px</output><input id="image-brush-size" type="range" min="1" max="120" value="18"></label>
        <div class="image-actions"><button id="image-apply-crop" class="studio-secondary" disabled>Apply crop</button><button id="image-clear-paint" class="studio-secondary">Clear paint</button><button id="image-cancel-selection" class="studio-secondary">Clear selection</button></div>
        <div class="image-actions"><button id="rotate-image" class="studio-secondary">Rotate 90°</button><button id="reset-image" class="studio-secondary">Reset</button></div>
        <div class="image-actions"><button id="image-cloud-save" class="studio-secondary" disabled>Save image to account</button><button id="image-cloud-open" class="studio-secondary">Open saved image</button></div>
        <button id="download-image" class="studio-primary" disabled>Download edited image</button>
        <p id="image-cloud-status" class="studio-note" role="status" aria-live="polite">Choose an image to enable editing and account saving.</p>
        <p class="studio-note">Account saving stores a compressed WebP snapshot. Full-resolution media-library storage is a separate integration still pending.</p>
      </div>
      <div class="image-stage"><div id="image-empty">Your image preview will appear here</div><canvas id="image-canvas" hidden></canvas></div>
    </div>`;
  const canvas=workspace.querySelector("#image-canvas");
  const ctx=canvas.getContext("2d");
  const overlay=document.createElement("canvas");
  const overlayCtx=overlay.getContext("2d");
  let source=null,toolMode="select",cropRect=null,activeStroke=null;
  let brushStrokes=[];
  const adjustments={brightness:100,contrast:100,saturation:100,grayscale:0};
  const adjustmentKeys=Object.keys(adjustments);
  const syncAdjustmentControls=()=>{for(const key of adjustmentKeys){const input=workspace.querySelector("#image-"+key),output=workspace.querySelector("#image-"+key+"-value");input.value=adjustments[key];output.textContent=adjustments[key]+"%";}};
  const draw=()=>{
    if(!source)return;
    const sideways=Math.abs(state.rotation)%180===90;
    canvas.width=sideways?source.naturalHeight:source.naturalWidth;
    canvas.height=sideways?source.naturalWidth:source.naturalHeight;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.save();
    ctx.translate(canvas.width/2,canvas.height/2);
    ctx.rotate(state.rotation*Math.PI/180);
    ctx.filter=state.filter+" brightness("+adjustments.brightness+"%) contrast("+adjustments.contrast+"%) saturate("+adjustments.saturation+"%) grayscale("+adjustments.grayscale+"%)";
    ctx.drawImage(source,-source.naturalWidth/2,-source.naturalHeight/2);
    ctx.restore();
    if(overlay.width!==canvas.width||overlay.height!==canvas.height){overlay.width=canvas.width;overlay.height=canvas.height;}
    overlayCtx.clearRect(0,0,overlay.width,overlay.height);
    const paintStroke=stroke=>{if(!stroke.points.length)return;overlayCtx.save();overlayCtx.globalCompositeOperation=stroke.mode==="erase"?"destination-out":"source-over";overlayCtx.strokeStyle=stroke.color;overlayCtx.lineWidth=stroke.size;overlayCtx.lineCap="round";overlayCtx.lineJoin="round";overlayCtx.beginPath();overlayCtx.moveTo(stroke.points[0].x,stroke.points[0].y);if(stroke.points.length===1)overlayCtx.lineTo(stroke.points[0].x+.01,stroke.points[0].y+.01);else for(let i=1;i<stroke.points.length;i++)overlayCtx.lineTo(stroke.points[i].x,stroke.points[i].y);overlayCtx.stroke();overlayCtx.restore();};
    for(const stroke of brushStrokes)paintStroke(stroke);
    if(activeStroke)paintStroke(activeStroke);
    ctx.drawImage(overlay,0,0);
    if(cropRect){const x=Math.min(cropRect.x,cropRect.x+cropRect.w),y=Math.min(cropRect.y,cropRect.y+cropRect.h),w=Math.abs(cropRect.w),h=Math.abs(cropRect.h);ctx.save();ctx.fillStyle="rgba(0,0,0,.48)";ctx.beginPath();ctx.rect(0,0,canvas.width,canvas.height);ctx.rect(x,y,w,h);ctx.fill("evenodd");ctx.strokeStyle="#73d8ed";ctx.lineWidth=Math.max(1,canvas.width/700);ctx.setLineDash([8,5]);ctx.strokeRect(x,y,w,h);ctx.restore();}
  };
  const pointFromEvent=e=>{const r=canvas.getBoundingClientRect();return{x:Math.max(0,Math.min(canvas.width,(e.clientX-r.left)*canvas.width/r.width)),y:Math.max(0,Math.min(canvas.height,(e.clientY-r.top)*canvas.height/r.height))};};
  const setTool=mode=>{toolMode=mode;for(const name of ["select","crop","brush","eraser"]){const button=workspace.querySelector("#image-tool-"+name);button.setAttribute("aria-pressed",String(name===mode));button.classList.toggle("active",name===mode);}canvas.style.cursor=mode==="select"?"default":"crosshair";};
  for(const mode of ["select","crop","brush","eraser"])workspace.querySelector("#image-tool-"+mode).addEventListener("click",()=>setTool(mode));
  workspace.querySelector("#image-brush-size").addEventListener("input",e=>workspace.querySelector("#image-brush-size-value").textContent=e.target.value+" px");
  workspace.querySelector("#image-cancel-selection").addEventListener("click",()=>{cropRect=null;workspace.querySelector("#image-apply-crop").disabled=true;draw();});
  workspace.querySelector("#image-clear-paint").addEventListener("click",()=>{brushStrokes=[];activeStroke=null;draw();});
  workspace.querySelector("#image-apply-crop").addEventListener("click",()=>{
    if(!source||!cropRect)return;
    const x=Math.max(0,Math.floor(Math.min(cropRect.x,cropRect.x+cropRect.w))),y=Math.max(0,Math.floor(Math.min(cropRect.y,cropRect.y+cropRect.h)));
    const w=Math.min(canvas.width-x,Math.floor(Math.abs(cropRect.w))),h=Math.min(canvas.height-y,Math.floor(Math.abs(cropRect.h)));
    if(w<8||h<8){workspace.querySelector("#image-cloud-status").textContent="Select a larger crop area (at least 8 × 8 pixels).";return;}
    const output=document.createElement("canvas");output.width=w;output.height=h;output.getContext("2d").drawImage(canvas,x,y,w,h,0,0,w,h);
    const cropped=new Image();cropped.onload=()=>{source=cropped;cropRect=null;brushStrokes=[];activeStroke=null;state.rotation=0;state.filter="none";for(const key of adjustmentKeys)adjustments[key]=key==="grayscale"?0:100;workspace.querySelector("#image-filter").value="none";syncAdjustmentControls();workspace.querySelector("#image-apply-crop").disabled=true;workspace.querySelector("#image-cloud-status").textContent="Crop applied. Current visual adjustments and paint are now part of the cropped working image.";setTool("select");draw();};cropped.src=output.toDataURL("image/png");
  });
  canvas.addEventListener("pointerdown",e=>{if(!source)return;const p=pointFromEvent(e);canvas.setPointerCapture(e.pointerId);if(toolMode==="brush"||toolMode==="eraser"){activeStroke={mode:toolMode==="eraser"?"erase":"paint",color:workspace.querySelector("#image-brush-color").value,size:Number(workspace.querySelector("#image-brush-size").value),points:[p]};}else{cropRect={x:p.x,y:p.y,w:0,h:0};workspace.querySelector("#image-apply-crop").disabled=true;}draw();});
  canvas.addEventListener("pointermove",e=>{if(!source)return;const p=pointFromEvent(e);if(activeStroke){activeStroke.points.push(p);draw();}else if(cropRect&&canvas.hasPointerCapture(e.pointerId)){cropRect.w=p.x-cropRect.x;cropRect.h=p.y-cropRect.y;workspace.querySelector("#image-apply-crop").disabled=Math.abs(cropRect.w)<8||Math.abs(cropRect.h)<8;draw();}});
  const finishPointer=()=>{if(activeStroke){brushStrokes.push(activeStroke);activeStroke=null;draw();}if(cropRect)workspace.querySelector("#image-apply-crop").disabled=Math.abs(cropRect.w)<8||Math.abs(cropRect.h)<8;};
  canvas.addEventListener("pointerup",finishPointer);canvas.addEventListener("pointercancel",finishPointer);
  workspace.querySelector("#image-file").addEventListener("change",event=>{
    const file=event.target.files?.[0];
    if(!file)return;
    if(!["image/png","image/jpeg","image/webp"].includes(file.type)){workspace.querySelector("#image-empty").textContent="Please choose a PNG, JPEG or WebP image.";return;}
    if(file.size>12*1024*1024){workspace.querySelector("#image-empty").textContent="Image is larger than the 12 MB prototype limit.";return;}
    const url=URL.createObjectURL(file);
    const img=new Image();
    img.onload=()=>{if(state.image)URL.revokeObjectURL(state.image);state.image=url;state.imageName=file.name;source=img;cropRect=null;brushStrokes=[];activeStroke=null;workspace.querySelector("#image-apply-crop").disabled=true;state.rotation=0;state.filter="none";for(const key of adjustmentKeys)adjustments[key]=key==="grayscale"?0:100;syncAdjustmentControls();workspace.querySelector("#image-filter").value="none";workspace.querySelector("#image-empty").hidden=true;canvas.hidden=false;workspace.querySelector("#download-image").disabled=false;workspace.querySelector("#image-cloud-save").disabled=false;workspace.querySelector("#image-filter").value="none";workspace.querySelector("#image-cloud-status").textContent="Image ready. Save a compressed snapshot to your Barkalmo account when signed in.";draw();};
    img.onerror=()=>{URL.revokeObjectURL(url);workspace.querySelector("#image-empty").textContent="This image could not be opened.";};
    img.src=url;
  });
  workspace.querySelector("#image-filter").addEventListener("change",event=>{state.filter=event.target.value;draw();});
  for(const key of adjustmentKeys)workspace.querySelector("#image-"+key).addEventListener("input",event=>{adjustments[key]=Number(event.target.value);workspace.querySelector("#image-"+key+"-value").textContent=adjustments[key]+"%";draw();});
  workspace.querySelector("#rotate-image").addEventListener("click",()=>{state.rotation=(state.rotation+90)%360;draw();});
  workspace.querySelector("#reset-image").addEventListener("click",()=>{state.rotation=0;state.filter="none";cropRect=null;brushStrokes=[];activeStroke=null;workspace.querySelector("#image-apply-crop").disabled=true;for(const key of adjustmentKeys)adjustments[key]=key==="grayscale"?0:100;workspace.querySelector("#image-filter").value="none";syncAdjustmentControls();draw();});
  workspace.querySelector("#image-cloud-save").addEventListener("click",async()=>{
    const status=workspace.querySelector("#image-cloud-status"),button=workspace.querySelector("#image-cloud-save");
    if(!source){status.textContent="Choose an image before saving.";return;}
    button.disabled=true;status.textContent="Preparing a private, compressed image snapshot…";
    const pendingSelection=cropRect;cropRect=null;draw();
    try{
      let scale=Math.min(1,1280/Math.max(canvas.width,canvas.height)),quality=.72,dataUrl="";
      for(let attempt=0;attempt<14;attempt++){
        const output=document.createElement("canvas");
        output.width=Math.max(1,Math.round(canvas.width*scale));output.height=Math.max(1,Math.round(canvas.height*scale));
        output.getContext("2d").drawImage(canvas,0,0,output.width,output.height);
        dataUrl=output.toDataURL("image/webp",quality);
        if(dataUrl.length<=175000)break;
        if(quality>.4)quality=Math.max(.4,quality-.08);else scale*=.82;
      }
      if(!dataUrl.startsWith("data:image/webp,")||dataUrl.length>175000)throw new Error("This image is too detailed for the account snapshot limit. Use a smaller image or download the edited copy.");
      const project=await saveStudioCloud("image",(state.imageName||"Edited image")+" · Barkalmo edit",{name:state.imageName||"Edited image",dataUrl,width:canvas.width,height:canvas.height,format:"image/webp"});
      status.textContent="Saved privately to your Barkalmo account · version "+project.currentVersion+".";
    }catch(error){status.textContent=error.message||"Cloud image save failed.";}
    finally{cropRect=pendingSelection;draw();button.disabled=!source;}
  });
  workspace.querySelector("#image-cloud-open").addEventListener("click",async()=>{
    const status=workspace.querySelector("#image-cloud-status"),button=workspace.querySelector("#image-cloud-open");
    button.disabled=true;status.textContent="Loading your saved image…";
    try{
      const project=await openStudioCloud("image",async saved=>{
        if(!saved||typeof saved.dataUrl!=="string"||!saved.dataUrl.startsWith("data:image/webp,"))throw new Error("The saved image snapshot is invalid.");
        const restored=new Image();
        await new Promise((resolve,reject)=>{restored.onload=resolve;restored.onerror=()=>reject(new Error("The saved image could not be opened."));restored.src=saved.dataUrl;});
        if(state.image)URL.revokeObjectURL(state.image);
        state.image=null;state.imageName=saved.name||"Saved Barkalmo image";source=restored;cropRect=null;brushStrokes=[];activeStroke=null;workspace.querySelector("#image-apply-crop").disabled=true;state.rotation=0;state.filter="none";for(const key of adjustmentKeys)adjustments[key]=key==="grayscale"?0:100;syncAdjustmentControls();
        workspace.querySelector("#image-empty").hidden=true;canvas.hidden=false;workspace.querySelector("#download-image").disabled=false;workspace.querySelector("#image-cloud-save").disabled=false;workspace.querySelector("#image-filter").value="none";draw();
      });
      if(project)status.textContent="Restored from your Barkalmo account · version "+project.currentVersion+".";
      else status.textContent="No image was selected.";
    }catch(error){status.textContent=error.message||"Could not open the saved image.";}
    finally{button.disabled=false;}
  });
  workspace.querySelector("#download-image").addEventListener("click",()=>{
    if(!source)return;
    const pendingSelection=cropRect;cropRect=null;draw();
    canvas.toBlob(blob=>{
      cropRect=pendingSelection;draw();
      if(!blob)return;
      const url=URL.createObjectURL(blob);
      const a=document.createElement("a");a.href=url;a.download="barkalmo-edited-image.png";a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    },"image/png");
  });
}

shell();