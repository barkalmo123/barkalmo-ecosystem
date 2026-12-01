import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
test("Hybrid Cyber public page is included and points to the single-domain request workflow",async()=>{const html=await readFile(new URL("../services/hybrid-cyber/index.html",import.meta.url),"utf8");assert.match(html,/\/api\/public\/hybrid-cyber\/services|hybrid-cyber-page\.js/);assert.match(html,/id="request-form"/);assert.match(html,/id="requests"/);});
test("Hybrid Cyber page uses the shared Ecosystem auth bridge and account-scoped APIs",async()=>{const js=await readFile(new URL("../src/cyber/hybrid-cyber-page.js",import.meta.url),"utf8");assert.match(js,/\.\.\/auth\/supabase-browser\.js/);assert.match(js,/\/api\/hybrid-cyber\/requests/);assert.match(js,/authorization:"Bearer "\+token/);});
