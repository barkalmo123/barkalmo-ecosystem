import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const read=path=>readFile(new URL(path,import.meta.url),"utf8");

test("Code Studio uses central Barkalmo identity and owner-scoped projects",async()=>{
 const entry=await read("../products/code-studio/source/src/main.jsx");
 const app=await read("../products/code-studio/source/src/App.jsx");
 const cloud=await read("../products/code-studio/source/src/lib/cloud.js");
 assert.match(entry,/src\/auth\/supabase-browser\.js/);
 assert.match(app,/window\.barkalmoAuth/);
 assert.match(app,/\/account\.html\?mode=signin&returnTo=%2Fcode-studio%2F/);
 assert.match(cloud,/window\.barkalmoSupabase/);
 assert.match(cloud,/auth\.getUser\(\)/);
 assert.match(cloud,/owner_id:user\.id/);
 assert.match(cloud,/studio_projects/);
 assert.doesNotMatch(cloud,/localStorage|password|signInWithPassword/);
});

test("Code Studio managed execution uses the authenticated Ecosystem API and keeps worker secrets server-side",async()=>{
 const cloud=await read("../products/code-studio/source/src/lib/cloud.js");
 const api=await read("../src/code-studio/runtime-http.js");
 assert.match(cloud,/\/api\/code-studio\/runtime\/jobs/);
 assert.match(cloud,/authorization/);
 assert.match(api,/request\.identity\?\.subject/);
 assert.match(api,/BARKALMO_EXECUTION_GATEWAY_TOKEN/);
 assert.match(api,/authorization.*Bearer.*token/);
 assert.match(api,/owner_id:ownerId/);
});

test("Code Studio public service page and integration guide accurately describe central sign-in",async()=>{
 const page=await read("../public/services/code-studio/index.html");
 const guide=await read("../products/code-studio/INTEGRATION.md");
 assert.match(page,/Central Barkalmo sign-in and owner-scoped cloud projects are integrated/i);
 assert.match(page,/currently supported languages/i);
 assert.match(guide,/central Barkalmo Supabase Auth session/i);
 assert.match(guide,/owner-only RLS policies/i);
 assert.match(guide,/server-side credentials/i);
 assert.doesNotMatch(page,/workspace sign-in and project account remain separate/i);
});
