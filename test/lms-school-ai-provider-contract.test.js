import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const root=new URL("../products/lms-school/source/",import.meta.url);
const read=path=>readFile(new URL(path,root),"utf8");
test("LMS AI uses Gemini and Groq rather than Anthropic",async()=>{
 const [server,exams,providers]=await Promise.all([read("server.js"),read("exams.js"),read("ai-providers.cjs")]);
 assert.match(providers,/GEMINI_API_KEY/);
 assert.match(providers,/GROQ_API_KEY/);
 assert.match(providers,/generativelanguage\.googleapis\.com/);
 assert.match(providers,/api\.groq\.com/);
 assert.doesNotMatch(server,/ANTHROPIC_API_KEY|api\.anthropic\.com/);
 assert.doesNotMatch(exams,/ANTHROPIC_API_KEY|api\.anthropic\.com/);
 assert.match(server,/\/api\/scan/);
 assert.match(server,/generateWithProviders/);
 assert.match(server,/schooladmin/);
 assert.ok(server.includes('const route=image?"/v1/vision":"/v1/chat"'));
});
test("calculator image scan uses a vision-capable provider and enforces school exam lock",async()=>{
 const [server,providers]=await Promise.all([read("server.js"),read("ai-providers.cjs")]);
 assert.match(server,/exams\.blocksScan\(q\.u\)/);
 assert.match(server,/image:\{mimeType:m\[1\],data:m\[2\]\}/);
 assert.match(providers,/GROQ_VISION_MODEL/);
});
