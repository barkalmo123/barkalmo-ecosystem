import registry from "../config/services.example.json";
import { featureFlags } from "./config/feature-flags.js";
import { getVisibleServices } from "./config/service-registry.js";
import "./styles.css";
import "./ui/design-system.css";

const app = document.querySelector("#app");

const state = {
  query: "",
  category: "all"
};

const categories = [
  ["all", "All services"],
  ["learning", "Learning"],
  ["technology", "Technology"],
  ["business", "Business services"],
  ["community", "Community"]
];

function categoryFor(service) {
  const category = service.category;
  if (category === "education") return "learning";
  if (category === "community") return "community";
  if (["technology", "analytics", "cyber"].includes(category)) return "technology";
  return "business";
}

function safe(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}

function serviceCard(service) {
  const status = service.status ?? "planned";
  const statusLabel = { available: "Available", "in-progress": "In progress", planned: "Planned", maintenance: "Maintenance", retired: "Retired" }[status] ?? "Unverified";
  const description = service.description ?? "Service information will be published as this integration is prepared.";
  return `
    <article class="service-card">
      <div class="card-topline">
        <span class="service-icon" aria-hidden="true">${safe(service.icon ?? "✦")}</span>
        <span class="status status-${safe(status)}">${safe(statusLabel)}</span>
      </div>
      <h3>${safe(service.name)}</h3>
      <p>${safe(description)}</p>
      <div class="card-footer">
        <span class="service-type">${safe(service.type ?? "Barkalmo service")}</span>
${service.id === "building-with-barkalmo" ? '<a class="coming-soon" href="/builder.html">Builder preview ↗</a>' : service.id === "barkalmo-creative-studio" ? '<a class="coming-soon" href="/studio.html">Studio preview ↗</a>' : ""} <button class="details-trigger" type="button" data-service="${safe(service.id)}">Service profile →</button>
      </div>
    </article>
  `;
}

function visibleServices() {
  const services = getVisibleServices(registry, featureFlags);
  return services.filter((service) => {
    const matchesCategory = state.category === "all" || categoryFor(service) === state.category;
    const haystack = `${service.name} ${service.description ?? ""} ${service.id}`.toLowerCase();
    return matchesCategory && haystack.includes(state.query.toLowerCase());
  });
}

