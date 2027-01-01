import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const routes=fs.readFileSync("src/gateway/website-builder-routes.js","utf8");
const dispatch=fs.readFileSync("src/builder/website-builder-dispatch.js","utf8");
const mapping=fs.readFileSync("src/gateway/ecosystem-routes.js","utf8");
const page=fs.readFileSync("published-site.html","utf8");
const renderer=fs.readFileSync("src/published-site/main.js","utf8");
const portfolio=fs.readFileSync("src/portfolio/main.js","utf8");
test("Public published-site API is unauthenticated at the route boundary but serves only published snapshots",()=>{
 assert.match(routes,/website-builder-publication[^]*authenticationRequired:false/);
 assert.match(dispatch,/website-builder-publication/);
 assert.match(dispatch,/p\.status='published'/);
 assert.match(dispatch,/website_publications/);
 assert.match(mapping,/website-builder-publication":"websiteBuilder"/);
});
test("Published website viewer uses an isolated sandbox and a restrictive CSP",()=>{
 assert.match(page,/sandbox="allow-scripts"/);
 assert.match(renderer,/default-src 'none'/);
 assert.match(renderer,/connect-src 'none'/);
 assert.match(renderer,/snapshot/);
});
test("Portfolio Builder saves account-owned projects and publishes a public URL",()=>{
 assert.match(portfolio,/api\/v1\/builder\/projects/);
 assert.match(portfolio,/templateId:"barkalmo-professional-portfolio-v1"/);
 assert.match(portfolio,/\/publish/);
 assert.match(portfolio,/published/);
});

test("Portfolio Builder keeps HTML download locked pending server-verified entitlement",()=>{const html=fs.readFileSync("portfolio-builder.html","utf8");assert.match(html,/id="export" disabled/);assert.match(html,/HTML export is locked until your account has a verified paid entitlement/);});

test("Published-site viewer is included in the production Vite build",()=>{const vite=fs.readFileSync("vite.config.js","utf8");assert.match(vite,/"published-site\\.html"/);});
