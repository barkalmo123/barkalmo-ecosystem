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
