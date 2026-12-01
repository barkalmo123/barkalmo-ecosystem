const test=require("node:test");
const assert=require("node:assert/strict");
const {generateWithProviders}=require("../ai-providers.cjs");
const json=(value,status=200)=>({ok:status>=200&&status<300,json:async()=>value});
test("Gemini is the primary provider for LMS text assistance",async()=>{
 let url="";
 const result=await generateWithProviders({messages:[{role:"user",content:"Explain fractions"}],env:{GEMINI_API_KEY:"test"},fetchImpl:async(u)=>{url=u;return json({candidates:[{content:{parts:[{text:"Fractions represent parts of a whole."}]}}]})}});
 assert.match(url,/generativelanguage\.googleapis\.com/);
 assert.equal(result.provider,"gemini");
 assert.match(result.text,/parts of a whole/);
});
test("Groq is used when Gemini fails",async()=>{
 const urls=[];
 const result=await generateWithProviders({messages:[{role:"user",content:"Explain fractions"}],env:{GEMINI_API_KEY:"test",GROQ_API_KEY:"test"},fetchImpl:async(u)=>{urls.push(u);return urls.length===1?json({},503):json({choices:[{message:{content:"A fraction is part of a whole."}}]})}});
 assert.equal(urls.length,2);
 assert.match(urls[1],/api\.groq\.com/);
 assert.equal(result.provider,"groq");
});
test("Gemini vision receives the image bytes and MIME type",async()=>{
 let request;
 const result=await generateWithProviders({messages:[{role:"user",content:"Solve this question"}],image:{mimeType:"image/jpeg",data:"YWJj"},env:{GEMINI_API_KEY:"test"},fetchImpl:async(u,o)=>{request=JSON.parse(o.body);return json({candidates:[{content:{parts:[{text:"The answer is 4."}]}}]})}});
 const parts=request.contents[0].parts;
 assert.deepEqual(parts[1].inline_data,{mime_type:"image/jpeg",data:"YWJj"});
 assert.equal(result.provider,"gemini");
});
