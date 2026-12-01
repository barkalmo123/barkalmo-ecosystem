const cleanText = value => typeof value === "string" && value.trim().length > 0;
const safeProviderError = provider => new Error(provider + " did not return a usable response.");
const timeout = ms => AbortSignal.timeout(ms);
const geminiText = data => (data?.candidates?.[0]?.content?.parts || []).map(x => x.text || "").join("").trim();
const groqText = data => String(data?.choices?.[0]?.message?.content || "").trim();

async function callGemini({messages,system,image,maxTokens,env,fetchImpl}) {
  const key=env.GEMINI_API_KEY||env.GOOGLE_API_KEY||env.BARKALMO_GEMINI_API_KEY;
  if(!key)throw new Error("Gemini is not configured.");
  const model=env.GEMINI_MODEL||"gemini-2.5-flash";
  const contents=messages.map((m,i)=>({role:m.role==="assistant"?"model":"user",parts:[{text:String(m.content||"")},...(image&&i===messages.length-1?[{inline_data:{mime_type:image.mimeType,data:image.data}}]:[])]}));
  const response=await fetchImpl("https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":generateContent?key="+encodeURIComponent(key),{
    method:"POST",headers:{"content-type":"application/json"},
    body:JSON.stringify({system_instruction:system?{parts:[{text:system}]}:undefined,contents,generationConfig:{maxOutputTokens:maxTokens,temperature:0.2}}),signal:timeout(60000)
  });
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw safeProviderError("Gemini");
  const text=geminiText(data);if(!text)throw safeProviderError("Gemini");
  return{text,provider:"gemini",model};
}
async function callGroq({messages,system,image,maxTokens,env,fetchImpl}) {
  const key=env.GROQ_API_KEY||env.BARKALMO_GROQ_API_KEY;
  if(!key)throw new Error("Groq is not configured.");
  const model=image?(env.GROQ_VISION_MODEL||"meta-llama/llama-4-scout-17b-16e-instruct"):(env.GROQ_MODEL||"openai/gpt-oss-20b");
  const bodyMessages=[];if(system)bodyMessages.push({role:"system",content:system});
  messages.forEach((m,i)=>bodyMessages.push(image&&i===messages.length-1?{role:"user",content:[{type:"text",text:String(m.content||"")},{type:"image_url",image_url:{url:"data:"+image.mimeType+";base64,"+image.data}}]}:{role:m.role==="assistant"?"assistant":"user",content:String(m.content||"")}));
  const response=await fetchImpl("https://api.groq.com/openai/v1/chat/completions",{
    method:"POST",headers:{"content-type":"application/json",authorization:"Bearer "+key},
    body:JSON.stringify({model,messages:bodyMessages,max_tokens:maxTokens,temperature:0.2}),signal:timeout(60000)
  });
  const data=await response.json().catch(()=>null);if(!response.ok)throw safeProviderError("Groq");
  const text=groqText(data);if(!text)throw safeProviderError("Groq");
  return{text,provider:"groq",model};
}
async function generateWithProviders({messages,system="",image=null,maxTokens=1200,env=process.env,fetchImpl=fetch}={}) {
  if(!Array.isArray(messages)||!messages.length)throw new TypeError("At least one AI message is required.");
  const failures=[];
  for(const provider of [callGemini,callGroq]){try{return await provider({messages,system,image,maxTokens,env,fetchImpl});}catch(error){failures.push(error.message);console.warn("LMS AI provider unavailable",provider.name,error.message);}}
  throw Object.assign(new Error("LMS AI is unavailable. Configure Gemini and Groq API keys in the LMS service environment."),{code:"AI_UNAVAILABLE",providerFailures:failures});
}

module.exports={generateWithProviders};
