import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("Data Analysis Classroom exposes published Academy tracks and an honest quote-first enquiry route", async () => {
  const html = await read("../public/services/data-analysis-classroom/index.html");
  for (const term of ["R & statistics", "Python analytics", "Stata & SPSS", "Machine learning", "service=data-analysis-classroom", "data-analysis-r", "data-analysis-python", "data-analysis-stata", "data-analysis-spss", "machine-learning-r", "machine-learning-python", "Request a training quote", "/digital/academy/"]) {
    assert.ok(html.includes(term), "Missing classroom item: " + term);
  }
  assert.match(html, /Fees and cohort dates are confirmed individually/i);
  assert.doesNotMatch(html, /enrolment.*not yet activated/i);
});

test("Cybersecurity service intake requires explicit authorization and a defined scope", async () => {
  const html = await read("../public/services/cybersecurity/index.html");
  assert.match(html, /written authorization/i);
  assert.match(html, /defined asset list/i);
  assert.ok(html.includes("service=cybersecurity"));
});

test("Digital Marketing explains client approvals and has a customer request route", async () => {
  const html = await read("../public/services/digital-marketing/index.html");
  for (const term of ["Search visibility", "Social media", "Campaigns", "Performance", "client approval", "service=digital-marketing"]) {
    assert.ok(html.toLowerCase().includes(term.toLowerCase()), "Missing marketing detail: " + term);
  }
});

test("Investor Platform does not advertise an unapproved offer or collect funds", async () => {
  const html = await read("../public/services/investor-platform/index.html");
  assert.match(html, /No public fundraising/i);
  assert.match(html, /legal, regulatory and internal approval/i);
  assert.ok(html.includes("service=investor-platform"));
});

test("Creative Studio CV drafts are explicitly saved and restored locally and the service page opens the workspace", async () => {
  const source = await read("../src/studio/main.js");
  const page = await read("../public/services/creative-studio/index.html");
  assert.ok(source.includes("barkalmo.creative-studio.cv.v1"));
  assert.ok(source.includes('id="cv-save"'));
  assert.ok(source.includes('id="cv-restore"'));
  assert.ok(source.includes('id="image-cloud-save"'));
  assert.ok(source.includes('id="image-cloud-open"'));
  assert.ok(page.includes('href="/digital/creative-studio/"'));
});

test("Portfolio Builder keeps HTML download locked pending a verified entitlement and exposes its workspace entry", async () => {
  const html = await read("../portfolio-builder.html");
  const page = await read("../public/services/portfolio-builder/index.html");
  assert.ok(html.includes('id="export" disabled'));
  assert.match(html, /HTML export is locked until your account has a verified paid entitlement/);
  assert.doesNotMatch(html, /createHTMLDocument/);
  assert.ok(page.includes('href="/digital/portfolio-builder/"'));
});

test("Offline Company System remains separate from the experimental Barkalmo DB", async () => {
  const doc = await read("../products/offline-company-system/README.md");
  assert.match(doc, /separate Barkalmo product/i);
  assert.match(doc, /offline mode is read-only/i);
  assert.match(doc, /Barkalmo DB v0.3 remains a separate, experimental product/i);
  assert.match(doc, /connector remains disabled/i);
});

test("LMS School remains distinct from Academy and links through the unified directory", async () => {
  const html = await read("../public/services/lms-school/index.html");
  assert.match(html, /distinct product/i);
  assert.ok(html.includes("service=lms-school"));
  assert.match(html, /href="\/digital\/lms-school\/school-onboarding\.html"/);
  assert.match(html, /href="\/digital\/lms-school\/"/);
  assert.doesNotMatch(html, /https:\/\/lms-school\.onrender\.com/i);
});

test("Ordering landing page does not invite live checkout before durable storage is ready",async()=>{
 const page=await read("../public/services/ordering/index.html");
 assert.match(page,/Customer checkout is paused/i);
 assert.match(page,/durable cloud storage/i);
 assert.ok(page.includes("service=ordering"));
 assert.doesNotMatch(page,/barkalmo-order-platform\.onrender\.com/);
});

test("Careers landing page opens the unified candidate workspace and accurately gates vacancies",async()=>{
 const page=await read("../public/services/careers/index.html");
 assert.ok(page.includes('href="/digital/careers/"'));
 assert.match(page,/Candidate profiles are available/i);
 assert.match(page,/approved workforce requisitions/i);
});

