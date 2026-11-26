import crypto from "node:crypto";
export async function sharedAI({ appId = process.env.BARKALMO_AI_APP_ID, userId, message, history = [] }) {
 const base=String(process.env.BARKALMO_AI_ENGINE_URL||"").replace(/\/+$/,""),key=process.env.BARKALMO_AI_APP_KEY,secret=process.env.BARKALMO_AI_CONTEXT_SECRET;
 if(!base||!appId||!key||!secret)throw new Error("Shared Barkalmo AI is not configured on this application.");
 const text=String(message||"").trim();if(!text||text.length>8000)throw new Error("Message must contain 1–8000 characters.");
 const now=Math.floor(Date.now()/1000),payload=Buffer.from(JSON.stringify({aud:appId,sub:String(userId),iat:now,exp:now+300})).toString("base64url"),signature=crypto.createHmac("sha256",secret).update(payload).digest("base64url");
 const messages=[...(Array.isArray(history)?history.slice(-12):[]),{role:"user",content:text}];
 const r=await fetch(base+"/v1/chat",{method:"POST",headers:{"content-type":"application/json","x-barkalmo-app":appId,authorization:"Bearer "+key,"x-barkalmo-context":payload+"."+signature},body:JSON.stringify({messages,max_tokens:1200,temperature:0.2}),signal:AbortSignal.timeout(100000)});
 const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||"Shared AI request failed ("+r.status+").");
 return{text:d.text||"",provider:d.provider,model:d.model,fallback_used:!!d.fallback_used,request_id:d.request_id};
}