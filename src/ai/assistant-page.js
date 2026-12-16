import "../auth/supabase-browser.js";
const $=id=>document.getElementById(id),messages=$("messages"),history=[];
const api="/api/ai/chat",conversationsApi="/api/ai/conversations";
let conversationId=null;
const greeting="Hello! I’m Barkalmo AI. What would you like help with today?";
const notice=(value,kind="")=>{$("notice").textContent=value;$("notice").className="notice"+(kind?" "+kind:"");};
function add(role,content){const node=document.createElement("div");node.className="msg "+role;node.textContent=content;messages.append(node);messages.scrollTop=messages.scrollHeight;}
async function resetConversation(){
 const token=await window.barkalmoAuth?.getAccessToken?.();
 if(conversationId&&token){
  const response=await fetch(conversationsApi+"/"+encodeURIComponent(conversationId),{method:"DELETE",headers:{authorization:"Bearer "+token,accept:"application/json"},cache:"no-store"});
  if(!response.ok)throw new Error("The saved conversation could not be deleted. Please try again.");
 }
 conversationId=null;history.splice(0,history.length);messages.replaceChildren();add("assistant",greeting);notice("Conversation cleared. Saved history, if any, was deleted from your account.");
}
$("clear-chat").addEventListener("click",async()=>{if($("send").disabled)return;$("clear-chat").disabled=true;try{await resetConversation();}catch(e){notice(e.message,"error");}finally{$("clear-chat").disabled=false;}});
(async()=>{if(!window.barkalmoAuth?.isConfigured){$("connection").textContent="Account authentication is not configured." ;notice("Please contact the platform administrator.","error");$("send").disabled=true;return;}try{const token=await window.barkalmoAuth.getAccessToken();if(!token){location.replace("/account.html?mode=signin&returnTo=%2Fai-assistant%2F");return;}$("connection").textContent="Signed in · ready to connect";}catch{$("connection").textContent="Unable to verify account session";notice("Please sign in again to use Barkalmo AI.","error");$("send").disabled=true;}})();
$("form").addEventListener("submit",async event=>{
 event.preventDefault();const prompt=$("prompt").value.trim();if(!prompt||!$("consent").checked)return;
 const token=await window.barkalmoAuth?.getAccessToken?.();if(!token){location.replace("/account.html?mode=signin&returnTo=%2Fai-assistant%2F");return;}
 const button=$("send");button.disabled=true;$("clear-chat").disabled=true;add("user",prompt);notice("Sending your message securely…");
 try{
  const response=await fetch(api,{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({message:prompt,history:history.slice(-12),product:"assistant",consent:true}),cache:"no-store"});
  const payload=await response.json().catch(()=>null);
  if(!response.ok){const reason=payload?.error?.message||payload?.message||"Barkalmo AI is temporarily unavailable.";throw new Error(reason);}
  const answer=payload?.data?.text??payload?.text??payload?.data?.output_text;
  if(typeof answer!=="string"||!answer.trim())throw new Error("The AI service did not return any text. Your message is still available below so you can retry.");
  history.push({role:"user",content:prompt},{role:"assistant",content:answer});add("assistant",answer);$("prompt").value="";
  if($("save-history").checked){
   try{
    if(!conversationId){const created=await fetch(conversationsApi,{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({title:prompt.slice(0,100)}),cache:"no-store"});const createdData=await created.json().catch(()=>null);if(!created.ok)throw new Error("Could not create saved conversation.");conversationId=createdData?.data?.conversation?.id;if(!conversationId)throw new Error("Saved conversation ID was not returned.");}
    const saved=await fetch(conversationsApi+"/"+encodeURIComponent(conversationId)+"/messages",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({messages:[{role:"user",content:prompt},{role:"assistant",content:answer}]}),cache:"no-store"});
    if(!saved.ok)throw new Error("Could not save this exchange.");
    notice("Response received and saved to your account · 30-day retention · "+(payload.data.provider||"Barkalmo AI"),"success");
   }catch(saveError){notice("Response received, but chat history was not saved: "+saveError.message,"error");}
  }else notice("Response received · "+(payload.data.provider||"Barkalmo AI"),"success");
 }catch(error){const message=error.message||"Could not reach Barkalmo AI.";add("assistant","I could not complete that response. "+message+" Your message has been kept in the input box so you can retry.");notice(message,"error");}
 finally{button.disabled=false;$("clear-chat").disabled=false;$("consent").checked=false;$("prompt").focus();}
});

