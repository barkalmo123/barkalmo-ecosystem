import registry from "../config/services.example.json";
import courses from "../config/courses.example.json";
import ecosystemModules from "../config/ecosystem-modules.json";
import { featureFlags } from "./config/feature-flags.js";
import { getVisibleServices } from "./config/service-registry.js";
import "./auth/supabase-browser.js";
import "./styles.css";
import "./ui/design-system.css";
import "./platform.css";

const app = document.querySelector("#app");
const BARKALMO_API_BASE = "https://barkalmo-ecosystem-api.onrender.com";
const state = { query: "", category: "all", courseQuery: "" };
const publicModules=(ecosystemModules.modules??[]).filter(m=>!m.private&&m.publicPath);
const moduleHref=path=>typeof path==="string"&&path.startsWith("/digital/")&&window.location.hostname==="barkalmo-ecosystem-preview.onrender.com"?BARKALMO_API_BASE+path:path;
const workspacePathFor=module=>module.workspacePath||module.publicPath;
const moduleGroups=[...new Set(publicModules.map(m=>m.group||"Services"))];
const showcaseIds=["hybrid-cyber","academy","code-studio","barkalmo-ai","community-hub","careers","website-builder","data-analytics"];
const categories = [
  ["all", "All services"], ["learning", "Learning"], ["technology", "Technology"],
  ["business", "Business services"], ["community", "Community"]
];

