const $=id=>document.getElementById(id);
const esc=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const lines=value=>Array.isArray(value)?value.map(x=>typeof x==="string"?x:[x.courseName||x.title||"Certificate",x.certificateNumber,x.status].filter(Boolean).join(" · ")).join("\n"):String(value||"");
const splitLines=value=>String(value||"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean).slice(0,40);
const state={jobs:[],updates:[],workspace:null,admin:null,profileVersion:0,profile:{},tab:"overview",matches:[],token:null,adminAccess:false,aiHistory:[]};
function storedToken(){
 try{const raw=sessionStorage.getItem("barkalmo-auth-session");if(!raw)return null;const v=JSON.parse(raw);return v.access_token||v.currentSession?.access_token||v.session?.access_token||null;}catch{return null;}
}
function toast(message){const node=$("toast");node.textContent=message;node.classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>node.classList.remove("show"),3500);}
async function api(path,options={}){
 const headers={accept:"application/json"};
 const token=options.token||storedToken()||state.token;
 if(options.auth!==false){if(!token)throw new Error("Sign in with your Barkalmo account to continue.");headers.authorization="Bearer "+token;}
 let body;
 if(options.body!==undefined){headers["content-type"]="application/json";body=JSON.stringify(options.body);}
 const apiBase=window.barkalmoApiBase||"https://barkalmo-ecosystem-api.onrender.com";const response=await fetch(new URL(path,apiBase),{method:options.method||"GET",headers,body,cache:"no-store"});
 const payload=await response.json().catch(()=>({}));
 if(response.status===401&&options.auth!==false){sessionStorage.setItem("careers-return-tab",state.tab||"overview");sessionStorage.setItem("careers-open-workspace","1");beginLogin("signin");throw new Error("Your central Barkalmo session is being refreshed.");}
 if(!response.ok)throw new Error(payload.error?.message||payload.error?.code||"Careers request failed ("+response.status+").");
 return payload.data!==undefined?payload.data:payload;
}
function beginLogin(mode){
 sessionStorage.setItem("careers-open-workspace","1");sessionStorage.setItem("careers-return-tab",state.tab||"overview");
 const account=new URL("/account.html",location.origin);
 account.searchParams.set("returnTo","/digital/careers/");
 if(mode==="create")account.searchParams.set("mode","create");
 else account.searchParams.set("mode","signin");
 location.assign(account.href);
}
function showDialog(html){$("dialogContent").innerHTML=html;$("dialog").hidden=false;}
function closeDialog(){$("dialog").hidden=true;$("dialogContent").innerHTML="";}
function renderAccountButton(){
 const token=storedToken()||state.token;
 $("accountButton").textContent=token?"Open Careers workspace":"Barkalmo account";
 $("heroAccount").textContent=token?"Open your workspace":"Sign in or create account";
}
function openJobDetails(id){
 const job=state.jobs.find(x=>x.id===id);if(!job)return;
 const req=Array.isArray(job.requirements)?job.requirements:job.requirements?.items||job.qualifications||[];
 showDialog('<span class="eyebrow">BARKALMO OPPORTUNITY</span><h2>'+esc(job.title)+'</h2><div class="job-meta"><span class="chip">'+esc(job.department||"")+'</span><span class="chip">'+esc(job.employment_type||"")+'</span><span class="chip">'+esc(job.location||"")+'</span></div><p>'+esc(job.description||"")+'</p><h3>Role requirements</h3><ul>'+req.map(x=>'<li>'+esc(typeof x==="string"?x:x.label||x.requirement||JSON.stringify(x))+'</li>').join("")+'</ul><p class="muted-text">'+(job.closing_at?"Applications close "+esc(new Date(job.closing_at).toLocaleString()):"Applications are currently open.")+'</p><button class="btn primary" id="detailApply">Apply for this opportunity</button>');
 $("detailApply").onclick=()=>{closeDialog();applyFromPublic(id);};
}
function renderJobs(){
 const query=$("jobSearch").value.trim().toLowerCase(),department=$("departmentFilter").value,type=$("typeFilter").value;
 const filtered=state.jobs.filter(job=>{
  const text=[job.title,job.department,job.location,job.description,JSON.stringify(job.requirements||job.qualifications||[])].join(" ").toLowerCase();
  return (!query||text.includes(query))&&(!department||job.department===department)&&(!type||job.employment_type===type);
 });
 $("roleCount").textContent=state.jobs.length;
 $("jobsStatus").textContent=state.jobs.length?"":"There are no published opportunities at the moment. Please check again soon.";
 if(!filtered.length){$("jobs").innerHTML='<div class="empty-card">No roles match those filters. Try another search or clear your filters.</div>';return;}
 $("jobs").innerHTML=filtered.map(job=>{
  const featured=job.featured===true||job.is_featured===true;
  const deadline=job.deadline||job.closing_at;
  const tags=[job.department,job.employment_type,job.location].filter(Boolean);
  return '<article class="job-card"><div class="job-meta">'+(featured?'<span class="chip featured">Featured role</span>':"")+'<span class="chip">'+esc(job.employment_type||"Opportunity")+'</span></div><h3>'+esc(job.title)+'</h3><p>'+esc(job.description||"Explore this opportunity and review the listed role requirements.")+'</p><div class="job-meta">'+tags.filter(Boolean).map(x=>'<span class="chip">'+esc(x)+'</span>').join("")+'</div><div class="job-foot"><small>'+(deadline?"Closes "+esc(new Date(deadline).toLocaleDateString()):"Applications open")+'</small><button class="btn primary" data-view="'+esc(job.id)+'">View opportunity ↗</button></div></article>';
 }).join("");
 $("jobs").querySelectorAll("[data-view]").forEach(button=>button.addEventListener("click",()=>openJobDetails(button.dataset.view)));
}
function renderUpdates(){
 if(!state.updates.length){$("updatesList").innerHTML='<div class="empty-card">No recruitment announcements have been published yet.</div>';return;}
 $("updatesList").innerHTML=state.updates.map(item=>'<article class="update-card"><span class="date">'+esc(new Date(item.created_at).toLocaleDateString())+'</span><h3>'+esc(item.title)+'</h3><p>'+esc(item.body)+'</p></article>').join("");
}
async function loadPublic(){
 try{
  const results=await Promise.all([api("/digital/careers/api/jobs",{auth:false}),api("/digital/careers/api/updates",{auth:false})]);
  const jobData=results[0];state.jobs=Array.isArray(jobData)?jobData:(jobData.jobs||jobData.data||[]);state.updates=results[1]||[];
  const departments=[...new Set(state.jobs.map(x=>x.department).filter(Boolean))].sort();
  const types=[...new Set(state.jobs.map(x=>x.employment_type).filter(Boolean))].sort();
  $("departmentFilter").innerHTML='<option value="">All departments</option>'+departments.map(x=>'<option>'+esc(x)+'</option>').join("");
  $("alertDepartment").innerHTML='<option value="">All departments</option>'+departments.map(x=>'<option>'+esc(x)+'</option>').join("");
  $("typeFilter").innerHTML='<option value="">All work types</option>'+types.map(x=>'<option>'+esc(x)+'</option>').join("");
  renderJobs();renderUpdates();
 }catch(error){$("jobs").innerHTML='<div class="empty-card">Careers opportunities could not be loaded. Please try again shortly.</div>';$("jobsStatus").textContent=error.message;$("updatesList").innerHTML='<div class="empty-card">Recruitment updates are temporarily unavailable.</div>';}
}
async function subscribeAlerts(event){
 event.preventDefault();const status=$("alertStatus");status.textContent="Saving your preference…";
 try{await api("/api/public/careers/alerts",{method:"POST",auth:false,body:{email:$("alertEmail").value,department:$("alertDepartment").value||null}});status.textContent="You are subscribed. We will email you when a matching vacancy is published.";$("alertForm").reset();}
 catch(error){status.textContent=error.message;}
}
function setTab(tab){
 state.tab=tab;$("workspaceNav").querySelectorAll("button[data-tab]").forEach(b=>b.classList.toggle("active",b.dataset.tab===tab));
 const titles={overview:"Candidate overview",profile:"Candidate profile",cv:"CV & documents",matches:"Role matches",applications:"My applications",messages:"Candidate messages",notifications:"Notifications",ai:"Careers AI",recruiter:"Recruitment overview",vacancies:"Vacancy management",applicants:"Applications & pipeline",updatesAdmin:"Recruitment updates",inbox:"Recruitment messages & notifications",handoffs:"HR hire handoffs",team:"Team & access",certificates:"Academy certificate register"};
 $("workspaceTitle").textContent=titles[tab]||"Careers workspace";
 renderTab(tab);
}
function navButton(tab,label){return '<button type="button" data-tab="'+tab+'">'+label+'</button>';}
function renderNav(){
 const candidate=[["overview","Overview"],["profile","My profile"],["cv","CV & documents"],["matches","Role matches"],["applications","Applications"],["messages","Messages"],["notifications","Notifications"],["ai","Careers AI"]];
 const recruiter=[["recruiter","Recruiter overview"],["vacancies","Vacancies"],["applicants","Applications & pipeline"],["updatesAdmin","Public updates"],["inbox","Messages & inbox"],["handoffs","HR hire handoffs"],["team","Team & access"],["certificates","Certificates"],["ai","Careers AI"]];
 $("workspaceNav").innerHTML='<div class="nav-label">CANDIDATE</div>'+candidate.map(x=>navButton(x[0],x[1])).join("")+(state.adminAccess?'<div class="nav-label">RECRUITMENT TEAM</div>'+recruiter.map(x=>navButton(x[0],x[1])).join(""):"");
 $("workspaceNav").querySelectorAll("button[data-tab]").forEach(b=>b.addEventListener("click",()=>setTab(b.dataset.tab)));
}
async function loadWorkspace(){
 state.token=storedToken()||state.token;if(!state.token)throw new Error("Sign in with your central Barkalmo account first.");
 const data=await api("/api/careers/me/workspace");
 state.workspace=data;state.profile=data.profile||{};state.profileVersion=data.profileVersion||0;
 state.adminAccess=false;state.admin=null;
 try{
  const values=await Promise.all([api("/api/admin/careers/applications"),api("/api/admin/careers/vacancies")]);
  state.admin={applications:values[0]||[],vacancies:values[1]||[]};state.adminAccess=true;
 }catch(error){if(!/403|FORBIDDEN|Recruiter/i.test(error.message))console.warn("Careers recruiter view unavailable",error.message);}
 renderNav();$("workspaceName").textContent=data.candidateName||state.profile.personal?.fullName||"Barkalmo account";$("workspaceRole").textContent=state.adminAccess?"Candidate · Recruitment access":"Candidate workspace";
}
async function openWorkspace(){
 try{await loadWorkspace();$("workspace").hidden=false;const previousTab=sessionStorage.getItem("careers-return-tab")||"overview";sessionStorage.removeItem("careers-return-tab");setTab(previousTab);
  const pending=sessionStorage.getItem("careers-pending-vacancy");if(pending){sessionStorage.removeItem("careers-pending-vacancy");await applyToVacancy(pending);}
 }catch(error){toast(error.message);if(/Sign in/.test(error.message))beginLogin("signin");}
}
function readiness(){return state.workspace?.readiness||{readyForApplications:false,missingRequired:["Complete your profile"]};}
function renderOverview(){
 const r=readiness(),apps=state.workspace?.applications||[];
 $("workspaceContent").innerHTML='<div class="metric-grid"><div class="metric"><b>'+esc(r.percentage??0)+'%</b><span>Profile readiness</span></div><div class="metric"><b>'+apps.length+'</b><span>Applications submitted</span></div><div class="metric"><b>'+(state.workspace?.openVacancies||[]).length+'</b><span>Open opportunities</span></div><div class="metric"><b>'+apps.filter(x=>["shortlisted","interview","assessment","offer_pending","offered"].includes(x.stage)).length+'</b><span>Active recruitment stages</span></div></div><div class="panel"><h3>Profile completion</h3><p>'+(r.readyForApplications?"Your profile meets the required application fields.":"Complete the required sections before submitting an application: "+(r.missingRequired||[]).map(esc).join(", "))+ '</p><div class="action-row"><button class="btn primary" data-go="profile">Review profile</button><button class="btn outline" data-go="cv">Upload or update CV</button></div></div><div class="panel"><h3>Recent applications</h3>'+(apps.slice(0,5).map(x=>'<p><b>'+esc(x.vacancyTitle||x.title)+'</b> · <span class="status-pill">'+esc(String(x.stage).replaceAll("_"," "))+'</span></p>').join("")||'<p>You have not applied for a vacancy yet.</p>')+'</div>';
 $("workspaceContent").querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>setTab(b.dataset.go));
}
function renderProfile(){
 const p=state.profile||{},personal=p.personal||{},professional=p.professional||{};
 $("workspaceContent").innerHTML='<div class="panel"><h3>Candidate profile</h3><p>Keep your details current. Your profile is saved to your central Barkalmo account and reused across applications.</p><form id="profileForm" class="field-grid"><div class="field"><label>Full name</label><input name="fullName" required value="'+esc(personal.fullName||personal.name||"")+'"></div><div class="field"><label>Email address</label><input name="email" type="email" required value="'+esc(personal.email||"")+'"></div><div class="field"><label>Phone</label><input name="phone" value="'+esc(personal.phone||"")+'"></div><div class="field"><label>County / location</label><input name="county" value="'+esc(personal.county||"")+'"></div><div class="field wide"><label>Education</label><textarea name="education" required>'+esc(p.education||"")+'</textarea></div><div class="field wide"><label>Professional summary</label><textarea name="summary" required>'+esc(professional.summary||"")+'</textarea></div><div class="field wide"><label>Experience</label><textarea name="experience" required>'+esc(p.experience||"")+'</textarea></div><div class="field"><label>Skills (one per line)</label><textarea name="skills">'+esc(lines(p.skills))+'</textarea></div><div class="field"><label>Certifications & credentials</label><textarea name="certifications">'+esc(lines(p.certifications))+'</textarea></div><div class="field"><label>Languages</label><textarea name="languages">'+esc(lines(p.languages))+'</textarea></div><div class="field"><label>Portfolio / links</label><textarea name="portfolio">'+esc(lines(p.portfolio))+'</textarea></div><div class="field"><label>Referees</label><textarea name="referees">'+esc(lines(p.referees))+'</textarea></div><div class="field"><label>Professional recommendations</label><textarea name="recommendations">'+esc(lines(p.recommendations))+'</textarea></div><div class="field wide"><label>Interests</label><textarea name="hobbies">'+esc(lines(p.hobbies))+'</textarea></div><div class="field wide"><button class="btn primary" type="submit">Save candidate profile</button></div></form></div><div class="panel"><h3>Verify a Barkalmo Academy certificate</h3><p>Certificate numbers are checked against the official Academy certificate register and matched to your learner account.</p><form id="certificateForm" class="field-grid"><div class="field"><label>Certificate number</label><input name="certificateNumber" required placeholder="Enter your certificate number"></div><div class="field"><button class="btn outline">Verify certificate</button></div></form><p id="certificateStatus" class="muted-text" aria-live="polite"></p></div>';
 $("profileForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const patch={personal:{fullName:f.get("fullName"),email:f.get("email"),phone:f.get("phone"),county:f.get("county")},education:f.get("education"),professional:{summary:f.get("summary")},experience:f.get("experience"),skills:splitLines(f.get("skills")),certifications:[...(Array.isArray(state.profile.certifications)?state.profile.certifications.filter(x=>x&&typeof x==="object"&&x.status==="verified"):[]),...splitLines(f.get("certifications")).filter(x=>!(Array.isArray(state.profile.certifications)&&state.profile.certifications.some(c=>c&&typeof c==="object"&&c.status==="verified"&&x.includes(c.certificateNumber))))],languages:splitLines(f.get("languages")),portfolio:splitLines(f.get("portfolio")),referees:splitLines(f.get("referees")),recommendations:splitLines(f.get("recommendations")),hobbies:splitLines(f.get("hobbies"))};try{const saved=await api("/api/careers/me/profile",{method:"PATCH",body:{expectedVersion:state.profileVersion,patch}});state.profile=saved.profile;state.profileVersion=saved.version;state.workspace.profile=saved.profile;state.workspace.profileVersion=saved.version;state.workspace.readiness={...state.workspace.readiness,readyForApplications:!!(patch.personal.fullName&&patch.personal.email&&patch.education&&patch.professional.summary&&patch.experience&&patch.skills.length),missingRequired:[]};toast("Candidate profile saved.");renderProfile();}catch(error){toast(error.message);}};
 $("certificateForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget),status=$("certificateStatus");status.textContent="Checking the official Barkalmo Academy register…";try{const result=await api("/api/careers/me/certificates/verify",{method:"POST",body:{certificateNumber:f.get("certificateNumber"),expectedVersion:state.profileVersion}});state.profile=result.profile;state.profileVersion=result.version;state.workspace.profile=result.profile;state.workspace.profileVersion=result.version;const confirmation="Verified: "+result.certificate.courseName+" · "+new Date(result.certificate.issuedAt).toLocaleDateString();toast("Academy certificate verified and added to your profile.");renderProfile();$("certificateStatus").textContent=confirmation;}catch(error){status.textContent=error.message;}};
}
function renderCv(){
 $("workspaceContent").innerHTML='<div class="panel"><h3>Private CV upload & AI-assisted extraction</h3><p>Upload a PDF or DOCX file up to 8 MB. The file is stored privately, checked by malware scanning and processed only after your consent. Review extracted sections before saving.</p><form id="cvForm" class="field-grid"><div class="field wide"><label>Choose CV file</label><input id="cvFile" type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" required></div><div class="field wide"><label><input id="cvConsent" type="checkbox" required> I consent to private storage, security scanning and AI-assisted extraction of my CV. I will review extracted information before saving it.</label></div><div class="field wide"><button class="btn primary" type="submit">Upload, scan & extract</button></div></form><p id="cvStatus" class="muted-text" aria-live="polite"></p><div id="cvReview"></div><div id="cvFiles"></div></div>';
 loadCvFiles();
 $("cvForm").onsubmit=async e=>{e.preventDefault();const file=$("cvFile").files[0],status=$("cvStatus");if(!file||!$("cvConsent").checked)return;status.textContent="Creating secure upload…";
  try{const type=file.type||(file.name.toLowerCase().endsWith(".pdf")?"application/pdf":"application/vnd.openxmlformats-officedocument.wordprocessingml.document");
   const intent=await api("/api/careers/me/cv/upload-url",{method:"POST",body:{fileName:file.name,contentType:type,sizeBytes:file.size,consent:true}});
   const uploaded=await fetch(intent.uploadUrl,{method:"PUT",headers:intent.headers,body:file});if(!uploaded.ok)throw new Error("Private storage rejected the upload ("+uploaded.status+").");
   await api("/api/careers/me/cv/finalize",{method:"POST",body:{fileId:intent.fileId}});
   status.textContent="Upload scanned successfully. Extracting profile details…";
   const extracted=await api("/api/careers/me/cv/import",{method:"POST",body:{fileId:intent.fileId,consent:true}});
   renderCvReview(extracted);status.textContent="Review the suggested details and choose what to save.";
   await loadCvFiles();
  }catch(error){status.textContent=error.message;}
 };
}
async function loadCvFiles(){try{const files=await api("/api/careers/me/cv");$("cvFiles").innerHTML='<h3>Private CV documents</h3>'+(files.length?files.map(f=>'<p class="muted-text">'+esc(f.filename)+' · '+esc(String(f.status).replaceAll("_"," "))+(f.status==="scanned_clean"?' <button class="btn outline small" data-cv-file="'+esc(f.id)+'">Open CV</button>':"")+'</p>').join(""):'<p class="muted-text">No CV files uploaded yet.</p>');$("cvFiles").querySelectorAll("[data-cv-file]").forEach(b=>b.onclick=async()=>{try{const result=await api("/api/careers/me/cv/"+b.dataset.cvFile+"/read-url");window.open(result.url,"_blank","noopener,noreferrer");}catch(error){toast(error.message);}});}catch(error){$("cvFiles").innerHTML='<p class="muted-text">'+esc(error.message)+'</p>';}}
function renderCvReview(extracted){
 const root=$("cvReview");const sections=extracted.sections||{};root.innerHTML='<h3>Review extracted profile sections</h3><p class="muted-text">Nothing is saved until you confirm the selected sections.</p>'+Object.keys(sections).map(k=>'<label class="review-check"><input type="checkbox" checked data-section="'+esc(k)+'"><span><b>'+esc(k)+'</b><br>'+esc(typeof sections[k]==="string"?sections[k]:JSON.stringify(sections[k])).slice(0,500)+'</span></label>').join("")+'<button id="confirmCv" class="btn primary">Save selected sections</button>';
 $("confirmCv").onclick=async()=>{const selected={};root.querySelectorAll("[data-section]:checked").forEach(x=>selected[x.dataset.section]=true);if(!Object.keys(selected).length){toast("Select at least one section.");return;}try{const saved=await api("/api/careers/me/cv/confirm",{method:"POST",body:{extractionId:extracted.extractionId,sections:selected,expectedVersion:state.profileVersion}});state.profile=saved.profile;state.profileVersion=saved.version;state.workspace.profile=saved.profile;state.workspace.profileVersion=saved.version;root.innerHTML='<p class="status-pill">Profile sections saved</p>';toast("CV details saved to your candidate profile.");}catch(error){toast(error.message);}};
}
async function renderMatches(){
 const hasVerifiedAcademyCertificate=(state.profile.certifications||[]).some(x=>x&&typeof x==="object"&&x.status==="verified");
 $("workspaceContent").innerHTML='<div class="panel"><h3>Skills-based opportunity matching</h3><p>Matching highlights evidence found in your profile. It is advisory and never makes a hiring decision.</p><button id="refreshMatches" class="btn primary">Refresh role matches</button><div id="matchList" class="workspace-content">Loading matches…</div></div>';
 const load=async()=>{try{const matches=await api("/api/careers/me/matches");state.matches=matches;$("matchList").innerHTML=matches.length?matches.map(m=>'<article class="workspace-card"><div class="row"><h3>'+esc(m.title)+'</h3><span class="status-pill">'+(m.percentage===null?"Profile needed":esc(m.percentage)+"% match")+'</span></div><p>'+esc(m.location||"")+' · '+esc(m.department||"")+'</p><p>Evidence found: '+esc((m.matchedEvidence||[]).map(x=>x.criterion).join(", ")||"None yet")+'</p><p>To strengthen: '+esc((m.gaps||[]).map(x=>x.criterion).join(", ")||"No listed gaps")+'</p>'+((m.gaps||[]).length?'<p class="callout">Build missing skills through Barkalmo Academy: <a href="/digital/academy/">Explore courses</a>.</p>':"")+(hasVerifiedAcademyCertificate?'<p class="callout">Your verified Barkalmo Academy certificate qualifies you for direct interview consideration; the recruitment team confirms scheduling.</p>':"")+'<small class="muted-text">'+esc(m.scoringNote||"Indicative profile match only.")+'</small></article>').join(""):'<p class="muted-text">No published vacancies are currently available for matching.</p>';}catch(error){$("matchList").textContent=error.message;}};
 $("refreshMatches").onclick=load;await load();
}
function renderApplications(){
 const apps=state.workspace?.applications||[];
 $("workspaceContent").innerHTML=apps.length?apps.map(a=>'<article class="workspace-card"><div class="row"><h3>'+esc(a.vacancyTitle||a.title)+'</h3><span class="status-pill">'+esc(String(a.stage).replaceAll("_"," "))+'</span></div><p>Submitted '+esc(new Date(a.submittedAt).toLocaleDateString())+' · '+esc(a.department||"")+'</p>'+(a.candidateFeedback?'<p><b>Recruitment feedback:</b> '+esc(a.candidateFeedback)+'</p>':"")+(a.interviews||[]).map(i=>'<p><b>Interview:</b> '+esc(new Date(i.startsAt).toLocaleString())+' · '+esc(i.type)+' · '+esc(i.status)+(i.locationOrLink?" · "+esc(i.locationOrLink):"")+'</p>').join("")+(a.assessments||[]).map(x=>'<div class="panel"><b>Assessment: '+esc(x.title)+'</b><p>'+esc(x.instructions)+'</p><p>Due '+esc(new Date(x.dueAt).toLocaleString())+' · '+esc(x.status)+'</p>'+(x.candidateFeedback?'<p>'+esc(x.candidateFeedback)+'</p>':"")+(x.status==="assigned"?'<form data-assessment="'+esc(x.id)+'"><textarea name="responseText" required maxlength="12000" placeholder="Write your assessment response"></textarea><button class="btn primary" type="submit">Submit assessment</button></form>':"")+'</div>').join("")+(a.offers||[]).map(o=>'<div class="panel"><b>Employment offer</b><p>'+esc(o.salaryAmount===null?"Salary details in offer":o.currency+" "+o.salaryAmount)+' · '+esc(o.employmentType||"")+' · '+esc(o.status)+'</p><p>Expires '+esc(new Date(o.expiresAt).toLocaleString())+'</p>'+(o.status==="sent"?'<div class="action-row"><button class="btn primary" data-offer="'+esc(o.id)+'" data-response="accepted">Accept offer</button><button class="btn outline" data-offer="'+esc(o.id)+'" data-response="declined">Decline</button></div>':"")+'</div>').join("")+'<div class="action-row">'+(!["hired","rejected","withdrawn"].includes(a.stage)?'<button class="btn outline" data-withdraw="'+esc(a.id)+'" data-version="'+esc(a.version)+'">Withdraw application</button>':"")+'</div></article>').join(""):'<div class="empty-card">Your applications and recruitment milestones will appear here.</div>';
 $("workspaceContent").querySelectorAll("form[data-assessment]").forEach(form=>form.onsubmit=async e=>{e.preventDefault();try{await api("/api/careers/assessments/"+form.dataset.assessment+"/submission",{method:"POST",body:{responseText:new FormData(form).get("responseText")}});toast("Assessment response submitted.");await loadWorkspace();setTab("applications");}catch(error){toast(error.message);}});
 $("workspaceContent").querySelectorAll("[data-offer]").forEach(b=>b.onclick=async()=>{if(!confirm("Confirm that you want to "+b.dataset.response+" this employment offer?"))return;try{await api("/api/careers/offers/"+b.dataset.offer+"/respond",{method:"POST",body:{response:b.dataset.response}});toast("Your offer response has been recorded.");await loadWorkspace();setTab("applications");}catch(error){toast(error.message);}});
 $("workspaceContent").querySelectorAll("[data-withdraw]").forEach(b=>b.onclick=async()=>{if(!confirm("Withdraw this application?"))return;try{await api("/api/careers/applications/"+b.dataset.withdraw+"/withdraw",{method:"POST",body:{expectedVersion:Number(b.dataset.version)}});toast("Application withdrawn.");await loadWorkspace();setTab("applications");}catch(error){toast(error.message);}});
}
async async function renderMessages(){
 $("workspaceContent").innerHTML='<div class="panel"><h3>Contact the Careers team</h3><p>Ask about an application, recruitment process or accessibility support. Replies remain in this secure Barkalmo workspace.</p><form id="candidateMessageForm" class="field-grid"><div class="field"><label>Subject</label><input name="subject" required maxlength="160"></div><div class="field wide"><label>Message</label><textarea name="body" required maxlength="5000"></textarea></div><div class="field wide"><button class="btn primary">Send message</button></div></form></div><div id="candidateMessages"></div>';
 const load=async()=>{const items=await api("/api/careers/me/messages");$("candidateMessages").innerHTML=items.map(m=>'<article class="workspace-card"><div class="row"><b>'+esc(m.subject)+'</b><span class="status-pill">'+esc(m.senderRole)+'</span></div><p>'+esc(m.body)+'</p><small class="muted-text">'+esc(new Date(m.createdAt).toLocaleString())+'</small>'+(m.senderRole==="recruiter"?'<div class="action-row"><button class="btn outline small" data-mark-message="'+esc(m.id)+'">Mark read</button><button class="btn outline small" data-reply-thread="'+esc(m.threadId)+'" data-subject="'+esc(m.subject)+'">Reply</button></div>':"")+'</article>').join("")||'<div class="empty-card">No Careers messages yet.</div>';
  $("candidateMessages").querySelectorAll("[data-mark-message]").forEach(b=>b.onclick=async()=>{await api("/api/careers/me/messages/"+b.dataset.markMessage+"/read",{method:"PATCH",body:{}});await load();});
  $("candidateMessages").querySelectorAll("[data-reply-thread]").forEach(b=>b.onclick=()=>candidateReply(b.dataset.replyThread,b.dataset.subject));
 };
 $("candidateMessageForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{await api("/api/careers/me/messages",{method:"POST",body:{subject:f.get("subject"),body:f.get("body")}});e.currentTarget.reset();toast("Message sent to the Careers team.");await load();}catch(error){toast(error.message);}};
 await load();
}
function candidateReply(threadId,subject){
 showDialog('<h2>Reply to Careers</h2><form id="candidateReplyForm"><label>Message</label><textarea name="body" required maxlength="5000"></textarea><button class="btn primary">Send reply</button></form>');
 $("candidateReplyForm").onsubmit=async e=>{e.preventDefault();const body=new FormData(e.currentTarget).get("body");try{await api("/api/careers/me/messages",{method:"POST",body:{threadId,subject,body}});closeDialog();toast("Reply sent.");setTab("messages");}catch(error){toast(error.message);}};
}
async function renderAI(){
 $("workspaceContent").innerHTML='<div class="panel"><span class="eyebrow">POWERED BY BARKALMO AI</span><h3>Careers guidance</h3><p>Get help understanding a role, improving your CV, preparing for interviews or planning your recruitment process. The assistant provides guidance, not hiring decisions.</p><div class="action-row"><button class="btn outline" data-prompt="Review my CV and suggest improvements for a role I am targeting.">Improve my CV</button><button class="btn outline" data-prompt="Help me prepare for a structured job interview.">Interview preparation</button><button class="btn outline" data-prompt="Help me understand how to address gaps in a job description.">Understand role requirements</button></div><div id="aiMessages" class="workspace-content"></div><form id="careersAiForm" class="field-grid"><div class="field wide"><label>Your question</label><textarea name="message" required placeholder="Ask Barkalmo AI about your CV, a role or interview preparation…"></textarea></div><div class="field wide"><button class="btn primary">Send to Barkalmo AI</button></div></form></div>';
 const render=()=>{$("aiMessages").innerHTML=state.aiHistory.map(m=>'<article class="workspace-card"><b>'+(m.role==="user"?"You":"Barkalmo AI")+'</b><p>'+esc(m.content)+'</p></article>').join("");};
 $("workspaceContent").querySelectorAll("[data-prompt]").forEach(b=>b.onclick=()=>{$("careersAiForm").elements.message.value=b.dataset.prompt;});
 $("careersAiForm").onsubmit=async e=>{e.preventDefault();const input=e.currentTarget.elements.message,message=input.value.trim();if(!message)return;state.aiHistory.push({role:"user",content:message});input.value="";render();try{const result=await api("/api/ai/chat",{method:"POST",body:{message,history:state.aiHistory.slice(0,-1)}});state.aiHistory.push({role:"assistant",content:result.text||result.message||result.response||"I could not generate a response."});render();}catch(error){state.aiHistory.push({role:"assistant",content:error.message});render();}};
 render();
}
async function renderNotifications(){
 $("workspaceContent").innerHTML='<div class="panel"><h3>Your Careers notifications</h3><p>Application stage changes, interview notices, assessments and offers appear here.</p><div id="noticeList">Loading…</div></div>';
 try{const items=await api("/api/careers/me/notifications");$("noticeList").innerHTML=items.length?items.map(n=>'<article class="workspace-card"><div class="row"><b>'+esc(n.subject)+'</b><span class="status-pill">'+esc(n.status)+'</span></div><p>'+esc(n.text_body)+'</p><small class="muted-text">'+esc(new Date(n.created_at).toLocaleString())+'</small></article>').join(""):'<p class="muted-text">No notifications yet.</p>';}catch(error){$("noticeList").textContent=error.message;}
}
function renderRecruiterOverview(){
 const a=state.admin?.applications||[],v=state.admin?.vacancies||[];
 $("workspaceContent").innerHTML='<div class="metric-grid"><div class="metric"><b>'+a.length+'</b><span>Total applications</span></div><div class="metric"><b>'+a.filter(x=>["submitted","screening"].includes(x.stage)).length+'</b><span>Awaiting screening</span></div><div class="metric"><b>'+a.filter(x=>["shortlisted","interview","assessment"].includes(x.stage)).length+'</b><span>In selection</span></div><div class="metric"><b>'+v.filter(x=>x.status==="published").length+'</b><span>Published vacancies</span></div></div><div class="panel"><h3>Recruitment operations</h3><p>Manage applications, schedule interviews, assign assessments, issue offers and publish approved vacancy drafts. Vacancy creation and publication remain connected to approved HR workforce planning.</p><div class="action-row"><button class="btn primary" data-go="applicants">Review applications</button><button class="btn outline" data-go="vacancies">Manage vacancies</button><button class="btn outline" data-go="updatesAdmin">Publish recruitment update</button></div></div>';
 $("workspaceContent").querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>setTab(b.dataset.go));
}
async function renderVacancies(){
 const vacancies=await api("/api/admin/careers/vacancies");state.admin.vacancies=vacancies;
 $("workspaceContent").innerHTML='<div class="panel"><h3>Vacancy management</h3><p>Vacancies are sourced from approved HR positions and requisitions. Edit draft content here; publishing is available only after HR approval and complete requirements.</p></div>'+(vacancies.map(v=>'<article class="workspace-card"><div class="row"><h3>'+esc(v.title)+'</h3><span class="status-pill '+(v.status==="draft"?"warning":"")+'">'+esc(v.status)+'</span></div><p>'+esc(v.department||"")+' · '+esc(v.location||"")+' · Version '+esc(v.version)+'</p><p>'+esc(v.description||"")+'</p>'+(v.status==="draft"?'<form data-vacancy="'+esc(v.id)+'" data-version="'+esc(v.version)+'" class="field-grid"><div class="field"><label>Title</label><input name="title" value="'+esc(v.title)+'" required></div><div class="field"><label>Department</label><input name="department" value="'+esc(v.department||"")+'"></div><div class="field wide"><label>Description</label><textarea name="description" required>'+esc(v.description||"")+'</textarea></div><div class="field wide"><button class="btn outline" type="submit">Save draft</button></div></form><form data-publish="'+esc(v.id)+'" class="field-grid"><div class="field"><label>Application closing date</label><input name="closingAt" type="datetime-local" required></div><div class="field"><button class="btn primary" type="submit">Publish approved vacancy</button></div></form>':'<div class="action-row"><button class="btn outline" data-feature="'+esc(v.id)+'" data-action="'+(v.featured?"unfeature":"feature")+'">'+(v.featured?"Remove featured placement":"Feature vacancy")+'</button></div>')+'</article>').join("")||'<div class="empty-card">No vacancies are available. Create and approve a requisition in Workforce Planning first.</div>');
 $("workspaceContent").querySelectorAll("form[data-vacancy]").forEach(form=>form.onsubmit=async e=>{e.preventDefault();const f=new FormData(form);try{await api("/api/admin/careers/vacancies/"+form.dataset.vacancy,{method:"PATCH",body:{expectedVersion:Number(form.dataset.version),patch:{title:f.get("title"),department:f.get("department"),description:f.get("description")}}});toast("Vacancy draft saved.");await loadWorkspace();setTab("vacancies");}catch(error){toast(error.message);}});
 $("workspaceContent").querySelectorAll("form[data-publish]").forEach(form=>form.onsubmit=async e=>{e.preventDefault();const value=new FormData(form).get("closingAt");try{await api("/api/admin/careers/vacancies/"+form.dataset.publish+"/publish",{method:"POST",body:{closingAt:new Date(value).toISOString()}});toast("Vacancy published.");await loadWorkspace();setTab("vacancies");}catch(error){toast(error.message);}});
 $("workspaceContent").querySelectorAll("[data-feature]").forEach(b=>b.onclick=async()=>{const reason=prompt("Enter an audit reason for this placement change:");if(!reason)return;try{await api("/api/admin/careers/vacancies/"+b.dataset.feature+"/"+b.dataset.action,{method:"POST",body:{reason}});toast("Vacancy placement updated.");await renderVacancies();}catch(error){toast(error.message);}});
}
function renderRecruiterApplications(){
 const apps=state.admin?.applications||[];
 $("workspaceContent").innerHTML='<div class="panel"><h3>Recruitment review queue</h3><p>Refresh match evidence or review candidates with strong profile matches. Shortlisting remains a recruiter-approved action.</p><div class="action-row"><button class="btn outline" id="refreshReview">Refresh match review</button><button class="btn primary" id="shortlistRecommended">Shortlist screening-stage candidates (80%+)</button><button class="btn outline" id="openCertificateRegister">Certificate register</button></div></div>'+(apps.length?apps.map(a=>'<article class="workspace-card"><div class="row"><h3>'+esc(a.candidate_name||a.candidate_email||"Candidate")+'</h3><span class="status-pill">'+esc(a.stage)+'</span></div><p><b>'+esc(a.vacancy_title)+'</b> · '+esc(a.candidate_email||"")+'</p><p>Submitted '+esc(new Date(a.submitted_at).toLocaleString())+' · Profile match '+esc(a.candidateMatch?.percentage??"—")+'%</p><p>'+esc((a.candidateMatch?.matchedEvidence||[]).map(x=>x.criterion).join(", "))+'</p><p>Verified Academy credentials: '+esc((a.candidate_profile?.certifications||[]).filter(x=>x&&typeof x==="object"&&x.status==="verified").map(x=>x.courseName+" ("+x.certificateNumber+")").join(", ")||"None verified")+'</p><div class="action-row"><button class="btn primary" data-review="'+esc(a.id)+'">Review & take action</button><button class="btn outline" data-open-cv="'+esc(a.id)+'">Open latest CV</button></div></article>').join(""):'<div class="empty-card">No applications have been received yet.</div>');
 $("refreshReview").onclick=async()=>{try{await loadWorkspace();setTab("applicants");toast("Candidate match review refreshed.");}catch(error){toast(error.message);}};
 $("openCertificateRegister").onclick=()=>setTab("certificates");
 $("shortlistRecommended").onclick=()=>{const eligible=apps.filter(a=>Number(a.candidateMatch?.percentage)>=80&&a.stage==="screening");if(!eligible.length){toast("No candidates currently meet the 80% shortlist recommendation in the screening stage.");return;}showDialog('<h2>Shortlist recommendations</h2><p>Review these candidates before confirming. This will move only the listed screening-stage applications to Shortlisted and notify each candidate.</p><ul>'+eligible.map(a=>'<li>'+esc(a.candidate_name||a.candidate_email)+' · '+esc(a.vacancy_title)+' · '+esc(a.candidateMatch.percentage)+'%</li>').join("")+'</ul><button class="btn primary" id="confirmShortlist">Confirm shortlist</button>');$("confirmShortlist").onclick=async()=>{let done=0;try{for(const a of eligible){await api("/api/admin/careers/applications/"+a.id+"/stage",{method:"PATCH",body:{stage:"shortlisted",expectedVersion:Number(a.version),reason:"Recruiter-approved shortlist recommendation based on profile match."}});done++;}closeDialog();toast(done+" candidate(s) shortlisted and notified.");await loadWorkspace();setTab("applicants");}catch(error){toast(done+" candidate(s) updated; remaining updates stopped: "+error.message);}};};
 $("workspaceContent").querySelectorAll("[data-review]").forEach(b=>b.onclick=()=>openRecruiterActions(apps.find(a=>a.id===b.dataset.review)));
 $("workspaceContent").querySelectorAll("[data-open-cv]").forEach(b=>b.onclick=async()=>{try{const result=await api("/api/admin/careers/applications/"+b.dataset.openCv+"/cv");window.open(result.url,"_blank","noopener,noreferrer");}catch(error){toast(error.message);}});
}
function openRecruiterActions(app){
 if(!app)return;
 const stages=["screening","shortlisted","interview","assessment","reference_check","offer_pending","rejected"];
 showDialog('<h2>'+esc(app.candidate_name||app.candidate_email||"Candidate")+'</h2><p class="muted-text">'+esc(app.vacancy_title)+' · Current stage: '+esc(app.stage)+'</p><form id="stageForm"><label>Move recruitment stage</label><select name="stage">'+stages.map(x=>'<option value="'+x+'">'+x.replaceAll("_"," ")+'</option>').join("")+'</select><input name="note" placeholder="Internal decision note"><button class="btn primary">Save stage</button></form><form id="interviewForm"><h3>Schedule interview</h3><input name="startsAt" type="datetime-local" required><input name="durationMinutes" type="number" min="15" max="240" value="45" required><select name="type"><option value="video">Video</option><option value="phone">Phone</option><option value="onsite">On-site</option></select><input name="locationOrLink" placeholder="Meeting link or location"><textarea name="candidateMessage" placeholder="Message to candidate"></textarea><button class="btn outline">Schedule interview</button></form><form id="assessmentForm"><h3>Assign assessment</h3><input name="title" placeholder="Assessment title" required><textarea name="instructions" placeholder="Instructions" required></textarea><input name="dueAt" type="datetime-local" required><button class="btn outline">Assign assessment</button></form><form id="offerForm"><h3>Issue employment offer</h3><input name="salaryAmount" type="number" min="0" step="0.01" placeholder="Salary amount"><select name="currency"><option>KES</option><option>USD</option><option>EUR</option><option>GBP</option></select><input name="employmentType" placeholder="Employment type"><input name="startDate" type="date"><input name="expiresAt" type="datetime-local" required><textarea name="candidateMessage" placeholder="Offer message"></textarea><button class="btn primary">Issue offer</button></form><form id="feedbackForm"><h3>Candidate feedback</h3><textarea name="feedback" placeholder="Feedback for the candidate"></textarea><label><input type="checkbox" name="publish"> Publish this feedback to the candidate</label><button class="btn outline">Save feedback</button></form><div class="panel"><h3>Panel votes</h3><form id="voteForm"><select name="vote"><option value="support">Support</option><option value="against">Do not support</option><option value="abstain">Abstain</option></select><textarea name="note" maxlength="2000" placeholder="Optional panel note"></textarea><button class="btn outline">Record my vote</button></form><div id="panelVotes" class="muted-text">Loading panel votes…</div></div>');
 const loadVotes=async()=>{try{const votes=await api("/api/admin/careers/applications/"+app.id+"/votes");$("panelVotes").innerHTML=votes.map(v=>'<p>'+esc(v.reviewerEmail||"Recruiter")+' · '+esc(v.vote)+' · '+esc(v.note||"")+'</p>').join("")||"No panel votes recorded yet.";}catch(error){$("panelVotes").textContent=error.message;}};loadVotes();
 $("voteForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{await api("/api/admin/careers/applications/"+app.id+"/vote",{method:"POST",body:{vote:f.get("vote"),note:f.get("note")}});toast("Panel vote recorded.");await loadVotes();}catch(error){toast(error.message);}};
 const form=$("stageForm");form.onsubmit=async e=>{e.preventDefault();const f=new FormData(form);try{await api("/api/admin/careers/applications/"+app.id+"/stage",{method:"PATCH",body:{stage:f.get("stage"),expectedVersion:Number(app.version),note:f.get("note")}});toast("Application stage updated.");closeDialog();await loadWorkspace();setTab("applicants");}catch(error){toast(error.message);}};
 $("interviewForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{await api("/api/admin/careers/applications/"+app.id+"/interviews",{method:"POST",body:{startsAt:new Date(f.get("startsAt")).toISOString(),durationMinutes:Number(f.get("durationMinutes")),type:f.get("type"),locationOrLink:f.get("locationOrLink"),candidateMessage:f.get("candidateMessage")}});toast("Interview scheduled.");closeDialog();}catch(error){toast(error.message);}};
 $("assessmentForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{await api("/api/admin/careers/applications/"+app.id+"/assessments",{method:"POST",body:{title:f.get("title"),instructions:f.get("instructions"),dueAt:new Date(f.get("dueAt")).toISOString()}});toast("Assessment assigned.");closeDialog();}catch(error){toast(error.message);}};
 $("offerForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{await api("/api/admin/careers/applications/"+app.id+"/offer",{method:"POST",body:{salaryAmount:f.get("salaryAmount")||null,currency:f.get("currency"),employmentType:f.get("employmentType"),startDate:f.get("startDate")||null,expiresAt:new Date(f.get("expiresAt")).toISOString(),candidateMessage:f.get("candidateMessage")}});toast("Employment offer issued.");closeDialog();}catch(error){toast(error.message);}};
 $("feedbackForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{await api("/api/admin/careers/applications/"+app.id+"/feedback",{method:"POST",body:{feedback:f.get("feedback"),publish:f.get("publish")==="on"}});toast("Candidate feedback saved.");closeDialog();}catch(error){toast(error.message);}};
}
async function renderAdminUpdates(){
 const updates=await api("/api/admin/careers/updates");
 $("workspaceContent").innerHTML='<div class="panel"><h3>Publish recruitment update</h3><form id="updateForm" class="field-grid"><div class="field wide"><label>Headline</label><input name="title" required maxlength="160"></div><div class="field wide"><label>Update</label><textarea name="body" required maxlength="5000"></textarea></div><div class="field wide"><label><input type="checkbox" name="published" checked> Publish on the public Careers page</label></div><div class="field wide"><button class="btn primary">Save recruitment update</button></div></form></div>'+updates.map(u=>'<article class="workspace-card"><div class="row"><h3>'+esc(u.title)+'</h3><span class="status-pill">'+(u.published?"Published":"Draft")+'</span></div><p>'+esc(u.body)+'</p><div class="action-row"><button class="btn outline" data-toggle-update="'+esc(u.id)+'" data-published="'+u.published+'">'+(u.published?"Unpublish":"Publish")+'</button><button class="btn outline" data-delete-update="'+esc(u.id)+'">Delete</button></div></article>').join("");
 $("updateForm").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{await api("/api/admin/careers/updates",{method:"POST",body:{title:f.get("title"),body:f.get("body"),published:f.get("published")==="on"}});toast("Recruitment update saved.");await renderAdminUpdates();}catch(error){toast(error.message);}};
 $("workspaceContent").querySelectorAll("[data-toggle-update]").forEach(b=>b.onclick=async()=>{try{await api("/api/admin/careers/updates/"+b.dataset.toggleUpdate,{method:"PATCH",body:{published:b.dataset.published!=="true"}});await renderAdminUpdates();}catch(error){toast(error.message);}});
 $("workspaceContent").querySelectorAll("[data-delete-update]").forEach(b=>b.onclick=async()=>{if(!confirm("Delete this recruitment update?"))return;try{await api("/api/admin/careers/updates/"+b.dataset.deleteUpdate,{method:"DELETE"});await renderAdminUpdates();}catch(error){toast(error.message);}});
}
async function renderCertificates(){
 const items=await api("/api/admin/careers/certificates");
 $("workspaceContent").innerHTML='<div class="panel"><h3>Official Academy certificate register</h3><p>Verified credentials are matched to the candidate's signed-in Academy learner record. Careers does not override or manually mark external certificates as verified.</p></div>'+(items.map(x=>'<article class="workspace-card"><b>'+esc(x.candidateEmail)+'</b><p>'+esc(x.courseName)+' · '+esc(x.certificateNumber)+'</p><small class="muted-text">'+esc(x.issuedAt?new Date(x.issuedAt).toLocaleDateString():"Issued date not available")+'</small></article>').join("")||'<div class="empty-card">No verified Academy certificates have been attached to candidate profiles yet.</div>');
}
async function renderInbox(){
 const values=await Promise.all([api("/api/admin/careers/messages"),api("/api/admin/careers/notifications")]);const messages=values[0],items=values[1];
 $("workspaceContent").innerHTML='<div class="panel"><h3>Candidate message inbox</h3><p>Reply to candidates within the central Careers workspace. Replies are also queued as email notifications.</p></div>'+(messages.map(n=>'<article class="workspace-card"><div class="row"><b>'+esc(n.candidateEmail)+'</b><span class="status-pill">'+esc(n.senderRole)+'</span></div><p><b>'+esc(n.subject)+'</b></p><p>'+esc(n.body)+'</p><small class="muted-text">'+esc(new Date(n.createdAt).toLocaleString())+'</small><div class="action-row">'+(n.senderRole==="candidate"&&!n.readAt?'<button class="btn outline small" data-read-message="'+esc(n.id)+'">Mark read</button>':"")+'<button class="btn outline small" data-reply-thread="'+esc(n.threadId)+'" data-candidate="'+esc(n.candidateEmail)+'">Reply</button></div></article>').join("")||'<div class="empty-card">No candidate messages yet.</div>')+'<div class="panel"><h3>Notification delivery</h3>'+(items.map(n=>'<p>'+esc(n.subject)+' · '+esc(n.status)+' · '+esc(n.recipient_email)+'</p>').join("")||'<p class="muted-text">No notifications have been queued.</p>')+'</div>';
 $("workspaceContent").querySelectorAll("[data-read-message]").forEach(b=>b.onclick=async()=>{try{await api("/api/admin/careers/messages/"+b.dataset.readMessage+"/read",{method:"PATCH",body:{}});await renderInbox();}catch(error){toast(error.message);}});
 $("workspaceContent").querySelectorAll("[data-reply-thread]").forEach(b=>b.onclick=()=>{showDialog('<h2>Reply to '+esc(b.dataset.candidate||"candidate")+'</h2><form id="adminReplyForm"><label>Message</label><textarea name="body" required maxlength="5000"></textarea><button class="btn primary">Send reply</button></form>');$("adminReplyForm").onsubmit=async e=>{e.preventDefault();const body=new FormData(e.currentTarget).get("body");try{await api("/api/admin/careers/messages/"+b.dataset.replyThread+"/reply",{method:"POST",body:{body}});closeDialog();toast("Reply sent to candidate.");await renderInbox();}catch(error){toast(error.message);}};});
}
async function renderHandoffs(){
 const items=await api("/api/admin/careers/hire-handoffs");
 $("workspaceContent").innerHTML='<div class="panel"><h3>HR hire handoffs</h3><p>Accepted offers create a handoff for HR routing. Workforce routing and onboarding remain controlled by the central HR workspace.</p><a class="btn outline" href="/digital/hr-workspace/">Open HR workspace</a></div>'+(items.map(x=>'<article class="workspace-card"><div class="row"><h3>'+esc(x.candidate_name||"Candidate")+'</h3><span class="status-pill">'+esc(x.status)+'</span></div><p>'+esc(x.vacancy_title)+' · '+esc(x.id)+'</p></article>').join("")||'<div class="empty-card">No accepted offers are waiting for HR handoff.</div>');
}
function renderTeam(){ $("workspaceContent").innerHTML='<div class="panel"><h3>Central team access</h3><p>Careers staff permissions are assigned through Barkalmo central roles. Manage accounts, invitations and recruitment capabilities in the central administration area; Careers does not create a second staff login.</p><a class="btn primary" href="/digital/admin-accounts/">Open account administration ↗</a><a class="btn outline" href="/digital/admin-permissions/">Review role permissions</a></div>'; }
async async function renderTab(tab){
 try{
  if(tab==="overview")return renderOverview();
  if(tab==="profile")return renderProfile();
  if(tab==="cv")return renderCv();
  if(tab==="matches")return await renderMatches();
  if(tab==="applications")return renderApplications();
  if(tab==="messages")return await renderMessages();
  if(tab==="notifications")return await renderNotifications();
  if(tab==="ai")return await renderAI();
  if(tab==="recruiter")return renderRecruiterOverview();
  if(tab==="vacancies")return await renderVacancies();
  if(tab==="applicants")return renderRecruiterApplications();
  if(tab==="updatesAdmin")return await renderAdminUpdates();
  if(tab==="inbox")return await renderInbox();
  if(tab==="handoffs")return await renderHandoffs();
  if(tab==="team")return renderTeam();
  if(tab==="certificates")return await renderCertificates();
 }catch(error){$("workspaceContent").innerHTML='<div class="empty-card">'+esc(error.message)+'</div>';}
}
async function applyToVacancy(vacancyId){
 const r=readiness();if(!r.readyForApplications){toast("Complete your candidate profile first: "+(r.missingRequired||[]).join(", "));setTab("profile");return;}
 try{await api("/api/careers/applications",{method:"POST",body:{vacancyId,answers:{}}});toast("Your application has been submitted.");await loadWorkspace();setTab("applications");}
 catch(error){toast(error.message);}
}
async function applyFromPublic(id){
 if(!storedToken()){sessionStorage.setItem("careers-pending-vacancy",id);beginLogin("signin");return;}
 await openWorkspace();if(readiness().readyForApplications)await applyToVacancy(id);else setTab("profile");
}
async function boot(){
 $("year").textContent=new Date().getFullYear();
 $("jobSearch").addEventListener("input",renderJobs);$("departmentFilter").addEventListener("change",renderJobs);$("typeFilter").addEventListener("change",renderJobs);
 $("alertForm").addEventListener("submit",subscribeAlerts);
 $("accountButton").onclick=()=>storedToken()?openWorkspace():beginLogin("signin");
 $("heroAccount").onclick=()=>storedToken()?openWorkspace():beginLogin("signin");
 $("closeWorkspace").onclick=()=>$("workspace").hidden=true;
 $("refreshWorkspace").onclick=async()=>{try{await loadWorkspace();setTab(state.tab);toast("Careers workspace refreshed.");}catch(error){toast(error.message);}};
 $("closeDialog").onclick=closeDialog;$("dialog").addEventListener("click",e=>{if(e.target===$("dialog"))closeDialog();});
 renderAccountButton();await loadPublic();
 if(storedToken()){state.token=storedToken();if(sessionStorage.getItem("careers-open-workspace")==="1"){sessionStorage.removeItem("careers-open-workspace");await openWorkspace();}}
}
document.addEventListener("DOMContentLoaded",boot);
