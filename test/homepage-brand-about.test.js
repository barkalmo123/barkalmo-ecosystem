import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const homepage=readFileSync(new URL("../src/main.js",import.meta.url),"utf8");
const theme=readFileSync(new URL("../public/barkalmo-ecosystem-theme.css",import.meta.url),"utf8");
const platform=readFileSync(new URL("../src/platform.css",import.meta.url),"utf8");
const moduleCatalogue=JSON.parse(readFileSync(new URL("../config/ecosystem-modules.json",import.meta.url),"utf8"));
test("home page keeps module navigation in All Modules",()=>{const nav=homepage.match(/<nav class="platform-nav"[\s\S]*?<\/nav>/)?.[0]||"";assert.match(nav,/<a href="#home">Home<\/a>/);assert.doesNotMatch(nav,/>Products<\/a>/);assert.doesNotMatch(nav,/>Services<\/a>/);assert.doesNotMatch(nav,/<a href="#about">About Us<\/a>/);assert.match(nav,/platform-nav-dropdown-trigger/);assert.match(nav,/publicModules\.filter/);});
test("home page is a dedicated showcase with About Us in the footer",()=>{assert.match(homepage,/id="explore-ecosystem"/);assert.match(homepage,/bk-orbit-stage/);assert.match(homepage,/bk-experience-section/);assert.match(homepage,/bk-footer-main/);assert.match(homepage,/About Barkalmo/);assert.match(homepage,/Our team/);assert.match(homepage,/Address & location/);assert.match(homepage,/loadPublicSocialLinks/);assert.match(homepage,/bk-footer-partners/);assert.match(homepage,/loadPublicCompanyPartners/);assert.doesNotMatch(homepage,/id="services"|id="course-catalogue"|id="products"/);assert.match(homepage,/platform-footer-social/);assert.match(homepage,/bk-footer-navline/);assert.doesNotMatch(homepage,/EXPLORE THE ECOSYSTEM/);assert.match(platform,/bk-experience-path/);assert.match(platform,/bk-footer-main/);assert.match(platform,/bk-footer-partner/);});
test("shared theme uses Barkalmo navy and teal",()=>{assert.match(theme,/--bk-purple:#087f9a/);assert.match(theme,/--bk-purple-dark:#12345b/);assert.match(platform,/--p-purple:#087f9a/);});

test("public help control remains a Help Assistant and escalates official clarification requests to Customer Care",()=>{assert.match(homepage,/Help Assistant/);assert.doesNotMatch(homepage,/Barkalmo AI<\/button>/);assert.match(homepage,/help_assistant_official_clarification/);assert.match(homepage,/team will connect with you as soon as possible/);assert.match(homepage,/api\/customer-care\/cases/);});

test("service carousel gives every public module its own image and direct service link",()=>{
 const block=homepage.match(/const serviceDemoImages=\{([\s\S]*?)\n  \};/)?.[1]||"";
 const pairs=[...block.matchAll(/"([^"]+)":"([^"]+)"/g)].map(match=>[match[1],match[2]]);
 const images=new Map(pairs);
 const publicRows=moduleCatalogue.modules.filter(row=>!row.private&&row.publicPath);
 assert.equal(publicRows.length,23);
 for(const row of publicRows)assert.ok(images.has(row.id),"missing service image for "+row.id);
 assert.equal(new Set(pairs.map(([,url])=>url)).size,publicRows.length,"service images must be unique");
 const descriptionBlock=homepage.match(/const serviceDemoDescriptions=\{([\s\S]*?)\n  \};/)?.[1]||"";
 const descriptions=[...descriptionBlock.matchAll(/"([^"]+)":"([^"]+)"/g)];
 assert.equal(descriptions.length,publicRows.length,"every public module needs concise slide copy");
 assert.ok(descriptions.every(([,copy])=>copy.length<=90),"slide descriptions should stay brief");
 assert.match(homepage,/setInterval\(\(\)=>\{slideIndex=\(slideIndex\+1\)%heroSlides\.length;paintSlide\(slideIndex\);\},8000\)/);
 assert.match(homepage,/id="bk-carousel-link"/);
 assert.match(homepage,/id="bk-carousel-cta"/);
 assert.ok(homepage.includes("const BARKALMO_API_BASE = \"https://barkalmo-ecosystem-api.onrender.com\";"));
 assert.ok(homepage.includes("fetch(`${BARKALMO_API_BASE}/api/ai/chat`"));
 assert.match(platform,/bk-carousel-progress i\{animation-duration:8s\}/);
});
test("home showcase honours reduced-motion preferences and pauses while users inspect a slide",()=>{
 assert.match(homepage,/prefers-reduced-motion/);
 assert.match(homepage,/carousel\?\.addEventListener\("mouseenter",stopHeroRotation\)/);
 assert.match(homepage,/carousel\?\.addEventListener\("focusin",stopHeroRotation\)/);
});

test("All Modules menu opens unified workspace directories and preview links reach the API gateway",()=>{
 const modules=moduleCatalogue.modules.filter(module=>!module.private&&module.publicPath);
 assert.ok(modules.every(module=>typeof module.workspacePath==="string"&&module.workspacePath.startsWith("/")));
 assert.match(homepage,/workspacePathFor\(m\)/);
 assert.match(homepage,/moduleHref\(workspacePathFor\(m\)\)/);
 assert.match(homepage,/barkalmo-ecosystem-preview\.onrender\.com/);
 assert.match(homepage,/BARKALMO_API_BASE\+path/);
});
\ntest("About Barkalmo route and Careers candidate workspace are first-class ecosystem pages",()=>{const about=readFileSync(new URL("../about-us/index.html",import.meta.url),"utf8");const careers=readFileSync(new URL("../careers/index.html",import.meta.url),"utf8");const vite=readFileSync(new URL("../vite.config.js",import.meta.url),"utf8");assert.match(about,/id="team"/);assert.match(about,/id="location"/);assert.match(careers,/candidate-workspace\.html/);assert.match(vite,/about-us\/index\.html/);assert.match(vite,/candidate-workspace\.html/);});\n