function safe(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  })[char]);
}
function categoryFor(service) {
  if (service.category === "education") return "learning";
  if (service.category === "community") return "community";
  if (["technology","analytics","cyber"].includes(service.category)) return "technology";
  return "business";
}
function serviceIcon(id) {
  const icons = {
    "main-platform":"🏛️","hybrid-cyber":"💻","academy":"🎓","lms-school":"🏫","code-studio":"⌘",
    "community-hub":"👥","barkalmo-ai":"✦","careers":"💼","ordering":"🛒",
    "investor-platform":"📈","business-commerce":"🛍️","data-analytics":"📊","cybersecurity":"🛡️",
    "building-with-barkalmo":"🌐","website-builder":"🌐","barkalmo-creative-studio":"🎨",
    "creative-studio":"🎨","web-development":"🧩","ecommerce-builder":"🛍️",
    "portfolio-builder":"🗂️","business-eshops":"🏪","merchant-portal":"🧾",
    "digital-marketing":"📣","software-development":"⚙️","data-analysis-classroom":"📚",
    "professional-services":"🧰","customer-checkout":"🧺"
  };
  return icons[id] || "◆";
}
const serviceModuleAliases={"building-with-barkalmo":"website-builder","barkalmo-creative-studio":"creative-studio","customer-checkout":"business-commerce","ordering":"business-commerce","business-eshops":"business-commerce","merchant-portal":"business-commerce"};
function moduleForService(service){
  const id=serviceModuleAliases[service.id]??service.id;
  return publicModules.find(module=>module.id===id)??null;
}
function statusLabel(status) {
  return ({live:"Live for customers",connected:"Connected · acceptance pending",foundation:"In development",planned:"Roadmap",available:"Status awaiting release verification","in-progress":"Integration in progress",maintenance:"Maintenance",retired:"Retired"})[status] ?? "Status unverified";
}
function services() {
  return getVisibleServices(registry, featureFlags).filter((service) => {
    const matchCategory = state.category === "all" || categoryFor(service) === state.category;
    const text = `${service.name} ${service.description ?? ""} ${service.id}`.toLowerCase();
    return matchCategory && text.includes(state.query.toLowerCase());
  });
}
function courseList() {
  return (courses.categories ?? []).flatMap(category =>
    (category.courses ?? []).map(course => ({...course, category:category.name}))
  ).filter(course => `${course.title} ${course.category} ${(course.topics ?? []).join(" ")}`.toLowerCase().includes(state.courseQuery.toLowerCase()));
}
const previewAliases={"building-with-barkalmo":"website-builder","barkalmo-creative-studio":"creative-studio","customer-checkout":"business-commerce","ordering":"business-commerce","business-eshops":"business-commerce","merchant-portal":"business-commerce"};
function previewFor(service){return publicModules.find(module=>module.id===(previewAliases[service.id]??service.id));}
function serviceCard(service) {
  return `<article class="platform-service-card">
    <div class="platform-card-top"><span class="platform-service-icon" aria-hidden="true">${serviceIcon(service.id)}</span><span class="platform-status status-${safe(moduleForService(service)?.status ?? service.status ?? "planned")}">${safe(statusLabel(moduleForService(service)?.status ?? service.status))}</span></div>
    <h3>${safe(service.name)}</h3><p>${safe(service.description)}</p>
    <div class="platform-card-bottom"><small>${safe(service.type ?? "Barkalmo service")}</small><a class="platform-link" href="${safe(moduleHref(moduleForService(service)?.workspacePath??previewFor(service)?.workspacePath??previewFor(service)?.publicPath??"#services"))}">Preview service ↗</a></div>
  </article>`;
}
function courseCard(course) {
  return `<article class="platform-course-card"><span class="platform-course-category">${safe(course.category)}</span><h3>${safe(course.title)}</h3>
  <p>${safe((course.topics ?? []).slice(0,4).join(" · "))}</p><a class="platform-course-state" href="/digital/academy/">Open live Academy catalogue ↗</a></article>`;
}
function showService(service) {
  const dialog = document.createElement("dialog");
  dialog.className = "platform-dialog";
  const route = moduleForService(service)?.workspacePath ?? previewFor(service)?.workspacePath ?? previewFor(service)?.publicPath ?? null;
  dialog.innerHTML = `<div class="platform-dialog-head"><span class="platform-service-icon" aria-hidden="true">${serviceIcon(service.id)}</span><button class="platform-dialog-close" aria-label="Close">×</button></div>
  <span class="platform-eyebrow">BARKALMO SERVICE PROFILE</span><h2>${safe(service.name)}</h2><p>${safe(service.description)}</p>
  <dl><div><dt>Readiness</dt><dd>${safe(statusLabel(moduleForService(service)?.status ?? service.status))}</dd></div><div><dt>Integration</dt><dd>${safe((service.integrationMode ?? "Not specified").replaceAll("-"," "))}</dd></div><div><dt>Account</dt><dd>${service.requiresAuthentication ? "Required" : "May be optional"}</dd></div></dl>
  <div class="platform-dialog-note">${(moduleForService(service)?.status ?? service.status) === "live" ? "This module is marked live in the Ecosystem catalogue. Individual features may still depend on your account permissions and administrator configuration." : "This module is visible for discovery, but its complete customer journey has not yet passed the Ecosystem release checks. Contact Customer Care for availability updates."}</div>
  ${route ? `<a class="platform-primary-button" href="${moduleHref(route)}">${service.id === "academy" ? "Open Academy portal ↗" : "Open current preview ↗"}</a>` : '<span class="platform-muted">A connected access route is not configured yet.</span>'}`;
  app.append(dialog);
  dialog.querySelector(".platform-dialog-close").addEventListener("click",()=>dialog.close());
  dialog.addEventListener("click",e=>{if(e.target===dialog)dialog.close();});
  dialog.addEventListener("close",()=>dialog.remove(),{once:true});
  dialog.showModal();
}
function render() {
  const visible = services();
  const courseItems = courseList();
  const allServices = getVisibleServices(registry, featureFlags);
  const productIds = ["academy","lms-school","hybrid-cyber","code-studio","community-hub","barkalmo-ai","careers","business-commerce","investor-platform","building-with-barkalmo","barkalmo-creative-studio","ecommerce-builder","portfolio-builder","business-eshops","merchant-portal","data-analysis-classroom","digital-marketing","web-development","software-development","professional-services"];
  const products = productIds.map(id => allServices.find(item=>item.id===id)).filter(Boolean);
  app.innerHTML = `
  <div class="platform-shell">
    <header class="platform-header">
      <a class="platform-brand" href="#home" aria-label="Barkalmo home"><span class="platform-brand-mark"><img src="/barkalmo-digital-logo.svg" alt="Barkalmo Digital Platform logo"></span><span>barkalmo<span>.</span></span></a>
      <button class="platform-menu-toggle" aria-expanded="false" aria-controls="platform-nav">☰ <span>Menu</span></button>
      <nav class="platform-nav" id="platform-nav" aria-label="Main navigation">
        <a href="#home">Home</a><a href="/digital/">Explore Modules</a><a href="/about-us/">About</a><div class="platform-nav-dropdown"><button class="platform-nav-dropdown-trigger" type="button" aria-expanded="false">All Modules ⌄</button><div class="platform-nav-dropdown-menu">${moduleGroups.map(group=>`<section><b>${safe(group)}</b>${publicModules.filter(m=>(m.group||"Services")===group).map(m=>`<a href="${safe(moduleHref(workspacePathFor(m)))}">${safe(m.name)} ↗</a>`).join("")}</section>`).join("")}</div></div>
      </nav>
      <div class="platform-account-actions" id="platform-account-actions"><a class="platform-header-cta" href="/login.html">Sign in <span>↗</span></a></div>
    </header>
    <main>
      <section class="platform-hero platform-home-only bk-hero-showcase" id="home">
        <div class="bk-hero-copy"><span class="platform-eyebrow"><i></i> LEARN · INNOVATE · HYBRID CYBER SERVICES</span><h1 id="bk-hero-title">One ecosystem.<br><em>Many possibilities.</em></h1><p id="bk-hero-description">Discover practical learning, digital tools, cyber services and technology solutions built to help people and organisations move forward.</p><div class="bk-hero-typed-line"><span id="bk-hero-typed">Explore Barkalmo services</span><i aria-hidden="true"></i></div><div class="platform-hero-actions"><a class="platform-primary-button" href="/digital/">Explore all modules ↗</a><a class="platform-secondary-link" href="/about-us/">Discover Barkalmo</a></div></div>
        <div class="bk-service-carousel" aria-label="Barkalmo service showcase"><div class="bk-carousel-image-wrap"><img id="bk-carousel-image" src="https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=1200&q=85" alt="Digital services and technology demonstration"><div class="bk-carousel-shade"></div><a id="bk-carousel-link" class="bk-carousel-link" href="/services/hybrid-cyber/" aria-label="Explore the featured Barkalmo service"></a><div class="bk-carousel-caption"><span id="bk-carousel-category">DIGITAL SOLUTIONS</span><h2 id="bk-carousel-name">Build with Barkalmo</h2><p id="bk-carousel-copy">Tools and services that turn ideas into practical digital experiences.</p><a id="bk-carousel-cta" href="/services/hybrid-cyber/">Explore this service <b>↗</b></a></div><div class="bk-carousel-progress"><i></i></div></div><div class="bk-carousel-counter"><b id="bk-carousel-current">01</b><span>/</span><span id="bk-carousel-total">08</span><span class="bk-carousel-hint">A new service spotlight every 8 seconds</span></div></div>
      </section>
      <section class="bk-experience-section" aria-labelledby="bk-experience-title">
        <div class="bk-experience-heading"><span class="platform-section-kicker">THE BARKALMO EXPERIENCE</span><h2 id="bk-experience-title">A little curiosity can take you <em>farther.</em></h2><p>Whether you are learning a new skill, growing a business or solving a digital challenge, there is a place to begin here.</p></div>
        <div class="bk-experience-path">
          <article class="bk-experience-card bk-exp-learn"><div class="bk-exp-art" aria-hidden="true"><span class="bk-exp-orbit"></span><span class="bk-exp-symbol">✦</span><i>01</i></div><span class="bk-exp-kicker">DISCOVER YOUR POTENTIAL</span><h3>Learn something new.</h3><p>Build practical skills with learning experiences designed to move you forward.</p><a href="/digital/academy/">Start learning <b>↗</b></a></article>
          <article class="bk-experience-card bk-exp-create"><div class="bk-exp-art" aria-hidden="true"><span class="bk-exp-window"><i></i><i></i><i></i><b>your idea<span>_</span></b></span><i>02</i></div><span class="bk-exp-kicker">BRING IDEAS TO LIFE</span><h3>Create without limits.</h3><p>Build websites, digital products and creative work with tools that make ideas real.</p><a href="/digital/website-builder/">Start creating <b>↗</b></a></article>
          <article class="bk-experience-card bk-exp-protect"><div class="bk-exp-art" aria-hidden="true"><span class="bk-exp-shield">⬡<b>✓</b></span><i>03</i></div><span class="bk-exp-kicker">MOVE WITH CONFIDENCE</span><h3>Stay secure and supported.</h3><p>Find cyber services, digital assistance and helpful people when you need them.</p><a href="/digital/hybrid-cyber/">Get support <b>↗</b></a></article>
          <article class="bk-experience-card bk-exp-connect"><div class="bk-exp-art" aria-hidden="true"><span class="bk-exp-nodes"><i></i><i></i><i></i><i></i><b>+</b></span><i>04</i></div><span class="bk-exp-kicker">GROW TOGETHER</span><h3>Connect to opportunity.</h3><p>Discover a community, career pathways and digital services for your next step.</p><a href="/digital/careers/">Find your next step <b>↗</b></a></article>
        </div>
        <div class="bk-experience-banner"><div><span>ONE ECOSYSTEM. MANY WAYS TO GROW.</span><h3>Your next big thing can start right here.</h3></div><a href="#explore-ecosystem">Find your starting point <b>↗</b></a><div class="bk-banner-spark" aria-hidden="true">✳</div></div>
      </section>
      <section class="platform-showcase platform-home-explore" id="explore-ecosystem"><div class="platform-showcase-head"><div><span class="platform-section-kicker">DISCOVER BARKALMO</span><h2>Explore what Barkalmo can do.</h2></div><span>Browse every customer-facing product, tool and service in one directory. <a href="/digital/">Open the full module directory ↗</a></span></div><div class="bk-orbit-stage"><div class="bk-orbit-glow"></div><div class="bk-orbit-ring"></div><div class="bk-orbit-track" style="--orbit-count:${publicModules.length}">${publicModules.map((m,i)=>`<a class="bk-orbit-card" data-status="${safe(m.status)}" style="--orbit-index:${i};--orbit-angle:${(i*360/publicModules.length)}deg;--orbit-counter-angle:${(-i*360/publicModules.length)}deg" href="${safe(moduleHref(workspacePathFor(m)))}" aria-label="Explore ${safe(m.name)} · ${safe(statusLabel(m.status))}"><span class="bk-orbit-card-icon">${safe(serviceIcon(m.id))}</span><b>${safe(m.name)}</b></a>`).join("")}</div><div class="bk-orbit-center"><span class="bk-orbit-word" id="bk-orbit-word" aria-label="Barkalmo"></span><small>LEARN · INNOVATE · CREATE</small></div></div></section>    </main>
    <footer class="platform-footer platform-home-footer bk-footer" id="contact">
      <div class="bk-footer-main"><div class="bk-footer-brand"><a class="platform-brand" href="/"><span class="platform-brand-mark"><img src="/barkalmo-digital-logo.svg" alt="Barkalmo"></span><span>barkalmo<span>.</span></span></a><p>Learn. Innovate. Build.<br>Digital possibilities for people, businesses and communities.</p><a class="bk-footer-contact-link" href="/customer-care.html">Talk to Customer Care <b>↗</b></a></div>
      <div class="bk-footer-column"><b>EXPLORE</b><a href="#explore-ecosystem">Our ecosystem</a><a href="/digital/academy/">Academy</a><a href="/digital/careers/">Careers</a><a href="/digital/">All modules</a></div>
      <div class="bk-footer-column"><b>COMPANY</b><a href="/about-us/">About Barkalmo</a><a href="/about-us/#team">Our team</a><a href="/about-us/#location">Address & location</a><a href="/customer-care.html">Contact us</a></div>
      <div class="bk-footer-column bk-footer-social-column"><b>LET'S CONNECT</b><p>Follow Barkalmo and keep up with what we are building.</p><div class="platform-footer-social" id="bk-footer-socials" aria-label="Social media links"><span class="bk-social-empty">Social links will appear here when configured by an administrator.</span></div></div></div>
      <section class="bk-footer-partners" aria-label="Barkalmo partners and collaborators"><div class="bk-footer-partners-head">OUR PARTNERS & COLLABORATORS</div><div class="bk-footer-partner-list" id="bk-footer-partners"><span class="bk-footer-partner-empty">Our organization network will be featured here.</span></div></section><nav class="bk-footer-navline" aria-label="Barkalmo site links"><a href="#home">Home</a><a href="/about-us/">About</a><a href="#explore-ecosystem">All services</a><a href="/digital/academy/">Academy</a><a href="/digital/careers/">Careers</a><a href="/digital/code-studio/">Code Studio</a><a href="/customer-care.html">Customer Care</a><a href="/login.html">Sign in</a></nav><div class="bk-footer-bottom"><span>© ${new Date().getFullYear()} Barkalmo. All rights reserved.</span><span>Built to learn, innovate and grow.</span><a href="/about-us/">About Us</a></div>
    </footer>
  </div>`;
  const dock=document.createElement("div");dock.className="bk-help-dock";
  dock.innerHTML=`
    <div class="bk-help-nudge" aria-hidden="true">How can I help you today?</div>
    <button class="bk-help-launcher" type="button" aria-label="Open Barkalmo Help Assistant" aria-expanded="false">
      <span class="bk-help-avatar"><img src="/assets/help-assistant-portrait.svg" alt="Barkalmo Help Assistant"></span><i class="bk-help-pulse"></i>
    </button>
    <section class="bk-help-window" hidden aria-label="Barkalmo Help Assistant">
      <header class="bk-help-head"><span class="bk-help-avatar bk-help-avatar-small"><img src="/assets/help-assistant-portrait.svg" alt="Barkalmo Help Assistant"></span><span class="bk-help-head-copy"><b>Help Assistant</b><small><i class="bk-help-online-dot"></i> Here to help you</small></span><button type="button" aria-label="Close chat">×</button></header>
      <div class="bk-help-body" aria-live="polite">
        <div class="bk-help-welcome"><b>Hello! How can I help?</b><p>Ask me about Barkalmo services, accounts, learning or support.</p></div>
        <div class="bk-help-suggestions" aria-label="Suggested questions">
          <button type="button">Explore Barkalmo services</button>
          <button type="button">Join Barkalmo Academy</button>
          <button type="button">Website and eShop help</button>
          <button type="button">Payments and subscriptions</button>
        </div>
      </div>
      <form class="bk-help-chat">
        <div class="bk-help-composer"><textarea aria-label="Message the Help Assistant" placeholder="Ask about Barkalmo services, modules or support…" required></textarea><button type="submit" aria-label="Send message">➤</button></div>
        <small class="bk-help-file-note">Answers are based on Barkalmo’s published ecosystem information. For account-specific help, contact Customer Care.</small>
      </form>
      <button type="button" class="bk-help-handoff">Need a person? Contact Customer Care</button>
      <form class="bk-help-contact" hidden><input name="customerName" maxlength="120" placeholder="Your name" required><input name="email" type="email" maxlength="254" placeholder="Email address"><input name="phone" maxlength="30" placeholder="Phone number"><input name="subject" maxlength="160" placeholder="Enquiry subject" required><textarea name="message" maxlength="4000" placeholder="How can Customer Care help?" required></textarea><label><input type="checkbox" name="contactConsent" required> I consent to sharing these contact details and enquiry with Barkalmo Customer Care.</label>
        <label><input type="checkbox" name="officialClarification"> I am requesting an official clarification from Barkalmo.</label><button type="submit">Send to Customer Care</button></form>
    </section>`;
  document.querySelector(".bk-help-dock")?.remove();document.body.append(dock);
  const launcher=dock.querySelector(".bk-help-launcher"),panel=dock.querySelector(".bk-help-window"),body=dock.querySelector(".bk-help-body"),chat=dock.querySelector(".bk-help-chat"),contact=dock.querySelector(".bk-help-contact"),messageInput=chat.querySelector("textarea"),chatHistory=[];
  const accountActions=app.querySelector("#platform-account-actions");
  const renderAccountActions=async()=>{if(!accountActions)return;let token=null;try{token=await window.barkalmoAuth?.getAccessToken?.();}catch{}if(!token){accountActions.innerHTML='<a class="platform-header-cta" href="/login.html">Sign in <span>↗</span></a>';return;}accountActions.innerHTML='<a class="platform-profile-link" href="/workspace.html" aria-label="Open your profile and authorised workspace" title="My profile and workspace"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5"></circle><path d="M4.5 20c.8-4 3.2-6 7.5-6s6.7 2 7.5 6"></path></svg><span class="platform-profile-label">My workspace</span></a><button class="platform-signout-link" type="button">Sign out</button>';accountActions.querySelector(".platform-signout-link")?.addEventListener("click",async()=>{const button=accountActions.querySelector(".platform-signout-link");button.disabled=true;try{await window.barkalmoAuth?.signOut?.();location.replace("/");}catch{button.disabled=false;}});};
  renderAccountActions();window.barkalmoAuth?.onAuthStateChange?.(()=>renderAccountActions());

  const appendMessage=(role,value)=>{const p=document.createElement("p");p.className="bk-help-message "+role;p.textContent=value;body.append(p);body.scrollTop=body.scrollHeight;return p;};
  const appendHelpLinks=(node,links)=>{const valid=(Array.isArray(links)?links:[]).filter(link=>link&&typeof link.label==="string"&&typeof link.href==="string"&&link.href.startsWith("/")&&!link.href.startsWith("//"));if(!valid.length)return;const group=document.createElement("div");group.className="bk-help-answer-links";for(const item of valid){const anchor=document.createElement("a");anchor.href=moduleHref(item.href);anchor.textContent=item.label+" ↗";group.append(anchor);}node.append(group);body.scrollTop=body.scrollHeight;};
  const openPanel=()=>{panel.hidden=false;launcher.setAttribute("aria-expanded","true");dock.querySelector(".bk-help-nudge").classList.add("is-hidden");};
  launcher.addEventListener("click",()=>{if(panel.hidden)openPanel();else{panel.hidden=true;launcher.setAttribute("aria-expanded","false");}});
  dock.querySelector(".bk-help-head button").addEventListener("click",()=>{panel.hidden=true;launcher.setAttribute("aria-expanded","false");});
  dock.querySelectorAll(".bk-help-suggestions button").forEach(button=>button.addEventListener("click",()=>{messageInput.value=button.textContent.trim();messageInput.focus();}));
  chat.addEventListener("submit",async e=>{e.preventDefault();const prompt=messageInput.value.trim();if(!prompt)return;const button=chat.querySelector('button[type="submit"]');button.disabled=true;body.querySelector(".bk-help-suggestions")?.remove();appendMessage("user",prompt);const responseNode=appendMessage("assistant","Checking Barkalmo’s ecosystem information…");try{const response=await fetch(`${BARKALMO_API_BASE}/api/ai/chat`,{method:"POST",headers:{"content-type":"application/json",accept:"application/json"},body:JSON.stringify({message:prompt,history:chatHistory.slice(-12),product:"assistant"}),cache:"no-store"});const payload=await response.json().catch(()=>null);if(!response.ok)throw new Error(payload?.error?.message||"Barkalmo’s service information is temporarily unavailable.");const answer=payload?.data?.text;if(typeof answer!=="string"||!answer.trim())throw new Error("No information was returned. Please contact Customer Care.");chatHistory.push({role:"user",content:prompt},{role:"assistant",content:answer});responseNode.textContent=answer;appendHelpLinks(responseNode,payload?.data?.links);messageInput.value="";}catch(error){responseNode.textContent=error.message||"I could not find an answer in Barkalmo’s published information. Please contact Customer Care.";}finally{button.disabled=false;messageInput.focus();}});
  dock.querySelector(".bk-help-handoff").addEventListener("click",()=>{contact.hidden=!contact.hidden;});
  contact.addEventListener("submit",async e=>{e.preventDefault();const values=Object.fromEntries(new FormData(contact).entries());if(!values.contactConsent)return;if(!values.email&&!values.phone){appendMessage("assistant","Please provide either an email address or a phone number so Customer Care can respond.");return;}const button=contact.querySelector("button");button.disabled=true;try{const response=await fetch("https://barkalmo-ecosystem-api.onrender.com/api/customer-care/cases",{method:"POST",headers:{"content-type":"application/json",accept:"application/json"},body:JSON.stringify({customerName:values.customerName,email:values.email,phone:values.phone,moduleKey:"general",category:values.officialClarification?"help_assistant_official_clarification":"help_assistant_handoff",channel:"help_assistant",subject:values.subject,message:values.message}),cache:"no-store"});const payload=await response.json().catch(()=>null);if(!response.ok)throw new Error(payload?.error?.message||"Customer Care could not receive the enquiry.");appendMessage("assistant","Your enquiry has been sent to Barkalmo Customer Care. Our team will connect with you as soon as possible. Reference: "+payload.data.reference);contact.reset();contact.hidden=true;}catch(error){appendMessage("assistant",error.message||"Your enquiry could not be sent. Please use the Customer Care page.");}finally{button.disabled=false;}});
  let drag=null;const head=dock.querySelector(".bk-help-head");head.addEventListener("pointerdown",e=>{if(e.target.closest("button"))return;drag={x:e.clientX-dock.offsetLeft,y:e.clientY-dock.offsetTop};head.setPointerCapture(e.pointerId);});head.addEventListener("pointermove",e=>{if(!drag)return;dock.style.left=Math.max(8,Math.min(innerWidth-dock.offsetWidth-8,e.clientX-drag.x))+"px";dock.style.top=Math.max(8,Math.min(innerHeight-dock.offsetHeight-8,e.clientY-drag.y))+"px";dock.style.right="auto";dock.style.bottom="auto";});head.addEventListener("pointerup",()=>drag=null);
  const serviceDemoImages={
    "hybrid-cyber":"https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=1400&q=85",
    "cybersecurity":"https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=1400&q=85",
    "academy":"https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=1400&q=85",
    "lms-school":"https://images.unsplash.com/photo-1509062522246-3755977927d7?auto=format&fit=crop&w=1400&q=85",
    "data-analysis-classroom":"https://images.unsplash.com/photo-1531482615713-2afd69097998?auto=format&fit=crop&w=1400&q=85",
    "code-studio":"https://images.unsplash.com/photo-1461749280684-dccba630e2f6?auto=format&fit=crop&w=1400&q=85",
    "barkalmo-ai":"https://images.unsplash.com/photo-1677442136019-21780ecad995?auto=format&fit=crop&w=1400&q=85",
    "community-hub":"https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=1400&q=85",
    "careers":"https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=1400&q=85",
    "ordering":"https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=1400&q=85",
    "investor-platform":"https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1400&q=85",
    "website-builder":"https://images.unsplash.com/photo-1467232004584-a241de8bcf5d?auto=format&fit=crop&w=1400&q=85",
    "ecommerce-builder":"https://images.unsplash.com/photo-1556740749-887f6717d7e4?auto=format&fit=crop&w=1400&q=85",
    "portfolio-builder":"https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=1400&q=85",
    "creative-studio":"https://images.unsplash.com/photo-1558655146-9f40138edfeb?auto=format&fit=crop&w=1400&q=85",
    "cinema-studio":"/assets/services/cinema-studio.svg",
    "business-commerce":"https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1400&q=85",
    "digital-marketing":"https://images.unsplash.com/photo-1533750349088-cd871a92f312?auto=format&fit=crop&w=1400&q=85",
    "data-analytics":"https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1400&q=85",
    "web-development":"https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1400&q=85",
    "software-development":"https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1400&q=85",
    "professional-services":"https://images.unsplash.com/photo-1521791136064-7986c2920216?auto=format&fit=crop&w=1400&q=85"
  };
  const serviceDemoDescriptions={
    "hybrid-cyber":"Request online or in-person cyber-centre and ICT support.",
    "cybersecurity":"Build safer digital habits and request authorised security reviews.",
    "academy":"Learn practical skills through courses, assessments and certificates.",
    "lms-school":"Manage school learning, classes, records and assessments.",
    "data-analysis-classroom":"Learn R, Python, SPSS, Stata and applied statistics.",
    "code-studio":"Write, manage and run code in a dedicated workspace.",
    "barkalmo-ai":"Get AI-powered help for research, writing and problem-solving.",
    "community-hub":"Connect with groups and communities in one dedicated space.",
    "careers":"Explore vacancies and manage your recruitment journey.",
    "ordering":"Browse products, place orders and follow fulfilment.",
    "investor-platform":"Explore investment opportunities and related applications.",
    "website-builder":"Design, preview and publish your own website.",
    "ecommerce-builder":"Set up an online store and manage products and orders.",
    "portfolio-builder":"Create a professional portfolio and publish your work.",
    "creative-studio":"Create CVs, letters and visual designs in one studio.",
    "cinema-studio":"Create cinematic movies, reels, scenes and photorealistic images.",
    "business-commerce":"Discover storefronts, shop online and manage an approved merchant business in one place.",
    "digital-marketing":"Plan digital campaigns, content and online growth.",
    "data-analytics":"Turn data and research into clear insights and dashboards.",
    "web-development":"Build responsive websites and web applications.",
    "software-development":"Create custom software, integrations and workflows.",
    "professional-services":"Request ICT support and professional technology services."
  };
  const heroSlides=publicModules.map(module=>({
    id:module.id,category:(module.group||"BARKALMO SERVICE").toUpperCase(),name:module.name,
    copy:serviceDemoDescriptions[module.id]||"Explore this Barkalmo service and discover how it can help you.",
    image:serviceDemoImages[module.id],alt:module.name+" — service activity",
    typed:"Explore "+module.name+" with Barkalmo.",href:moduleHref(workspacePathFor(module))
  })).filter(slide=>slide.image&&slide.href);
  let slideIndex=0,heroTypingTimer=null,heroAdvanceTimer=null;
  const reducedMotion=window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches===true;
  const typeHeroText=(value)=>{
    window.clearInterval(heroTypingTimer);const target=app.querySelector("#bk-hero-typed");if(!target)return;
    if(reducedMotion){target.textContent=value;return;}
    target.textContent="";let position=0;heroTypingTimer=window.setInterval(()=>{target.textContent=value.slice(0,++position);if(position>=value.length)window.clearInterval(heroTypingTimer);},34);
  };
  const paintSlide=(nextIndex,initial=false)=>{
    const slide=heroSlides[nextIndex],image=app.querySelector("#bk-carousel-image");if(!slide||!image)return;
    const apply=()=>{
      image.src=slide.image;image.alt=slide.alt;
      app.querySelector("#bk-carousel-category").textContent=slide.category;
      app.querySelector("#bk-carousel-name").textContent=slide.name;
      app.querySelector("#bk-carousel-copy").textContent=slide.copy;
      const link=app.querySelector("#bk-carousel-link"),cta=app.querySelector("#bk-carousel-cta");
      link.href=slide.href;link.setAttribute("aria-label","Explore "+slide.name);
      cta.href=slide.href;cta.setAttribute("aria-label","Open "+slide.name);
      typeHeroText(slide.typed);
      app.querySelector("#bk-carousel-current").textContent=String(nextIndex+1).padStart(2,"0");
      image.classList.remove("is-changing");
      const progress=app.querySelector(".bk-carousel-progress i");
      if(progress){progress.style.animation="none";void progress.offsetWidth;progress.style.animation="";}
    };
    if(initial){apply();return;}
    image.classList.add("is-changing");
    window.setTimeout(apply,520);
  };
  heroSlides.forEach(slide=>{const preload=new Image();preload.src=slide.image;});
  app.querySelector("#bk-carousel-total").textContent=String(heroSlides.length).padStart(2,"0");
  paintSlide(0,true);
  const stopHeroRotation=()=>{if(heroAdvanceTimer)window.clearInterval(heroAdvanceTimer);};
  const startHeroRotation=()=>{
    stopHeroRotation();if(reducedMotion||heroSlides.length<2)return;
    heroAdvanceTimer=window.setInterval(()=>{slideIndex=(slideIndex+1)%heroSlides.length;paintSlide(slideIndex);},8000);
  };
  startHeroRotation();
  const carousel=app.querySelector(".bk-service-carousel");
  carousel?.addEventListener("mouseenter",stopHeroRotation);
  carousel?.addEventListener("mouseleave",startHeroRotation);
  carousel?.addEventListener("focusin",stopHeroRotation);
  carousel?.addEventListener("focusout",startHeroRotation);
  const orbitWord=app.querySelector("#bk-orbit-word");let wordIndex=0;const brandWord="BARKALMO";const typeBrand=()=>{if(!orbitWord)return;wordIndex=(wordIndex+1)% (brandWord.length+1);orbitWord.textContent=brandWord.slice(0,wordIndex);};typeBrand();window.setInterval(typeBrand,420);
  const dropdown=app.querySelector(".platform-nav-dropdown-trigger");dropdown?.addEventListener("click",()=>{const root=dropdown.parentElement;const open=root.classList.toggle("is-open");dropdown.setAttribute("aria-expanded",String(open));});dropdown?.parentElement.querySelectorAll("a").forEach(link=>link.addEventListener("click",()=>{dropdown.parentElement.classList.remove("is-open");dropdown.setAttribute("aria-expanded","false");}));
  app.querySelectorAll("[data-category]").forEach(button=>button.addEventListener("click",()=>{state.category=button.dataset.category;render();}));
  app.querySelectorAll("[data-service]").forEach(button=>button.addEventListener("click",()=>{const item=allServices.find(s=>s.id===button.dataset.service);if(item)showService(item);}));
  const serviceSearch=app.querySelector("#platform-service-search");
  serviceSearch.addEventListener("input",event=>{const cursor=event.target.selectionStart;state.query=event.target.value;render();const next=app.querySelector("#platform-service-search");next.focus();next.setSelectionRange(cursor,cursor);});
  const courseSearch=app.querySelector("#platform-course-search");
  courseSearch.addEventListener("input",event=>{const cursor=event.target.selectionStart;state.courseQuery=event.target.value;render();const next=app.querySelector("#platform-course-search");next.focus();next.setSelectionRange(cursor,cursor);});
  const menu=app.querySelector(".platform-menu-toggle");
  menu.addEventListener("click",()=>{const nav=app.querySelector(".platform-nav");const open=nav.classList.toggle("is-open");menu.setAttribute("aria-expanded",String(open));});
  app.querySelectorAll(".platform-nav a").forEach(link=>link.addEventListener("click",()=>{app.querySelector(".platform-nav").classList.remove("is-open");menu.setAttribute("aria-expanded","false");}));
}
render();