test("LMS School landing page offers registration and an existing-school workspace entry",async()=>{
 const page=await read("../public/services/lms-school/index.html");
 assert.ok(page.includes('href="/digital/lms-school/school-onboarding.html"'));
 assert.ok(page.includes('href="/digital/lms-school/"'));
 assert.match(page,/no school tenants are registered yet/i);
});
test("Community Hub landing page describes configured shared sign-in without removing local recovery",async()=>{
 const page=await read("../public/services/community-hub/index.html");
 assert.match(page,/Shared Barkalmo sign-in is configured/i);
 assert.match(page,/local Community sign-in remains available/i);
 assert.ok(page.includes('href="/digital/community/"'));
});
test("Code Studio landing page links to its unified workspace and accurately reports central account and runtime support",async()=>{
 const page=await read("../public/services/code-studio/index.html");
 assert.ok(page.includes('href="/digital/code-studio/"'));
 assert.match(page,/Central Barkalmo sign-in and owner-scoped cloud projects are integrated/i);
 assert.match(page,/managed cloud execution is available only for the currently supported languages/i);
 assert.match(page,/Sign in with your central Barkalmo account/i);
 assert.match(page,/isolated worker for supported languages/i);
 assert.doesNotMatch(page,/workspace sign-in and project account remain separate/i);
});

test("E-commerce service exposes draft store building without promising unconfigured live checkout",async()=>{
 const page=await read("../public/services/ecommerce-builder/index.html");
 assert.ok(page.includes('href="/digital/ecommerce-builder/"'));
 assert.match(page,/Draft store-building is available/i);
 assert.match(page,/live checkout, tax, shipping, merchant settlement and public publishing remain gated/i);
});

test("Merchant onboarding is a real signed-in application without public demo review data",async()=>{
 const page=await read("../merchant-onboarding.html");
 const script=await read("../src/commerce/merchant-onboarding-live.js");
 assert.ok(page.includes("Become a Barkalmo Merchant"));
 assert.ok(page.includes('id="adminMode"'));
 assert.doesNotMatch(page,/id="adminView"|Admin demo|Save draft/);
 assert.ok(script.includes('../auth/supabase-browser.js'));
 assert.ok(script.includes('window.location.hostname==="barkalmo-ecosystem-preview.onrender.com"'));
 assert.ok(script.includes('/v1/merchant/applications'));
});
test("E-shops and merchant portal expose the real merchant application and workspace routes",async()=>{
 const directory=await read("../public/services/business-eshops/index.html");
 const portal=await read("../public/services/merchant-portal/index.html");
 for(const page of [directory,portal]){
  assert.ok(page.includes('href="/merchant-onboarding.html"'));
  assert.ok(page.includes('href="/digital/merchant-portal/"'));
 }
 assert.match(directory,/no approved public storefronts/i);
});

test("Merchant workspace and moderation consoles call the same-origin ecosystem API",async()=>{
 const workspace=await read("../src/commerce/merchant-workspace-live.js");
 const moderation=await read("../src/commerce/catalogue-moderation.js");
 for(const source of [workspace,moderation]){
  assert.ok(source.includes("barkalmo-ecosystem-preview.onrender.com"));
  assert.ok(source.includes("barkalmo-business-commerce-preview.onrender.com"));
  assert.ok(source.includes("window.location.origin"));
 }
});

test("Public marketplace, storefront and checkout use central auth with the unified API origin",async()=>{
 const directory=await read("../business-eshops.html");
 const checkout=await read("../customer-checkout.html");
 const storefront=await read("../src/commerce/public-storefront.js");
 assert.ok(directory.includes('/src/auth/supabase-browser.js'));
 for(const source of [directory,checkout,storefront]){
  assert.ok(source.includes("barkalmo-ecosystem-preview.onrender.com"));
  assert.ok(source.includes("window.location.origin")||source.includes("location.origin"));
 }
 assert.ok(checkout.includes("/src/auth/supabase-browser.js"));
 assert.ok(storefront.includes("/src/auth/supabase-browser.js"));
});

test("Academy catalogue only offers enrolment when the course is open",async()=>{
 const page=await read("../public/services/academy/index.html");
 assert.ok(page.includes("c.enrollmentOpen"));
 assert.ok(page.includes("Request course information"));
 assert.ok(page.includes("location.origin"));
 assert.ok(page.includes("Enrolment is currently closed"));
});

test("Academy portal gives an enquiry path when enrollment is closed and uses the unified API",async()=>{
 const source=await read("../src/academy/academy-portal.js");
 assert.ok(source.includes("c.enrollmentOpen?"));
 assert.ok(source.includes("Request course information"));
 assert.ok(source.includes("window.location.origin"));
});
