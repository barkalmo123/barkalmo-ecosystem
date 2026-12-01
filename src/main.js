import registry from "../config/services.example.json";
import courses from "../config/courses.example.json";
import ecosystemModules from "../config/ecosystem-modules.json";
import { featureFlags } from "./config/feature-flags.js";
import { getVisibleServices } from "./config/service-registry.js";
import "./styles.css";
import "./ui/design-system.css";
import "./platform.css";

const app = document.querySelector("#app");
const state = { query: "", category: "all", courseQuery: "" };
const publicModules=(ecosystemModules.modules??[]).filter(m=>!m.private&&m.publicPath);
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
    "investor-platform":"📈","data-analytics":"📊","cybersecurity":"🛡️",
    "building-with-barkalmo":"🌐","website-builder":"🌐","barkalmo-creative-studio":"🎨",
    "creative-studio":"🎨","web-development":"🧩","ecommerce-builder":"🛍️",
    "portfolio-builder":"🗂️","business-eshops":"🏪","merchant-portal":"🧾",
    "digital-marketing":"📣","software-development":"⚙️","data-analysis-classroom":"📚",
    "professional-services":"🧰","customer-checkout":"🧺"
  };
  return icons[id] || "◆";
}
function statusLabel(status) {
  return ({available:"Listed as available","in-progress":"In progress",planned:"In the roadmap",maintenance:"Maintenance",retired:"Retired"})[status] ?? "Status unverified";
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
const previewAliases={"building-with-barkalmo":"website-builder","barkalmo-creative-studio":"creative-studio","customer-checkout":"ordering"};
function previewFor(service){return publicModules.find(module=>module.id===(previewAliases[service.id]??service.id));}
function serviceCard(service) {
  return `<article class="platform-service-card">
    <div class="platform-card-top"><span class="platform-service-icon" aria-hidden="true">${serviceIcon(service.id)}</span><span class="platform-status status-${safe(service.status ?? "planned")}">${safe(statusLabel(service.status))}</span></div>
    <h3>${safe(service.name)}</h3><p>${safe(service.description)}</p>
    <div class="platform-card-bottom"><small>${safe(service.type ?? "Barkalmo service")}</small><a class="platform-link" href="${safe(previewFor(service)?.publicPath??"#services")}">Preview service ↗</a></div>
  </article>`;
}
function courseCard(course) {
  return `<article class="platform-course-card"><span class="platform-course-category">${safe(course.category)}</span><h3>${safe(course.title)}</h3>
  <p>${safe((course.topics ?? []).slice(0,4).join(" · "))}</p><a class="platform-course-state" href="/academy.html">Open live Academy catalogue ↗</a></article>`;
}
function showService(service) {
  const dialog = document.createElement("dialog");
  dialog.className = "platform-dialog";
  const route = service.id === "hybrid-cyber" ? "/services/hybrid-cyber/" : service.id === "academy" ? "/academy.html" : service.id === "building-with-barkalmo" ? "/builder.html" : service.id === "ecommerce-builder" ? "/store-builder.html" : service.id === "portfolio-builder" ? "/portfolio-builder.html" : service.id === "business-eshops" ? "/business-eshops.html" : service.id === "customer-checkout" ? "/customer-checkout.html" : service.id === "merchant-portal" ? "/merchant-workspace.html" : service.id === "barkalmo-creative-studio" ? "/studio.html" : service.id === "careers" ? "/careers/" : service.id === "code-studio" ? "/code-studio/overview.html" : previewFor(service)?.publicPath ?? null;
  dialog.innerHTML = `<div class="platform-dialog-head"><span class="platform-service-icon" aria-hidden="true">${serviceIcon(service.id)}</span><button class="platform-dialog-close" aria-label="Close">×</button></div>
  <span class="platform-eyebrow">BARKALMO SERVICE PROFILE</span><h2>${safe(service.name)}</h2><p>${safe(service.description)}</p>
  <dl><div><dt>Readiness</dt><dd>${safe(statusLabel(service.status))}</dd></div><div><dt>Integration</dt><dd>${safe((service.integrationMode ?? "Not specified").replaceAll("-"," "))}</dd></div><div><dt>Account</dt><dd>${service.requiresAuthentication ? "Required when enabled" : "Not specified"}</dd></div></dl>
  <div class="platform-dialog-note">${service.status === "available" ? "This is the readiness label in the service registry; it does not mean all ecosystem workflows are connected." : "This capability is included in the ecosystem plan and is not being presented as a live integrated service."}</div>
  ${route ? `<a class="platform-primary-button" href="${route}">${service.id === "academy" ? "Open Academy portal ↗" : "Open current preview ↗"}</a>` : '<span class="platform-muted">A connected access route is not configured yet.</span>'}`;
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
  const productIds = ["academy","lms-school","hybrid-cyber","code-studio","community-hub","barkalmo-ai","careers","ordering","investor-platform","building-with-barkalmo","barkalmo-creative-studio","ecommerce-builder","portfolio-builder","business-eshops","merchant-portal","data-analysis-classroom","digital-marketing","web-development","software-development","professional-services"];
  const products = productIds.map(id => allServices.find(item=>item.id===id)).filter(Boolean);
  app.innerHTML = `
  <div class="platform-shell">
    <header class="platform-header">
      <a class="platform-brand" href="#home" aria-label="Barkalmo home"><span class="platform-brand-mark"><img src="/barkalmo-digital-logo.svg" alt="Barkalmo Digital Platform logo"></span><span>barkalmo<span>.</span></span></a>
      <button class="platform-menu-toggle" aria-expanded="false" aria-controls="platform-nav">☰ <span>Menu</span></button>
      <nav class="platform-nav" id="platform-nav" aria-label="Main navigation">
        <a href="#home">Home</a><a href="#about">About Us</a><div class="platform-nav-dropdown"><button class="platform-nav-dropdown-trigger" type="button" aria-expanded="false">All Modules ⌄</button><div class="platform-nav-dropdown-menu">${moduleGroups.map(group=>`<section><b>${safe(group)}</b>${publicModules.filter(m=>(m.group||"Services")===group).map(m=>`<a href="${safe(m.publicPath)}">${safe(m.name)} ↗</a>`).join("")}</section>`).join("")}</div></div><a href="#contact">Contact</a><a href="/customer-care.html">Customer Care</a>
      </nav>
      <a class="platform-header-cta" href="/login.html">Sign in <span>↗</span></a>
    </header>
    <main>
      <section class="platform-hero" id="home">
        <div class="platform-hero-copy"><span class="platform-eyebrow"><i></i> LEARN · INNOVATE · HYBRID CYBER SERVICES</span>
          <h1>Ideas become<br><em>digital possibilities.</em></h1>
          <p>Barkalmo brings practical learning, technology, cyber services and digital solutions together—helping people and organisations move forward.</p>
          <div class="platform-hero-actions"><a class="platform-primary-button" href="#services">Explore our services <span>↗</span></a><a class="platform-secondary-link" href="#about">Discover Barkalmo</a></div>
          <div class="platform-trust-line"><span>✦</span> One ecosystem. Distinct products. Shared possibilities.</div>
        </div>
        <div class="platform-hero-visual" aria-label="Illustration of connected Barkalmo services">
          <div class="platform-glow"></div><div class="platform-ring ring-a"></div><div class="platform-ring ring-b"></div><div class="platform-ring ring-c"></div>
          <div class="platform-orb"><b>b</b><small>BARKALMO</small></div>
          <span class="platform-float float-ai">AI</span><span class="platform-float float-code">⌘</span><span class="platform-float float-learn">学</span><span class="platform-float float-data">↗</span>
          <div class="platform-visual-caption">Connect skills<br>to opportunity</div>
        </div>
      </section>
      <section class="platform-showcase"><div class="platform-showcase-head"><span class="platform-section-kicker">EXPLORE THE ECOSYSTEM</span><a href="#services">View all services ↗</a></div><div class="platform-showcase-track">${[...showcaseIds,...showcaseIds].map(id=>{const m=publicModules.find(x=>x.id===id);return m?`<a class="platform-showcase-card" href="${safe(m.publicPath)}"><span>${safe(m.group||"Barkalmo")}</span><b>${safe(m.name)}</b><small>Explore preview ↗</small></a>`:"";}).join("")}</div></section>
      <section class="platform-highlights" aria-label="Barkalmo focus areas"><div><b>01</b><span>Learning & development</span></div><div><b>02</b><span>Technology & innovation</span></div><div><b>03</b><span>Hybrid cyber services</span></div><div><b>04</b><span>Digital business solutions</span></div></section>
      <section class="platform-section platform-about" id="about">
        <div class="platform-section-kicker">ABOUT BARKALMO</div>
        <div class="platform-about-grid"><div><h2>Technology with a<br><em>human purpose.</em></h2><p class="platform-about-lead">Learn. Innovate. Hybrid Cyber Services.</p></div>
        <div><p>Barkalmo is a technology and digital services company connecting practical learning, software, data, AI, cybersecurity and hybrid cyber services. We use technology to make knowledge, tools and digital opportunities more accessible to people and organisations.</p><p>Our ecosystem brings these services together while each specialist product retains its own workflows, teams and data responsibilities.</p></div></div>
        <div class="platform-about-pillars">
          <article><span>OUR MISSION</span><h3>Make digital capability accessible.</h3><p>Equip people and organisations with useful skills, trusted technology and practical digital services that solve real problems.</p></article>
          <article><span>OUR VISION</span><h3>A connected, empowered digital community.</h3><p>Grow an inclusive ecosystem where learning, innovation and responsible technology create lasting opportunity.</p></article>
          <article><span>OUR VIRTUES</span><h3>How we work.</h3><p>Integrity · Knowledge · Innovation · Service · Collaboration · Compassion · Discipline · Empowerment.</p></article>
        </div>
        <div class="platform-management"><div class="platform-management-heading"><div><span class="platform-section-kicker">LEADERSHIP & MANAGEMENT</span><h2>The people responsible<br><em>for the ecosystem.</em></h2></div><p>The public directory includes the Barkalmo-Connected System Administrator, CEO/Director and only approved departmental and operational appointments. Departmental appointments are controlled by the Superadmin workspace.</p></div>
          <div class="platform-management-grid" id="platform-public-team" aria-live="polite"><p class="platform-management-loading">Loading the approved Barkalmo management team…</p></div>
        </div>
      </section>
      <section class="platform-section" id="services"><div class="platform-section-heading"><div><span class="platform-section-kicker">WHAT WE DO</span><h2>Services built around<br><em>your next step.</em></h2><p>Explore Barkalmo's service areas. Availability labels reflect the current project registry.</p></div><span class="platform-section-count">${String(allServices.length).padStart(2,"0")} AREAS MAPPED</span></div>
        <div class="platform-filter-row"><div class="platform-filter-tabs" role="group" aria-label="Filter services">${categories.map(([value,label])=>`<button data-category="${value}" class="${state.category===value?"active":""}" aria-pressed="${state.category===value}">${label}</button>`).join("")}</div><label class="platform-search"><span>⌕</span><input id="platform-service-search" type="search" placeholder="Find a service..." value="${safe(state.query)}"></label></div>
        <div class="platform-service-grid">${visible.length?visible.map(serviceCard).join(""):'<div class="platform-empty">No matching services. Try a different search or category.</div>'}</div>
        <p class="platform-footnote">A listed service is not necessarily connected to live operations. Planned and in-progress products will be activated after integration and acceptance testing.</p>
      </section>
      <section class="platform-academy" id="academy"><div class="platform-academy-copy"><span class="platform-eyebrow">BARKALMO ACADEMY</span><h2>Learn skills that<br><em>move you forward.</em></h2><p>Explore learning pathways in productivity, data analysis, programming, AI, cybersecurity and digital marketing.</p><div class="platform-academy-actions"><a class="platform-light-button" href="/academy.html">Explore full course catalogue ↗</a><span>Academy is distinct from LMS School.</span></div></div><div class="platform-academy-side"><div class="academy-mini-card"><span>01 / DATA</span><b>Data analysis<br>& statistics</b><small>R · Python · Stata · SPSS</small></div><div class="academy-mini-card"><span>02 / DIGITAL</span><b>Technology<br>& development</b><small>Web · Databases · AI</small></div><div class="academy-mini-card"><span>03 / CAREER</span><b>Professional<br>development</b><small>Office · Marketing · Cybersecurity</small></div></div></section>
      <section class="platform-section" id="course-catalogue"><div class="platform-section-heading"><div><span class="platform-section-kicker">LEARNING PATHWAYS</span><h2>Explore the <em>catalogue.</em></h2><p>Explore learning pathways, then view published courses, fees and enrolment availability in the live Academy portal.</p></div><label class="platform-search"><span>⌕</span><input id="platform-course-search" type="search" placeholder="Search courses..." value="${safe(state.courseQuery)}"></label></div><div class="platform-course-grid">${courseItems.slice(0,9).map(courseCard).join("")}</div><p class="platform-footnote">Showing up to nine matching catalogue entries. <a href="/academy.html">Open the full Academy catalogue and request enrolment ↗</a>. Academy remains separate from LMS School.</p></section>
      <section class="platform-section platform-products" id="products"><div class="platform-section-heading"><div><span class="platform-section-kicker">CONNECTED PRODUCTS</span><h2>Different tools.<br><em>One ecosystem.</em></h2><p>Specialist products keep their own identity and data boundaries while being connected through shared platform services.</p></div></div><div class="platform-product-grid">${products.map(p=>`<article><span class="platform-product-icon" aria-hidden="true">${serviceIcon(p.id)}</span><h3>${safe(p.name)}</h3><p>${safe(p.description)}</p><small>${safe(statusLabel(p.status))}</small>${p.id === "careers" ? '<a class="platform-primary-button" href="/careers/">Explore Careers ↗</a>' : p.id === "code-studio" ? '<a class="platform-primary-button" href="/code-studio/overview.html">Code Studio overview ↗</a>' : '<button data-service="' + safe(p.id) + '">View product details ↗</button>'}</article>`).join("")}</div></section>
      <section class="platform-cyber" id="hybrid-cyber"><div><span class="platform-eyebrow">HYBRID CYBER SERVICES</span><h2>Digital help,<br>closer to you.</h2><p>Apply for online and physical cyber-centre services, receive updates, track requests and reach the responsible team through the central Barkalmo Customer Care desk.</p><a href="/hybrid-cyber.html" class="platform-light-button">Open Hybrid Cyber portal ↗</a><a href="/customer-care.html?module=hybrid-cyber" class="platform-secondary-link">Get Cyber support</a></div><div class="platform-cyber-points"><span>01 <b>Digital services & support</b></span><span>02 <b>Technical assistance</b></span><span>03 <b>Cybersecurity awareness</b></span><span>04 <b>Remote and physical service journeys</b></span></div></section>
      <section class="platform-contact" id="contact"><div><span class="platform-section-kicker">START A CONVERSATION</span><h2>What can we help<br><em>you make possible?</em></h2><p>Reach out about learning, digital services, technology projects or business support.</p></div><div class="platform-contact-card"><span>CONTACT BARKALMO</span><h3>Let's talk about your next step.</h3><p>Reach the central Barkalmo Customer Care team for help with any service or product across the ecosystem.</p><a class="platform-primary-button" href="/customer-care.html">Open Barkalmo Customer Care ↗</a></div></section>
      <section class="platform-account" id="account"><span>ACCOUNT ACCESS</span><h2>Sign in to your Barkalmo workspace.</h2><p>Use your verified Barkalmo ecosystem account to continue. Access to each product is controlled by its own approved permissions and integrations.</p><a class="platform-primary-button" href="/login.html">Open secure sign-in ↗</a></section>
    </main>
    <footer class="platform-footer"><a class="platform-brand" href="#home"><span class="platform-brand-mark"><img src="/barkalmo-digital-logo.svg" alt="Barkalmo"></span><span>barkalmo<span>.</span></span></a><span>Learn, innovate, hybrid cyber services.</span><span>© ${new Date().getFullYear()} Barkalmo</span></footer>
  </div>`;
  const dock=document.createElement("div");dock.className="bk-help-dock";dock.innerHTML='<button class="bk-help-launcher" type="button" aria-expanded="false">✦ Help</button><section class="bk-help-window" hidden><header class="bk-help-head"><b>Barkalmo Help Assistant · drag to move</b><button type="button" aria-label="Close">×</button></header><div class="bk-help-body"><p>Explore the ecosystem or reach our support team.</p><a href="/portal.html">Browse all modules ↗</a><a href="/customer-care.html">Contact customer care ↗</a><a href="/account.html?mode=create">Create a free account ↗</a><a href="/account.html?mode=signin">Sign in ↗</a></div><form><input aria-label="Ask for help" placeholder="What do you need help with?"><button>Ask</button></form></section>';document.querySelector(".bk-help-dock")?.remove();document.body.append(dock);
  const launcher=dock.querySelector(".bk-help-launcher"),panel=dock.querySelector(".bk-help-window");launcher.addEventListener("click",()=>{panel.hidden=!panel.hidden;launcher.setAttribute("aria-expanded",String(!panel.hidden));});dock.querySelector("header button").addEventListener("click",()=>{panel.hidden=true;launcher.setAttribute("aria-expanded","false");});dock.querySelector("form").addEventListener("submit",e=>{e.preventDefault();const input=dock.querySelector("input"),q=input.value.trim().toLowerCase();if(!q)return;const terms=q.split(/\s+/).filter(Boolean);const matches=publicModules.filter(m=>{const hay=[m.name,m.description,...(m.keywords??[])].join(" ").toLowerCase();return terms.some(term=>hay.includes(term));}).slice(0,4);const answer=document.createElement("div");answer.className="bk-help-answer";answer.textContent=matches.length?"Here are the closest matching Barkalmo services:":"I could not find an exact match. Customer Care can guide you further.";dock.querySelector(".bk-help-body").append(answer);matches.forEach(m=>{const a=document.createElement("a");a.href=m.publicPath;a.textContent=m.name+" · Open preview ↗";answer.append(a);});if(!matches.length){const a=document.createElement("a");a.href="/customer-care.html?query="+encodeURIComponent(input.value.trim());a.textContent="Ask Customer Care ↗";answer.append(a);}input.value="";});let drag=null;const head=dock.querySelector("header");head.addEventListener("pointerdown",e=>{if(e.target.closest("button"))return;drag={x:e.clientX-dock.offsetLeft,y:e.clientY-dock.offsetTop};head.setPointerCapture(e.pointerId);});head.addEventListener("pointermove",e=>{if(!drag)return;dock.style.left=Math.max(8,Math.min(innerWidth-dock.offsetWidth-8,e.clientX-drag.x))+"px";dock.style.top=Math.max(8,Math.min(innerHeight-dock.offsetHeight-8,e.clientY-drag.y))+"px";dock.style.right="auto";dock.style.bottom="auto";});head.addEventListener("pointerup",()=>drag=null);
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