async function loadPublicManagementTeam(){
 const target=app.querySelector("#platform-public-team");if(!target)return;
 try{
  const response=await fetch("https://barkalmo-ecosystem-api.onrender.com/v1/public/company/team",{headers:{"Accept":"application/json"}});
  if(!response.ok)throw new Error("Directory unavailable");
  const payload=await response.json(),members=Array.isArray(payload?.data?.members)?payload.data.members:[];
  const labels={system_administrator:"SYSTEM ADMINISTRATOR",ceo_director:"CEO / DIRECTOR",department_head:"DEPARTMENTAL HEAD",customer_care:"CUSTOMER CARE",system_troubleshooter:"SYSTEM TROUBLESHOOTER"};
  target.replaceChildren();
  if(!members.length){const empty=document.createElement("p");empty.className="platform-management-loading";empty.textContent="The management directory is being updated.";target.append(empty);return;}
  for(const member of members){
   const card=document.createElement("article"),role=document.createElement("span"),name=document.createElement("h3"),title=document.createElement("p");
   role.className="platform-management-role";role.textContent=labels[member.roleKey]||"BARKALMO TEAM";
   name.textContent=member.displayName;title.textContent=[member.jobTitle,member.departmentName].filter(Boolean).join(" · ");
   card.append(role,name,title);target.append(card);
  }
 }catch{target.replaceChildren();const note=document.createElement("p");note.className="platform-management-loading";note.textContent="Management information is temporarily unavailable. Please check again shortly.";target.append(note);}
}
loadPublicManagementTeam();
async function loadPublicSocialLinks(){
 const target=app.querySelector("#bk-footer-socials");if(!target)return;
 const labels={facebook:"Facebook",instagram:"Instagram",x:"X",linkedin:"LinkedIn",youtube:"YouTube",tiktok:"TikTok",whatsapp:"WhatsApp"};
 try{
  const response=await fetch("https://barkalmo-ecosystem-api.onrender.com/v1/public/company/social-links",{headers:{Accept:"application/json"},cache:"no-store"});
  if(!response.ok)throw new Error("Social links unavailable");
  const payload=await response.json(),links=Array.isArray(payload?.data?.links)?payload.data.links:[];
  const safeLinks=links.filter(item=>labels[item.platformKey]&&typeof item.destinationUrl==="string"&&/^https:\/\//i.test(item.destinationUrl));
  target.replaceChildren();
  if(!safeLinks.length){const empty=document.createElement("span");empty.className="bk-social-empty";empty.textContent="Follow Barkalmo on social media as our official links are added.";target.append(empty);return;}
  for(const item of safeLinks){
   const anchor=document.createElement("a");anchor.className="bk-social-link";anchor.href=item.destinationUrl;anchor.target="_blank";anchor.rel="noopener noreferrer";anchor.setAttribute("aria-label",labels[item.platformKey]+" — "+(item.handle||"Barkalmo"));
   const mark=document.createElement("span");mark.setAttribute("aria-hidden","true");mark.textContent=({facebook:"f",instagram:"◎",x:"𝕏",linkedin:"in",youtube:"▶",tiktok:"♪",whatsapp:"◉"})[item.platformKey];
   anchor.append(mark);target.append(anchor);
  }
 }catch{target.replaceChildren();const note=document.createElement("span");note.className="bk-social-empty";note.textContent="Social links are temporarily unavailable.";target.append(note);}
}
loadPublicSocialLinks();

async function loadPublicCompanyPartners(){
 const target=app.querySelector("#bk-footer-partners");if(!target)return;
 try{
  const response=await fetch("https://barkalmo-ecosystem-api.onrender.com/v1/public/company/partners",{headers:{Accept:"application/json"},cache:"no-store"});
  if(!response.ok)throw new Error("Partner directory unavailable");
  const payload=await response.json(),partners=Array.isArray(payload?.data?.partners)?payload.data.partners:[];
  const safe=partners.filter(item=>item&&typeof item.organizationName==="string"&&/^https:\/\//i.test(item.logoUrl||"")&&/^https:\/\//i.test(item.destinationUrl||""));
  target.replaceChildren();
  if(!safe.length){const empty=document.createElement("span");empty.className="bk-footer-partner-empty";empty.textContent="Our organization network will be featured here as partnerships are confirmed.";target.append(empty);return;}
  for(const item of safe){const a=document.createElement("a");a.className="bk-footer-partner";a.href=item.destinationUrl;a.target="_blank";a.rel="noopener noreferrer";a.setAttribute("aria-label",item.organizationName+" — "+item.relationshipType);const img=document.createElement("img");img.src=item.logoUrl;img.alt="";img.loading="lazy";img.referrerPolicy="no-referrer";const text=document.createElement("span"),name=document.createElement("span"),type=document.createElement("span");name.className="bk-footer-partner-name";name.textContent=item.organizationName;type.className="bk-footer-partner-type";type.textContent=item.relationshipType; text.append(name,type);a.append(img,text);target.append(a);}
 }catch{target.replaceChildren();const empty=document.createElement("span");empty.className="bk-footer-partner-empty";empty.textContent="Partner information is temporarily unavailable.";target.append(empty);}
}
loadPublicCompanyPartners();