function render() {
  const services = visibleServices();
  const total = Array.isArray(registry.services) ? registry.services.length : 0;

  app.innerHTML = `
    <div class="site-shell">
      <header class="topbar">
        <a class="brand" href="#" aria-label="Barkalmo home">
          <span class="brand-mark">b</span>
          <span>barkalmo<span class="brand-dot">.</span></span>
        </a>
        <nav class="top-nav" aria-label="Main navigation">
          <a class="active" href="#services">Ecosystem</a>
          <a href="/builder.html">Website builder</a>
          <a href="#about">About</a>
          <a href="https://barkalmo.co.ke/" target="_blank" rel="noreferrer">Main platform ↗</a>
        </nav>
        <a class="top-cta" href="#services">Explore services <span aria-hidden="true">→</span></a>
      </header>

      <main>
        <section class="hero" id="about">
          <div class="hero-copy">
            <div class="eyebrow"><span class="pulse"></span> ONE CONNECTED DIGITAL ECOSYSTEM</div>
            <h1>Learn. Innovate.<br /><span>Build what’s next.</span></h1>
            <p class="hero-intro">A connected home for Barkalmo’s learning, technology, hybrid cyber services and digital business solutions.</p>
            <div class="hero-actions">
              <a class="button-primary" href="#services">Explore the ecosystem <span aria-hidden="true">↗</span></a>
              <a class="text-link" href="https://barkalmo.co.ke/" target="_blank" rel="noreferrer">Visit Barkalmo platform</a>
            </div>
            <div class="hero-note"><span class="note-line"></span> Independent products. Shared experience. Connected services.</div>
          </div>
          <div class="hero-art" aria-hidden="true">
            <div class="orbit orbit-one"></div>
            <div class="orbit orbit-two"></div>
            <div class="orbit orbit-three"></div>
            <div class="core"><span>b</span><small>BARKALMO</small></div>
            <div class="orbit-node node-one">AI</div>
            <div class="orbit-node node-two">⌘</div>
            <div class="orbit-node node-three">学</div>
            <div class="orbit-node node-four">↗</div>
            <div class="art-caption">A network of ideas<br />and opportunities</div>
          </div>
        </section>

        <section class="metrics" aria-label="Ecosystem overview">
          <div><strong>${total.toString().padStart(2, "0")}</strong><span>Product areas mapped</span></div>
          <div><strong>01</strong><span>Connected ecosystem</span></div>
          <div><strong>∞</strong><span>Room to innovate</span></div>
          <div class="metric-tag"><span class="pulse"></span> Foundation in development</div>
        </section>

        <section class="services-section" id="services">
          <div class="section-heading">
            <div>
              <div class="eyebrow">THE BARKALMO NETWORK</div>
              <h2>Explore the ecosystem<span>.</span></h2>
              <p>Discover the products and services being brought together under one experience.</p>
            </div>
            <div class="registry-label"><span class="registry-dot"></span> Service directory</div>
          </div>
          <div class="filters">
            <div class="category-tabs" role="group" aria-label="Filter services">
              ${categories.map(([value, label]) => `<button class="filter-button ${state.category === value ? "selected" : ""}" data-category="${value}" aria-pressed="${state.category === value}">${label}</button>`).join("")}
            </div>
            <label class="search-box">
              <span aria-hidden="true">⌕</span>
              <input id="service-search" type="search" placeholder="Search services..." value="${safe(state.query)}" />
            </label>
          </div>
          <div class="service-grid">
            ${services.length ? services.map(serviceCard).join("") : '<div class="empty-state">No services match that search. Try another keyword or category.</div>'}
          </div>
          <p class="directory-footnote">Service status is read from the project registry. “Planned” means an integration is catalogued but is not yet presented as a live service.</p>
        </section>

        <section class="manifesto">
          <div class="manifesto-symbol">✳</div>
          <div><div class="eyebrow">THE BARKALMO IDEA</div><h2>Technology that brings<br />possibilities closer.</h2></div>
          <p>From practical learning to digital solutions, Barkalmo is building an ecosystem where people, skills and services can work together.</p>
        </section>
      </main>

      <footer class="footer">
        <a class="brand footer-brand" href="#"><span class="brand-mark">b</span><span>barkalmo<span class="brand-dot">.</span></span></a>
        <span>Learn, innovate, hybrid cyber services.</span>
        <span>© ${new Date().getFullYear()} Barkalmo</span>
      </footer>
    </div>
  `;

  app.querySelectorAll("[data-category]").forEach((button) => {
    button.addEventListener("click", () => {
      state.category = button.dataset.category;
      render();
    });
  });


  app.querySelectorAll("[data-service]").forEach((button) => {
    button.addEventListener("click", () => {
      const service = registry.services.find((item) => item.id === button.dataset.service);
      if (!service) return;
      const statusText = {
        available: "Available",
        "in-progress": "In progress",
        planned: "Planned",
        maintenance: "Under maintenance",
        retired: "Retired"
      }[service.status] ?? "Status not verified";
      const accessUrl = service.publicUrl
        ?? (service.id === "building-with-barkalmo" ? "/builder.html"
        : service.id === "barkalmo-creative-studio" ? "/studio.html" : null);
      const accessLabel = service.publicUrl ? "Open Barkalmo platform"
        : service.id === "building-with-barkalmo" ? "Open builder preview"
        : service.id === "barkalmo-creative-studio" ? "Open studio preview" : "";
      const dialog = document.createElement("dialog");
      dialog.className = "service-dialog";
      dialog.innerHTML = `
        <div class="dialog-top">
          <span class="service-icon" aria-hidden="true">${safe(service.icon ?? "✦")}</span>
          <button class="dialog-close" type="button" aria-label="Close service profile">×</button>
        </div>
        <div class="eyebrow">BARKALMO SERVICE PROFILE</div>
        <h2>${safe(service.name)}</h2>
        <p class="dialog-description">${safe(service.description ?? "Service details are being prepared.")}</p>
        <dl class="service-facts">
          <div><dt>Readiness</dt><dd>${safe(statusText)}</dd></div>
          <div><dt>Integration approach</dt><dd>${safe((service.integrationMode ?? "Not specified").replaceAll("-", " "))}</dd></div>
          <div><dt>Account requirement</dt><dd>${service.requiresAuthentication ? "Sign-in required when enabled" : "No sign-in specified"}</dd></div>
        </dl>
        <p class="dialog-notice">${service.status === "available"
          ? "This entry is marked available in the service registry. This does not imply that every ecosystem feature is connected."
          : "This product is listed in the ecosystem plan, but it is not being represented as a live integrated service."}</p>
        ${accessUrl ? `<a class="button-primary dialog-action" href="${safe(accessUrl)}"${service.publicUrl ? ' target="_blank" rel="noreferrer"' : ""}>${safe(accessLabel)} ↗</a>` : '<span class="dialog-unavailable">No active access route is configured yet.</span>'}
      `;
      app.append(dialog);
      dialog.querySelector(".dialog-close").addEventListener("click", () => dialog.close());
      dialog.addEventListener("click", (event) => {
        if (event.target === dialog) dialog.close();
      });
      dialog.addEventListener("close", () => dialog.remove(), { once: true });
      dialog.showModal();
    });
  });

  const search = app.querySelector("#service-search");
  search.addEventListener("input", (event) => {
    const cursor = event.target.selectionStart;
    state.query = event.target.value;
    render();
    const nextSearch = app.querySelector("#service-search");
    nextSearch.focus();
    nextSearch.setSelectionRange(cursor, cursor);
  });
}

render();
