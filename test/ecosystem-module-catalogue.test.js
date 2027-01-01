import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const root=process.cwd();
const catalogue=JSON.parse(readFileSync(resolve(root,"config/ecosystem-modules.json"),"utf8"));

test("ecosystem module ids are unique and public services have crawlable landing pages",()=>{
 const ids=catalogue.modules.map(item=>item.id);
 assert.equal(new Set(ids).size,ids.length,"module ids must be unique");
 const publicModules=catalogue.modules.filter(item=>!item.private);
 assert.ok(publicModules.length>=20);
 for(const item of publicModules){
  assert.equal(item.publicPath,`/services/${item.id}/`);
  const page=resolve(root,"public",item.publicPath.slice(1),"index.html");
  assert.ok(existsSync(page),`missing SEO landing page for ${item.id}`);
  const html=readFileSync(page,"utf8");
  assert.match(html,/<title>[^<]+<\/title>/);
  assert.match(html,/<meta name="description"/);
  assert.match(html,/<link rel="canonical"/);
  assert.match(html,/"@type":"Service"/);
 }
});

test("private workspaces are not exposed as public SEO modules",()=>{
 for(const item of catalogue.modules.filter(item=>item.private)){
  assert.equal(item.publicPath,undefined);
  if(item.path)assert.ok(item.path.startsWith("/"));
 }
});

test("the unified portal is included in the Vite production build",()=>{
 const vite=readFileSync(resolve(root,"vite.config.js"),"utf8");
 assert.match(vite,/"portal.html"/);
 assert.ok(existsSync(resolve(root,"portal.html")));
});


test("Academy catalogue stays in foundation until lessons, assessments and enrolment are ready",()=>{
 const academy=catalogue.modules.find(item=>item.id==="academy");
 assert.ok(academy);
 assert.equal(academy.status,"foundation");
 assert.match(academy.description,/13 published course records/);
 assert.match(academy.description,/Learner enrolment remains closed/);
 assert.equal(academy.path,"/digital/academy/");
 for(const [id,path] of [["hybrid-cyber","/digital/hybrid-cyber/"],["website-builder","/digital/website-builder/"],["ecommerce-builder","/digital/ecommerce-builder/"],["business-commerce","/digital/business-commerce/"]]){
  const item=catalogue.modules.find(entry=>entry.id===id);
  assert.ok(item,`missing completed module: ${id}`);
  assert.equal(item.status,"connected",`${id} should be listed as connected pending end-to-end release verification`);
  assert.equal(item.path,path,`${id} should expose its workspace route`);
 }
 const commerce=catalogue.modules.filter(item=>["business-eshops","merchant-portal","business-commerce"].includes(item.id));
 assert.deepEqual(commerce.map(item=>item.id),["business-commerce"]);
 assert.equal(commerce[0].name,"Business Commerce");
 assert.equal(commerce[0].status,"connected");
 assert.equal(commerce[0].publicPath,"/services/business-commerce/");
 assert.ok(readFileSync(resolve(root,"vite.config.js"),"utf8").includes('"digital/business-commerce/index.html"'));
 const vite=readFileSync(resolve(root,"vite.config.js"),"utf8");
 for(const page of ["academy.html","academy-operations.html","academy-enrolments.html","academy-learning.html","academy-certificate.html","academy-sessions.html","academy-billing.html","academy-finance.html","academy-billing-admin.html"]){
  assert.ok(existsSync(resolve(root,page)),`missing Academy page: ${page}`);
  assert.ok(vite.includes(`"${page}"`),`Academy page is missing from the production build: ${page}`);
 }
});

test("Careers is published with candidate and recruiter workspaces in the production build",()=>{
 const careers=catalogue.modules.find(item=>item.id==="careers");
 assert.ok(careers);
 assert.equal(careers.status,"connected");
 assert.equal(careers.path,"/digital/careers/");
 const vite=readFileSync(resolve(root,"vite.config.js"),"utf8");
 for(const page of ["candidate-workspace.html","careers/index.html","careers/recruiter/index.html"]){
  assert.ok(existsSync(resolve(root,page)),`missing Careers page: ${page}`);
  assert.ok(vite.includes(`"${page}"`),`Careers page is missing from the production build: ${page}`);
 }
 const candidate=readFileSync(resolve(root,"candidate-workspace.html"),"utf8");
 assert.match(candidate,/candidate-cv-ui\.js/);
});

test("every public service has a customer enquiry route in the portal and central help desk",()=>{
 const publicModules=catalogue.modules.filter(item=>!item.private);
 const portal=readFileSync(resolve(root,"src/portal/main.js"),"utf8");
 const support=readFileSync(resolve(root,"src/support/customer-care.js"),"utf8");
 const adminSupport=readFileSync(resolve(root,"src/support/customer-care-admin.js"),"utf8");
 assert.match(portal,/customer-care\.html\?module=/);
 assert.match(portal,/Request this service/);
 assert.match(support,/modules\.modules\.filter\(item=>!item\.private\)/);
 assert.match(support,/value:item\.id/);
 assert.ok(adminSupport.includes("modules.modules.filter(item=>!item.private)"));
 assert.ok(adminSupport.includes("value:item.id"));
 assert.match(adminSupport,/search\.addEventListener\("input",\(\)=>\{state\.query=search\.value;applyCaseFilters\(\)\}\)/);
 assert.match(adminSupport,/function applyCaseFilters\(\)/);
 for(const item of publicModules){
  assert.ok(item.publicPath, `${item.id} must retain its public information page`);
  assert.ok(!item.private, `${item.id} must remain customer-facing`);
 }
});
