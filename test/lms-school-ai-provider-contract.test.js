import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const root=new URL("../products/lms-school/source/",import.meta.url);
const read=path=>readFile(new URL(path,root),"utf8");

test("LMS AI uses the shared Barkalmo AI Engine, not Anthropic or local provider keys",async()=>{
 const [server,exams]=await Promise.all([read("server.js"),read("exams.js")]);
 assert.match(server,/BARKALMO_AI_ENGINE_URL/);
 assert.match(server,/BARKALMO_AI_APP_ID/);
 assert.match(server,/BARKALMO_AI_APP_KEY/);
 assert.match(server,/BARKALMO_AI_CONTEXT_SECRET/);
 assert.match(server,/const route=image\?"\/v1\/vision":"\/v1\/chat"/);
 assert.match(server,/\/api\/scan/);
 assert.match(server,/schooladmin/);
 assert.doesNotMatch(server,/ANTHROPIC_API_KEY|api\.anthropic\.com|ai-providers\.cjs/);
 assert.doesNotMatch(exams,/ANTHROPIC_API_KEY|api\.anthropic\.com/);
});
test("calculator image scan uses shared vision routing and enforces school exam lock",async()=>{
 const server=await read("server.js");
 assert.match(server,/exams\.blocksScan\(q\.u\)/);
 assert.match(server,/image:\{mimeType:m\[1\],data:m\[2\]\}/);
 assert.match(server,/const route=image\?"\/v1\/vision":"\/v1\/chat"/);
});
