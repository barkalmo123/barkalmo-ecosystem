const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const validText=value=>typeof value==="string"&&value.trim().length>0;
const MAX_SOURCE_BYTES=128*1024,MAX_STDIN_BYTES=64*1024,MAX_PROJECT_BYTES=2*1024*1024,MAX_FILES=100;
function parseBody(bytes){try{return JSON.parse(new TextDecoder().decode(bytes||new Uint8Array()));}catch{return null;}}
function safeRelativePath(value){
 if(typeof value!=="string"||!value.trim()||value.length>240||value.startsWith("/")||value.includes("\\")||/[\u0000-\u001f\u007f:]/.test(value))return false;
 const parts=value.split("/");
 return parts.every(part=>part.length>0&&part!=="."&&part!==".."&&/^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(part));
}
function normalizeProjectFiles(files){
 const seen=new Set(),normalized=[];
 for(const file of files){
  if(!file||typeof file!=="object"||Array.isArray(file))return null;
  const path=file.path??file.filename??file.name;
  if(!safeRelativePath(path)||typeof file.content!=="string"||seen.has(path))return null;
  seen.add(path);normalized.push({path,content:file.content});
 }
 return normalized;
}
function upstreamStatus(status){return [400,401,404,413,422,429].includes(status)?status:503;}
function normalizeWorkerBase(value){
 const raw=String(value||"").trim();
 if(!raw)return "";
 try{
  const url=new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)?raw:"https://"+raw);
  const local=["localhost","127.0.0.1","[::1]"].includes(url.hostname);
  if((url.protocol!=="https:"&&!(local&&url.protocol==="http:"))||url.username||url.password||url.search||url.hash||url.pathname!=="/")return "";
  return url.origin;
 }catch{return "";}
}
export function createCodeStudioRuntimeDispatch({env=process.env,fetchImpl=fetch}={}){
 const base=normalizeWorkerBase(env.BARKALMO_EXECUTION_GATEWAY_URL);
 const token=String(env.BARKALMO_EXECUTION_GATEWAY_TOKEN||"").trim();
 return async function dispatch(route,request){
  if(route?.id!=="code-studio-runtime-jobs"||route.productId!=="code-studio"||!["POST","GET","DELETE"].includes(request.method))return json(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request?.requestId}});
  const ownerId=request.identity?.subject;
  if(!validText(ownerId))return json(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  if(!base||!token)return json(503,{error:{code:"RUNTIME_NOT_CONFIGURED",message:"The isolated Code Studio runtime is not configured on the Ecosystem API.",requestId:request.requestId}});
  let path="/v1/jobs",body;
  if(request.method==="POST"){
   if(request.pathname!=="/api/code-studio/runtime/jobs")return json(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
   const payload=parseBody(request.body);
   if(!payload)return json(400,{error:{code:"INVALID_JSON",requestId:request.requestId}});
   const language=String(payload.language||"").toLowerCase();
   if(!["c","cpp","c++","cxx","go","golang","rust","rs","wat","webassembly-text"].includes(language))return json(422,{error:{code:"UNSUPPORTED_LANGUAGE",message:"Managed cloud execution currently supports C, C++, Go, Rust and WebAssembly Text.",requestId:request.requestId}});
   if(!validText(payload.source)||new TextEncoder().encode(payload.source).byteLength>MAX_SOURCE_BYTES)return json(413,{error:{code:"SOURCE_LIMIT_EXCEEDED",message:"Source must contain up to 128 KiB of text.",requestId:request.requestId}});
   if(typeof (payload.stdin??"")!=="string"||new TextEncoder().encode(payload.stdin??"").byteLength>MAX_STDIN_BYTES)return json(413,{error:{code:"STDIN_LIMIT_EXCEEDED",requestId:request.requestId}});
   if(!Array.isArray(payload.files??[])||(payload.files??[]).length>MAX_FILES)return json(400,{error:{code:"INVALID_PROJECT_FILES",requestId:request.requestId}});
   const files=normalizeProjectFiles(payload.files??[]);
   if(!files|| (payload.filename!==undefined&&payload.filename!==null&&!safeRelativePath(payload.filename)))return json(400,{error:{code:"INVALID_PROJECT_FILES",message:"Project files must use unique, safe relative paths and text contents.",requestId:request.requestId}});
   const projectBytes=files.reduce((sum,file)=>sum+new TextEncoder().encode(file.content).byteLength,0);
   if(projectBytes>MAX_PROJECT_BYTES)return json(413,{error:{code:"PROJECT_LIMIT_EXCEEDED",message:"Additional project files are limited to 2 MiB.",requestId:request.requestId}});
   body={language,source:payload.source,stdin:payload.stdin||"",filename:payload.filename??null,files,owner_id:ownerId};
  }else{
   const match=/^\/api\/code-studio\/runtime\/jobs\/([0-9a-f-]{36})$/i.exec(request.pathname);
   if(!match)return json(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
   path+="/"+match[1];
  }
  try{
   const response=await fetchImpl(base+path,{method:request.method,headers:{"authorization":"Bearer "+token,"content-type":"application/json","x-barkalmo-owner-id":ownerId},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(45000)});
   const data=await response.json().catch(()=>({}));
   if(!response.ok)return json(upstreamStatus(response.status),{error:{code:"RUNTIME_WORKER_ERROR",message:typeof data.detail==="string"?data.detail:"The isolated runtime could not complete this request.",requestId:request.requestId}});
   if(request.method==="POST"){
    if(!validText(data.job_id))return json(502,{error:{code:"INVALID_RUNTIME_JOB",requestId:request.requestId}});
    return json(202,{jobToken:data.job_id,status:data.status||"running"});
   }
   return json(200,data);
  }catch(error){
   return json(503,{error:{code:error?.name==="TimeoutError"?"RUNTIME_TIMEOUT":"RUNTIME_WORKER_UNAVAILABLE",message:"The isolated runtime worker is temporarily unavailable. Please retry shortly.",requestId:request.requestId}});
  }
 };
}
