import "/digital/src/auth/supabase-browser.js";
const auth=window.barkalmoAuth;
const $=id=>document.getElementById(id);
let activeFileId=null,activeExtraction=null;
async function api(path,options={}){
 const token=await auth?.getAccessToken?.();if(!token)throw new Error("Sign in to use Careers.");
 const response=await fetch(new URL(path,window.barkalmoApiBase||"https://barkalmo-ecosystem-api.onrender.com"),{...options,headers:{authorization:"Bearer "+token,"content-type":"application/json",...(options.headers||{})},cache:"no-store"});
 const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error?.message||data.error?.code||"Careers request failed.");return data.data;
}
function addPanel(){
 const root=$("cv");if(!root||$("careers-cv-controls"))return;
 const ui=document.createElement("div");ui.id="careers-cv-controls";
 ui.innerHTML='<div class="fieldgrid"><div class="field wide"><label>CV document (PDF or DOCX, max 8 MB)</label><input id="careers-cv-file" type="file" accept=".pdf,.docx"></div><div class="field wide"><label><input id="careers-cv-consent" type="checkbox"> I consent to private storage, Bouncer malware scanning and AI-assisted CV extraction. I will review all extracted details before saving them to my profile.</label></div></div><div class="actions"><button class="btn" id="careers-cv-upload">Upload and scan CV</button><button class="btn secondary" id="careers-cv-extract" disabled>Extract profile details</button></div><p class="foot" id="careers-cv-status">Files remain private. Only files that pass malware scanning can be processed.</p><div id="careers-cv-list"></div><div id="careers-cv-review"></div>';
 root.append(ui);
}
function renderMatches(items){
 const root=$("matches");if(!root)return;const old=$("match-state");if(old)old.remove();let target=$("careers-match-results");
 if(!target){target=document.createElement("div");target.id="careers-match-results";root.append(target);}
 target.replaceChildren();
 if(!document.getElementById("careers-match-style")){const style=document.createElement("style");style.id="careers-match-style";style.textContent=".match-card{border:1px solid #e9edf3;border-radius:9px;padding:12px;margin:8px 0}.match-card p{font-size:11px;color:#7e8a9e;line-height:1.5}";document.head.append(style);}
 if(!items?.length){const empty=document.createElement("p");empty.className="sub";empty.textContent="No published vacancies are currently available for matching.";target.append(empty);return;}
 for(const item of items||[]){
  const card=document.createElement("article");card.className="match-card";
  const title=document.createElement("b");title.textContent=item.title||"Vacancy";card.append(title);
  const score=document.createElement("p");score.textContent=item.percentage===null?"Add criteria and complete your profile to calculate a match.":"Indicative evidence match: "+item.percentage+"%";card.append(score);
  if(item.matchedEvidence?.length){const p=document.createElement("p");p.textContent="Matched: "+item.matchedEvidence.map(x=>x.criterion).join(", ");card.append(p);}
  if(item.gaps?.length){const p=document.createElement("p");p.textContent="Not found in profile: "+item.gaps.map(x=>x.criterion).join(", ");card.append(p);}
  const note=document.createElement("small");note.className="foot";note.textContent=item.scoringNote||"Indicative match only; not a hiring decision.";card.append(note);target.append(card);
 }
}
async function loadFiles(){
 const list=$("careers-cv-list");const files=await api("/api/careers/me/cv");list.replaceChildren();
 if(!files.length){list.textContent="No CV files uploaded.";return;}
 for(const file of files){const row=document.createElement("div");row.className="section";const label=document.createElement("span");label.textContent=file.filename+" · "+file.status.replaceAll("_"," ");row.append(label);if(file.status==="scanned_clean"){const use=document.createElement("button");use.className="btn secondary";use.textContent="Use this CV";use.addEventListener("click",()=>{activeFileId=file.id;$("careers-cv-extract").disabled=false;$("careers-cv-status").textContent="Selected a privately stored CV that passed malware scanning. Confirm consent to extract profile details.";});row.append(use);}list.append(row);}
}
function bind(){
 addPanel();
 const status=value=>{$("careers-cv-status").textContent=value;};
 $("careers-cv-upload").addEventListener("click",async()=>{
  const file=$("careers-cv-file").files?.[0];if(!$("careers-cv-consent").checked){status("Confirm consent before uploading and scanning your CV.");return;}if(!file){status("Choose a PDF or DOCX file first.");return;}
  const button=$("careers-cv-upload");button.disabled=true;
  try{
   const type=file.type||(file.name.toLowerCase().endsWith(".pdf")?"application/pdf":"application/vnd.openxmlformats-officedocument.wordprocessingml.document");
   const intent=await api("/api/careers/me/cv/upload-url",{method:"POST",body:JSON.stringify({fileName:file.name,contentType:type,sizeBytes:file.size,consent:true})});
   const upload=await fetch(intent.uploadUrl,{method:"PUT",headers:intent.headers,body:file});
   if(!upload.ok)throw new Error("Private storage rejected the upload ("+upload.status+").");
   const result=await api("/api/careers/me/cv/finalize",{method:"POST",body:JSON.stringify({fileId:intent.fileId})});
   activeFileId=result.fileId;$("careers-cv-extract").disabled=false;status("CV uploaded and passed malware scanning. Confirm consent to extract details.");await loadFiles();
  }catch(error){status(error.message);}finally{button.disabled=false;}
 });
 $("careers-cv-extract").addEventListener("click",async()=>{
  if(!activeFileId){status("Upload and scan a CV first.");return;}
  if(!$("careers-cv-consent").checked){status("Confirm consent before processing your CV.");return;}
  const button=$("careers-cv-extract");button.disabled=true;
  try{
   activeExtraction=await api("/api/careers/me/cv/import",{method:"POST",body:JSON.stringify({fileId:activeFileId,consent:true})});
   const review=$("careers-cv-review");review.replaceChildren();
   const heading=document.createElement("h3");heading.textContent="Review extracted details";review.append(heading);
   const explanation=document.createElement("p");explanation.className="sub";explanation.textContent="Select the sections to merge. Nothing is saved until you confirm.";review.append(explanation);
   for(const [key,value] of Object.entries(activeExtraction.sections||{})){
    const label=document.createElement("label");label.className="section";
    const check=document.createElement("input");check.type="checkbox";check.checked=true;check.dataset.cvSection=key;
    const text=document.createElement("span");text.textContent=key+": "+(typeof value==="string"?value:JSON.stringify(value)).slice(0,400);
    label.append(check,text);review.append(label);
   }
   const confirm=document.createElement("button");confirm.className="btn";confirm.textContent="Confirm selected details";
   confirm.addEventListener("click",async()=>{
    const selected={};review.querySelectorAll("[data-cv-section]:checked").forEach(x=>selected[x.dataset.cvSection]=true);
    if(!Object.keys(selected).length){status("Select at least one section.");return;}
    confirm.disabled=true;
    try{
     const profile=await api("/api/careers/me/profile");
     const saved=await api("/api/careers/me/cv/confirm",{method:"POST",body:JSON.stringify({extractionId:activeExtraction.extractionId,sections:selected,expectedVersion:profile.version||0})});
     status("Selected CV details were saved. Review your profile before applying.");review.replaceChildren();window.dispatchEvent(new CustomEvent("barkalmo-careers-profile-updated",{detail:saved}));
    }catch(error){status(error.message);confirm.disabled=false;}
   });
   review.append(confirm);status("Extraction is ready. Review the suggested details below.");
  }catch(error){status(error.message);}finally{button.disabled=false;}
 });
}
async function boot(){
 if(!auth?.isConfigured||!await auth.getAccessToken().catch(()=>null))return;
 try{bind();const [matches]=await Promise.all([api("/api/careers/me/matches"),loadFiles()]);renderMatches(matches);}catch(error){const status=$("careers-cv-status");if(status)status.textContent=error.message;}
}
boot();