let projectStoragePath=null;
const projectStatus=(value,kind="")=>{$("project-status").textContent=value;$("project-status").className="project-status"+(kind?" "+kind:"");};
function readProjectFiles(){
 let value;try{value=JSON.parse($("project-files").value);}catch{throw new Error("Project source must be valid JSON.");}
 if(!value||typeof value!=="object"||Array.isArray(value))throw new Error("Project source must be a JSON object mapping file paths to source text.");
 return value;
}
function renderProjectPreview(){
 const files=readProjectFiles(),html=files["index.html"];
 if(typeof html!=="string")throw new Error("Add an index.html file before previewing.");
 const csp='<meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; img-src data: blob: https:; style-src &#39;unsafe-inline&#39; https:; script-src &#39;unsafe-inline&#39;; font-src data: https:; connect-src &#39;none&#39;; form-action &#39;none&#39;; base-uri &#39;none&#39;">';
 const doc=/<head[^>]*>/i.test(html)?html.replace(/<head[^>]*>/i,match=>match+csp):csp+html;
 $("project-preview").srcdoc=doc;
 projectStatus("Preview refreshed in an isolated sandbox. Network/API access is blocked.","success");
}
function showWorkspace(which){
 const projects=which==="projects";
 $("chat-workspace").hidden=projects;$("project-workspace").hidden=!projects;
 $("show-chat").classList.toggle("active",!projects);$("show-projects").classList.toggle("active",projects);
}
$("show-chat").addEventListener("click",()=>showWorkspace("chat"));
$("show-projects").addEventListener("click",()=>showWorkspace("projects"));
$("preview-project").addEventListener("click",()=>{try{renderProjectPreview();}catch(error){projectStatus(error.message,"error");}});
$("generate-project").addEventListener("click",async()=>{
 const button=$("generate-project");button.disabled=true;
 try{
  if(!$("project-consent").checked)throw new Error("Please confirm consent before generating and storing this project.");
  const prompt=$("project-prompt").value.trim();if(!prompt)throw new Error("Describe the project before generating it.");
  const access=await window.barkalmoAuth?.getAccessToken?.();if(!access){location.replace("/account.html?mode=signin&returnTo=%2Fai-assistant%2F");return;}
  projectStatus("Barkalmo AI is designing the project and creating its source files…");
  const response=await fetch("/api/ai/files",{method:"POST",headers:{authorization:"Bearer "+access,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({action:"generate-project-from-prompt",consent:true,idempotency_key:crypto.randomUUID(),name:$("project-name").value,project_type:$("project-type").value,prompt}),cache:"no-store"});
  const payload=await response.json().catch(()=>null);if(!response.ok)throw new Error(payload?.error?.message||payload?.error?.code||"Project generation failed.");
  const data=payload?.data||{};if(!data.files||typeof data.files!=="object")throw new Error("The generated project did not include editable source files.");
  $("project-files").value=JSON.stringify(data.files,null,2);projectStoragePath=data.storage_path||data.path||null;
  $("download-project-zip").disabled=!projectStoragePath;$("project-archive-note").textContent=(data.file_count||Object.keys(data.files).length)+" files · "+(data.size_bytes||0)+" compressed bytes · "+(data.provider||"Barkalmo AI");
  renderProjectPreview();projectStatus("Project generated and its ZIP stored in your private Barkalmo AI workspace.","success");
 }catch(error){projectStatus(error.message||"Project generation failed.","error");}
 finally{button.disabled=false;$("project-consent").checked=false;}
});
$("package-project").addEventListener("click",async()=>{
 const button=$("package-project");button.disabled=true;
 try{
  const access=await window.barkalmoAuth?.getAccessToken?.();if(!access){location.replace("/account.html?mode=signin&returnTo=%2Fai-assistant%2F");return;}
  const files=readProjectFiles();projectStatus("Packaging the current edited source files…");
  const response=await fetch("/api/ai/files",{method:"POST",headers:{authorization:"Bearer "+access,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({action:"package-project",consent:$("project-consent").checked===true,name:$("project-name").value,project_type:$("project-type").value,files}),cache:"no-store"});
  const payload=await response.json().catch(()=>null);if(!response.ok)throw new Error(payload?.error?.message||payload?.error?.code||"Project ZIP packaging failed.");
  const data=payload?.data||{};projectStoragePath=data.storage_path||data.path||null;$("download-project-zip").disabled=!projectStoragePath;
  $("project-archive-note").textContent=(data.file_count||0)+" files · "+(data.size_bytes||0)+" compressed bytes";
  projectStatus("Updated source files packaged into a new private ZIP.","success");
 }catch(error){projectStatus(error.message||"Project packaging failed.","error");}
 finally{button.disabled=false;$("project-consent").checked=false;}
});
$("download-project-zip").addEventListener("click",async()=>{
 if(!projectStoragePath)return;const button=$("download-project-zip");button.disabled=true;
 try{
  const access=await window.barkalmoAuth?.getAccessToken?.();if(!access){location.replace("/account.html?mode=signin&returnTo=%2Fai-assistant%2F");return;}
  const response=await fetch("/api/ai/files/download",{method:"POST",headers:{authorization:"Bearer "+access,"content-type":"application/json",accept:"application/octet-stream"},body:JSON.stringify({storage_path:projectStoragePath}),cache:"no-store"});
  if(!response.ok){const payload=await response.json().catch(()=>null);throw new Error(payload?.error?.message||payload?.error?.code||"ZIP download failed.");}
  const blob=await response.blob(),url=URL.createObjectURL(blob),anchor=document.createElement("a");anchor.href=url;anchor.download=($("project-name").value||"barkalmo-project").replace(/[^A-Za-z0-9._-]/g,"-")+".zip";document.body.append(anchor);anchor.click();anchor.remove();URL.revokeObjectURL(url);projectStatus("Complete project ZIP downloaded.","success");
 }catch(error){projectStatus(error.message||"ZIP download failed.","error");}
 finally{button.disabled=false;}
});
