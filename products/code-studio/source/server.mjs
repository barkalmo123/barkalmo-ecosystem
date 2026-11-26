import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(ROOT, "dist");
const PORT = Number(process.env.PORT || 10000);
const AI_ENGINE_URL = String(process.env.AI_ENGINE_URL || "https://barkalmo-ai-engine-k9tz.onrender.com").replace(/\/+$/, "");
const APP_ID = "code-studio";
const APP_KEY = process.env.AI_APP_KEY || "";
const CONTEXT_SECRET = process.env.AI_CONTEXT_SECRET || "";
const SESSION_SECRET = process.env.SESSION_SECRET || "";
const COOKIE = "bcs_sid";
const MAX_BODY = 180_000;
const MIME = { ".html":"text/html; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".css":"text/css; charset=utf-8", ".json":"application/json; charset=utf-8", ".svg":"image/svg+xml", ".png":"image/png", ".ico":"image/x-icon", ".woff":"font/woff", ".woff2":"font/woff2", ".map":"application/json" };

function send(res, status, data, headers = {}) {
  res.writeHead(status, { "content-type":"application/json; charset=utf-8", "cache-control":"no-store", "x-content-type-options":"nosniff", ...headers });
  res.end(JSON.stringify(data));
}
function safeEqual(a,b) {
  const x=Buffer.from(String(a||"")), y=Buffer.from(String(b||""));
  return x.length===y.length && crypto.timingSafeEqual(x,y);
}
function signature(value) { return crypto.createHmac("sha256", SESSION_SECRET).update(value).digest("base64url"); }
function parseSession(req) {
  const raw=String(req.headers.cookie||"").split(";").map(v=>v.trim()).find(v=>v.startsWith(COOKIE+"="))?.slice(COOKIE.length+1);
  if (!raw) return null;
  const [sid,sig,extra]=decodeURIComponent(raw).split(".");
  if (!sid || !sig || extra || !safeEqual(sig,signature(sid))) return null;
  return sid;
}
function createSession(res, req) {
  const sid=crypto.randomBytes(24).toString("base64url");
  const value=encodeURIComponent(sid+"."+signature(sid));
  const secure=process.env.NODE_ENV==="production" ? "; Secure" : "";
  const origin=String(req?.headers?.origin||"");
  const sameSite=["tauri://localhost","http://tauri.localhost","https://tauri.localhost"].includes(origin) ? "None" : "Lax";
  res.setHeader("set-cookie", `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=${sameSite}; Max-Age=2592000${secure}`);
  return sid;
}
function contextToken(sid) {
  const payload=Buffer.from(JSON.stringify({aud:APP_ID,sub:"guest:"+sid,exp:Math.floor(Date.now()/1000)+300})).toString("base64url");
  const sig=crypto.createHmac("sha256",CONTEXT_SECRET).update(payload).digest("base64url");
  return payload+"."+sig;
}
async function readBody(req) {
  let size=0, chunks=[];
  for await (const chunk of req) {
    size+=chunk.length;
    if (size>MAX_BODY) throw Object.assign(new Error("Request is too large."),{status:413});
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")||"{}"); }
  catch { throw Object.assign(new Error("Invalid JSON request."),{status:400}); }
}
const ALLOWED_ORIGINS = new Set([
  "tauri://localhost",
  "http://tauri.localhost",
  "https://tauri.localhost",
  "http://localhost:5173",
  "http://127.0.0.1:5173"
]);
function corsHeaders(req) {
  const origin=String(req.headers.origin||"");
  return ALLOWED_ORIGINS.has(origin) ? {
    "access-control-allow-origin":origin,
    "access-control-allow-credentials":"true",
    "vary":"Origin"
  } : {};
}
function sameOrigin(req) {
  const origin=req.headers.origin;
  if (!origin) return true;
  try {
    const parsed=new URL(origin);
    const host=String(req.headers["x-forwarded-host"]||req.headers.host||"").split(",")[0].trim();
    if (parsed.host===host) return true;
    return ALLOWED_ORIGINS.has(origin);
  } catch { return false; }
}
async function aiChat(req,res) {
  if (!APP_KEY || !CONTEXT_SECRET || !SESSION_SECRET) return send(res,503,{error:"Barkalmo AI is not configured on this service yet."},corsHeaders(req));
  if (!sameOrigin(req)) return send(res,403,{error:"Cross-origin request rejected."},corsHeaders(req));
  const body=await readBody(req);
  if (!Array.isArray(body.messages) || body.messages.length<1 || body.messages.length>20) return send(res,400,{error:"Send between 1 and 20 chat messages."},corsHeaders(req));
  const messages=body.messages.map(message=>{
    if (!message || !["user","assistant"].includes(message.role) || typeof message.content!=="string" || message.content.length>30000) throw Object.assign(new Error("Invalid chat message."),{status:400});
    return {role:message.role,content:message.content};
  });
  let sid=parseSession(req);
  if (!sid) sid=createSession(res,req);
  const token=contextToken(sid);
  const response=await fetch(AI_ENGINE_URL+"/v1/chat",{
    method:"POST",
    headers:{"content-type":"application/json","authorization":"Bearer "+APP_KEY,"x-barkalmo-app":APP_ID,"x-barkalmo-context":token},
    body:JSON.stringify({messages,max_tokens:2200,temperature:0.25}),
    signal:AbortSignal.timeout(Number(process.env.AI_TIMEOUT_MS||65000))
  });
  const data=await response.json().catch(()=>({}));
  if (!response.ok) return send(res,response.status,{error:data.error||"The AI Engine could not complete the request."},corsHeaders(req));
  return send(res,200,data,corsHeaders(req));
}
async function aiStream(req,res) {
  if (!APP_KEY || !CONTEXT_SECRET || !SESSION_SECRET) return send(res,503,{error:"Barkalmo AI is not configured on this service yet."},corsHeaders(req));
  if (!sameOrigin(req)) return send(res,403,{error:"Cross-origin request rejected."},corsHeaders(req));
  const body=await readBody(req);
  if (!Array.isArray(body.messages) || body.messages.length<1 || body.messages.length>20) return send(res,400,{error:"Send between 1 and 20 chat messages."},corsHeaders(req));
  const messages=body.messages.map(message=>{
    if (!message || !["user","assistant"].includes(message.role) || typeof message.content!=="string" || message.content.length>30000) throw Object.assign(new Error("Invalid chat message."),{status:400});
    return {role:message.role,content:message.content};
  });
  let sid=parseSession(req);
  if (!sid) sid=createSession(res,req);
  const response=await fetch(AI_ENGINE_URL+"/v1/chat/stream",{
    method:"POST",
    headers:{"content-type":"application/json","authorization":"Bearer "+APP_KEY,"x-barkalmo-app":APP_ID,"x-barkalmo-context":contextToken(sid)},
    body:JSON.stringify({messages,max_tokens:2200,temperature:0.25}),
    signal:AbortSignal.timeout(Number(process.env.AI_TIMEOUT_MS||100000))
  });
  if (!response.ok) {
    const data=await response.json().catch(()=>({}));
    return send(res,response.status,{error:data.error||"The AI Engine could not complete the request."},corsHeaders(req));
  }
  res.writeHead(200,{"content-type":"text/event-stream; charset=utf-8","cache-control":"no-cache, no-transform","connection":"keep-alive","x-content-type-options":"nosniff","x-accel-buffering":"no",...corsHeaders(req)});
  if (!response.body) { res.end(); return; }
  const reader=response.body.getReader();
  try {
    while(true) {
      const {value,done}=await reader.read();
      if(done) break;
      if(res.destroyed) break;
      res.write(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
    if(!res.writableEnded) res.end();
  }
}

const cloudRate = new Map();
const CLOUD_LANGUAGES = new Set(["python","javascript","typescript","java","c","cpp","csharp","go","rust","php","ruby","kotlin","swift","dart","r","vba"]);
function cloudAllowed(req) {
  const sid=parseSession(req);
  if (!sid) return false;
  const key=String(req.headers["x-forwarded-for"]||req.socket.remoteAddress||"").split(",")[0].trim() || "unknown";
  const now=Date.now();
  const recent=(cloudRate.get(key)||[]).filter(time=>now-time<3600000);
  if (recent.length>=8) return false;
  recent.push(now); cloudRate.set(key,recent);
  if (cloudRate.size>2000) for (const [ip,times] of cloudRate) if (!times.some(time=>now-time<3600000)) cloudRate.delete(ip);
  return true;
}
async function renderApi(pathname, method="GET", body) {
  const token=String(process.env.RENDER_API_KEY||"").trim();
  if (!token) throw Object.assign(new Error("Cloud execution is not configured: add RENDER_API_KEY to the Code Studio Render service."),{status:503});
  const response=await fetch("https://api.render.com/v1"+pathname,{
    method,headers:{authorization:"Bearer "+token,accept:"application/json","content-type":"application/json"},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(25000)
  });
  const data=await response.json().catch(()=>({}));
  if (!response.ok) throw Object.assign(new Error(data.message||data.error||("Render Sandbox API returned "+response.status+".")),{status:response.status===429?429:502});
  return data;
}
function cloudCommand(language, encoded) {
  if (language==="vba") throw Object.assign(new Error("VBA cannot run natively in the Linux cloud sandbox. Keep using Windows Excel/native execution or convert the macro to a supported language."),{status:422});
  const configs={
    python:["py","python3 /tmp/main.py"],
    javascript:["js","node /tmp/main.js"],
    java:["java","javac /tmp/Main.java && java -cp /tmp Main"],
    typescript:["ts","if command -v tsx >/dev/null 2>&1; then tsx /tmp/main.ts; elif command -v ts-node >/dev/null 2>&1; then ts-node /tmp/main.ts; else echo 'TypeScript runtime (tsx or ts-node) is not installed in this sandbox image.' >&2; exit 127; fi"],
    c:["c","gcc /tmp/main.c -O2 -o /tmp/main && /tmp/main"],
    cpp:["cpp","g++ /tmp/main.cpp -std=c++17 -O2 -o /tmp/main && /tmp/main"],
    csharp:["cs","if command -v csc >/dev/null 2>&1; then csc /out:/tmp/main.exe /tmp/main.cs && (command -v mono >/dev/null 2>&1 && mono /tmp/main.exe || /tmp/main.exe); elif command -v mcs >/dev/null 2>&1; then mcs -out:/tmp/main.exe /tmp/main.cs && mono /tmp/main.exe; else echo 'C# compiler (csc or mcs) is not installed in this sandbox image.' >&2; exit 127; fi"],
    go:["go","go run /tmp/main.go"],
    rust:["rs","rustc /tmp/main.rs -O -o /tmp/main && /tmp/main"],
    php:["php","php /tmp/main.php"],
    ruby:["rb","ruby /tmp/main.rb"],
    kotlin:["kt","kotlinc /tmp/main.kt -include-runtime -d /tmp/main.jar && java -jar /tmp/main.jar"],
    swift:["swift","swift /tmp/main.swift"],
    dart:["dart","dart /tmp/main.dart"],
    r:["R","Rscript /tmp/main.R"]
  };
  const config=configs[language];
  if (!config) throw Object.assign(new Error("This language is not enabled for cloud execution."),{status:422});
  const file=language==="java" ? "/tmp/Main.java" : "/tmp/main."+config[0];
  const safeCommand=config[1].replace(/'/g,"'\\''");
  return "printf '%s' '"+encoded+"' | base64 -d > '"+file+"' && timeout 30s sh -lc '"+safeCommand+"'";
}
async function cloudExecute(req,res) {
  if (!sameOrigin(req)) return send(res,403,{error:"Cross-origin request rejected."},corsHeaders(req));
  if (!parseSession(req)) return send(res,401,{error:"Start a Code Studio session before running cloud code."},corsHeaders(req));
  if (!cloudAllowed(req)) return send(res,429,{error:"Cloud execution limit reached (8 runs per hour from this connection). Try again later."},corsHeaders(req));
  if (String(process.env.CLOUD_EXECUTION_ENABLED||"").toLowerCase()!=="true") return send(res,503,{error:"Cloud execution is not enabled yet. Configure the Render Sandbox credentials and set CLOUD_EXECUTION_ENABLED=true."},corsHeaders(req));
  const body=await readBody(req);
  const language=String(body.language||"").toLowerCase();
  const code=String(body.code||"");
  if (!CLOUD_LANGUAGES.has(language)) return send(res,400,{error:"Unsupported language selection."},corsHeaders(req));
  if (!code.trim() || code.length>50000) return send(res,400,{error:"Code must contain 1–50,000 characters."},corsHeaders(req));
  if (language==="vba") return send(res,422,{error:"VBA is not supported by Linux cloud sandboxes; keep using Windows Excel/native execution."},corsHeaders(req));
  const workspaceId=String(process.env.RENDER_WORKSPACE_ID||"").trim();
  if (!workspaceId) return send(res,503,{error:"Add RENDER_WORKSPACE_ID to the Code Studio Render service."},corsHeaders(req));
  let sandboxId="";
  try {
    const payload={ownerId:workspaceId,name:"barkalmo-code-run",plan:"1c-2g",networkPolicy:{type:"deny-all"},timeoutSeconds:120,idleTimeoutSeconds:300};
    const buildId=String(process.env.RENDER_SANDBOX_BUILD_ID||"").trim();
    if (buildId) payload.buildId=buildId;
    const created=await renderApi("/sandboxes","POST",payload);
    sandboxId=created.id;
    if (!sandboxId) throw new Error("Render did not return a sandbox ID.");
    let state=created.status;
    const deadline=Date.now()+60000;
    while (state!=="running" && Date.now()<deadline) {
      await new Promise(resolve=>setTimeout(resolve,1500));
      const current=await renderApi("/sandboxes/"+encodeURIComponent(sandboxId));
      state=current.status;
      if (["errored","terminated"].includes(state)) throw new Error("The cloud sandbox entered state: "+state);
    }
    if (state!=="running") throw new Error("Cloud sandbox did not become ready within 60 seconds.");
    const command=cloudCommand(language,Buffer.from(code,"utf8").toString("base64"));
    const ticket=await renderApi("/sandboxes/"+encodeURIComponent(sandboxId)+"/runs/stream/token","POST",{command:command.slice(0,4000)});
    const runResponse=await fetch(ticket.uri,{method:ticket.method||"POST",headers:{authorization:"Bearer "+ticket.token,"content-type":"application/json",accept:"text/event-stream"},body:JSON.stringify({command}),signal:AbortSignal.timeout(40000)});
    if (!runResponse.ok) throw new Error("The sandbox execution request failed ("+runResponse.status+").");
    let stdout="",stderr="",exitCode=null,buffer="";
    const reader=runResponse.body?.getReader();
    if (!reader) throw new Error("The cloud runner returned no execution stream.");
    const decoder=new TextDecoder();
    const consume=frame=>{
      const lines=frame.split(/\r?\n/);
      const eventName=lines.find(line=>line.startsWith("event:"))?.slice(6).trim()||"message";
      const raw=lines.filter(line=>line.startsWith("data:")).map(line=>line.slice(5).trim()).join("\n");
      if (!raw) return;
      let event; try { event=JSON.parse(raw); } catch { return; }
      const type=event.type||eventName;
      if (type==="output") {
        if (event.stream==="stderr") stderr+=String(event.data||"");
        else stdout+=String(event.data||"");
      } else if (type==="exit") exitCode=Number.isInteger(event.exit_code)?event.exit_code:null;
    };
    try {
      while (true) {
        const part=await reader.read(); if (part.done) break;
        buffer+=decoder.decode(part.value,{stream:true});
        const frames=buffer.split(/\r?\n\r?\n/); buffer=frames.pop()||"";
        for (const frame of frames) consume(frame);
        if (stdout.length+stderr.length>36000) throw new Error("Cloud execution output exceeded the 36 KB limit.");
      }
      buffer+=decoder.decode(); if (buffer.trim()) consume(buffer);
    } finally { reader.releaseLock(); }
    if (exitCode===null) throw new Error("Cloud execution ended without a confirmed exit code.");
    return send(res,200,{success:exitCode===0,stdout:stdout.slice(0,24000),stderr:stderr.slice(0,12000),exit_code:exitCode,execution:"cloud"},corsHeaders(req));
  } catch(error) {
    return send(res,error.status||502,{error:error.message||"Cloud execution failed."},corsHeaders(req));
  } finally {
    if (sandboxId) try { await renderApi("/sandboxes/"+encodeURIComponent(sandboxId)+"/terminate","POST",{}); }
    catch(error) { console.error("Cloud sandbox cleanup was not confirmed:",sandboxId,error.message); }
  }
}

async function serveStatic(req,res) {
  let pathname="/";
  try { pathname=decodeURIComponent(new URL(req.url,"http://localhost").pathname); } catch {}
  const requested=path.resolve(DIST,"."+pathname);
  if (requested!==DIST && !requested.startsWith(DIST+path.sep)) return send(res,403,{error:"Forbidden"});
  let file=requested===DIST ? path.join(DIST,"index.html") : requested;
  try { const stat=await fs.stat(file); if (stat.isDirectory()) file=path.join(file,"index.html"); }
  catch { file=path.join(DIST,"index.html"); }
  try {
    const body=await fs.readFile(file);
    res.writeHead(200,{"content-type":MIME[path.extname(file)]||"application/octet-stream","cache-control":path.basename(file)==="index.html"?"no-cache":"public, max-age=31536000, immutable","x-content-type-options":"nosniff"});
    res.end(body);
  } catch { send(res,503,{error:"Frontend build is not available yet."}); }
}
const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url||"/","http://localhost").pathname;
  if (req.method==="OPTIONS" && pathname.startsWith("/api/")) {
    if (!sameOrigin(req)) return send(res,403,{error:"Cross-origin request rejected."},corsHeaders(req));
    res.writeHead(204,{...corsHeaders(req),"access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type","access-control-max-age":"600"});
    return res.end();
  }
  if (req.method==="GET" && pathname==="/api/health") return send(res,200,{ok:true,service:"barkalmo-code-studio",ai_configured:!!(APP_KEY&&CONTEXT_SECRET&&SESSION_SECRET)});
  if (req.method==="GET" && pathname==="/api/ai/session") {
    if (!SESSION_SECRET) return send(res,503,{error:"AI session service is not configured."},corsHeaders(req));
    let sid=parseSession(req);
    if (!sid) sid=createSession(res,req);
    return send(res,200,{ok:true,session:"guest"},corsHeaders(req));
  }
  if (req.method==="POST" && pathname==="/api/execution/cloud") {
    try { return await cloudExecute(req,res); }
    catch(error) { return send(res,error.status||502,{error:error.message||"Cloud execution failed."},corsHeaders(req)); }
  }
  if (req.method==="POST" && pathname==="/api/ai/chat/stream") {
    try { return await aiStream(req,res); }
    catch(error) { return send(res,error.status||502,{error:error.message||"AI stream failed."},corsHeaders(req)); }
  }
  if (req.method==="POST" && pathname==="/api/ai/chat") {
    try { return await aiChat(req,res); }
    catch(error) { return send(res,error.status||502,{error:error.message||"AI request failed."},corsHeaders(req)); }
  }
  if (req.method==="GET" || req.method==="HEAD") return serveStatic(req,res);
  return send(res,405,{error:"Method not allowed."});
});
server.listen(PORT,"0.0.0.0",()=>console.log("Barkalmo Code Studio listening on "+PORT));
