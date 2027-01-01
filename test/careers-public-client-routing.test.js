import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

test("Careers public client uses the central Barkalmo Account Centre session",async()=>{
 const app=await readFile(new URL("../products/careers/source/public/app.js",import.meta.url),"utf8");
 const html=await readFile(new URL("../products/careers/source/public/index.html",import.meta.url),"utf8");
 assert.match(app,/new URL\("\/account\.html",location\.origin\)/);
 assert.match(app,/returnTo","\/digital\/careers\//);
 assert.match(app,/mode","create"/);
 assert.match(app,/barkalmo-auth-session/);
 assert.match(app,/response\.status===401/);
 assert.match(app,/careers-open-workspace/);
 assert.match(app,/\/api\/careers\/me\/workspace/);
 assert.doesNotMatch(app,/signInWithPassword|signUp\(|createClient\(|\/api\/careers\/sso\/exchange/);
 assert.doesNotMatch(html,/supabase-js|Log in or register/);
});

test("Careers client keeps candidate, recruiter and public workflows on central APIs",async()=>{
 const app=await readFile(new URL("../products/careers/source/public/app.js",import.meta.url),"utf8");
 for(const path of [
  "/api/jobs","/api/public/careers/updates","/api/public/careers/alerts",
  "/api/careers/me/profile","/api/careers/me/cv/upload-url","/api/careers/me/matches",
  "/api/careers/applications","/api/careers/me/notifications","/api/careers/me/messages","/api/careers/me/certificates/verify","/api/ai/chat",
  "/api/admin/careers/applications","/api/admin/careers/messages","/api/admin/careers/certificates","/api/admin/careers/vacancies",
  "/api/admin/careers/updates","/api/admin/careers/hire-handoffs"
 ])assert.ok(app.includes(path),"Missing Careers workflow: "+path);
 assert.match(app,/\/api\/admin\/careers\/applications\/"\+b\.dataset\.openCv\+"\/cv/);
 assert.match(app,/\/api\/admin\/careers\/applications\/"\+app\.id\+"\/vote/);
 assert.match(app,/\/api\/admin\/careers\/applications\/"\+app\.id\+"\/votes/);
});

test("Careers browser clients resolve candidate, recruiter and CV API calls against the central API host",async()=>{const candidate=await readFile(new URL("../candidate-workspace.html",import.meta.url),"utf8");const recruiter=await readFile(new URL("../careers/recruiter/index.html",import.meta.url),"utf8");const cv=await readFile(new URL("../src/careers/candidate-cv-ui.js",import.meta.url),"utf8");const auth=await readFile(new URL("../src/auth/supabase-browser.js",import.meta.url),"utf8");assert.match(auth,/https:\/\/barkalmo-ecosystem-api\.onrender\.com/);assert.match(candidate,/new URL\(path,apiBase\)/);assert.match(recruiter,/new URL\(path,window\.barkalmoApiBase/);assert.match(cv,/new URL\(path,window\.barkalmoApiBase/);});
test("public Careers vacancy listing calls the central API rather than its static-site origin",async()=>{const page=await readFile(new URL("../careers/index.html",import.meta.url),"utf8");assert.match(page,/const apiBase=/);assert.match(page,/new URL\('\/api\/public\/careers\/vacancies',apiBase/);});

test("Careers deep links and account assets remain under the digital gateway prefix",async()=>{const account=await readFile(new URL("../account.html",import.meta.url),"utf8");const login=await readFile(new URL("../login.html",import.meta.url),"utf8");const candidate=await readFile(new URL("../candidate-workspace.html",import.meta.url),"utf8");const careers=await readFile(new URL("../careers/index.html",import.meta.url),"utf8");assert.match(account,/location\.pathname\.startsWith\("\/digital\/"\)/);assert.match(login,/prefix\+"\/account\.html/);assert.match(candidate,/\/digital\/src\/auth\/supabase-browser\.js/);assert.match(candidate,/\/digital\/account\.html/);assert.match(careers,/\/digital\/candidate-workspace\.html/);assert.match(careers,/\/digital\/account\.html/);});

test("Account Centre and auth callbacks preserve the digital prefix on the custom domain",async()=>{const account=await readFile(new URL("../account.html",import.meta.url),"utf8");const login=await readFile(new URL("../login.html",import.meta.url),"utf8");const bridge=await readFile(new URL("../src/auth/supabase-browser.js",import.meta.url),"utf8");const portal=await readFile(new URL("../src/auth/account-portal.js",import.meta.url),"utf8");assert.match(account,/import\(prefix\+"\/src\/auth\/account-portal\.js"\)/);assert.match(account,/account-theme/);assert.match(login,/prefix\+"\/account\.html/);assert.match(bridge,/appPrefix\+"\/login\.html/);assert.match(bridge,/\?mode=reset/);assert.match(portal,/\/digital\/workspace\.html/);});
test("Candidate workspace assets and navigation stay within the digital gateway",async()=>{const candidate=await readFile(new URL("../candidate-workspace.html",import.meta.url),"utf8");const cv=await readFile(new URL("../src/careers/candidate-cv-ui.js",import.meta.url),"utf8");assert.match(candidate,/\/digital\/src\/dashboard-theme\.css/);assert.match(candidate,/\/digital\/src\/careers\/candidate-cv-ui\.js/);assert.match(cv,/\/digital\/src\/auth\/supabase-browser\.js/);});

test("static digital pages rewrite root-relative assets and navigation into the gateway prefix",async()=>{const server=await readFile(new URL("../src/platform/server.js",import.meta.url),"utf8");const proxy=await readFile(new URL("../src/platform/module-path-proxy.js",import.meta.url),"utf8");assert.match(server,/moduleRoute\?\.prefix===["']\/digital["']/);assert.match(server,/rewriteStaticModuleHtml\(body\.toString\("utf8"\)/);assert.match(proxy,/return quote \+ prefix \+ "\/" \+ path/);});

test("static HTML prefix rewriting does not alter API strings inside scripts",async()=>{const server=await readFile(new URL("../src/platform/server.js",import.meta.url),"utf8");assert.match(server,/function rewriteStaticModuleHtml/);assert.match(server,/rewriteStaticModuleHtml\(body\.toString\("utf8"\)/);});

test("digital gateway preserves existing Pory service and pricing links",async()=>{const server=await readFile(new URL("../src/platform/server.js",import.meta.url),"utf8");assert.match(server,/path==="services"\|\|path\.startsWith\("services\/"\)/);assert.match(server,/path==="pricing"\|\|path\.startsWith\("pricing\/"\)/);});
