const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('LMS AI assistant uses the authenticated shared Barkalmo gateway with Gemini/Groq fallback',()=>{
 const server=fs.readFileSync('server.js','utf8'),api=fs.readFileSync('public/api.js','utf8'),page=fs.readFileSync('public/index.html','utf8'),render=fs.readFileSync('render.yaml','utf8'),providers=fs.readFileSync('ai-providers.cjs','utf8');
 assert.ok(server.includes("app.post('/api/ai/assist',auth"));
 assert.ok(server.includes("barkalmoAI({userId:q.u.id,message:prompt,system:instruction})"));
 assert.ok(server.includes("BARKALMO_AI_ENGINE_URL")&&server.includes("x-barkalmo-context"));
 assert.ok(server.includes("'schooladmin'")&&server.includes("'bursar'")&&server.includes("'registrar'"));
 assert.ok(server.includes('const base=String(process.env.BARKALMO_AI_ENGINE_URL||"')&&server.includes("Shared Barkalmo AI Engine request failed (HTTP "));
 assert.ok(!server.includes("generateWithProviders")&&!server.includes("trying direct Gemini/Groq fallback"));
 assert.ok(providers.includes("GEMINI_API_KEY")&&providers.includes("GROQ_API_KEY"));
 assert.ok(api.includes("V['AI Assistant']")&&api.includes("api('POST','/ai/assist'"));
 assert.ok(page.includes("concat(['AI Assistant'])"));
 assert.ok(render.includes("BARKALMO_AI_APP_ID, value: lms"));
 assert.ok(!render.includes("ANTHROPIC_API_KEY")&&!render.includes("ANTHROPIC_MODEL"));
});
test('LMS question scanning uses shared Gemini/Groq vision and keeps school controls',()=>{
 const server=fs.readFileSync('server.js','utf8'),providers=fs.readFileSync('ai-providers.cjs','utf8');
 assert.ok(server.includes("setting('scan_enabled')")&&server.includes("exams.blocksScan(q.u)"));
 assert.ok(server.includes('const route=image?"/v1/vision":"/v1/chat"'));
 assert.ok(server.includes("mime_type:image.mimeType"));
 assert.ok(!server.includes("ANTHROPIC_API_KEY")&&!server.includes("api.anthropic.com"));
 assert.ok(providers.includes("generativelanguage.googleapis.com")&&providers.includes("api.groq.com"));
});
