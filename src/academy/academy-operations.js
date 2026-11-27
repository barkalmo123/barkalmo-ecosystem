import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
const root=document.getElementById("academy-ops");
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
const state={admin:false,courses:[],assigned:[],selected:null,modules:[],assessments:[],integrityReviews:[],integrityHistory:[],busy:false,message:"Loading Academy workspace…"};
const css=`*{box-sizing:border-box}body{margin:0;background:#081321;color:#eaf1fb;font:15px Inter,system-ui,sans-serif}.shell{max-width:1200px;margin:auto;padding:28px 20px 70px}.head{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #29405d;padding-bottom:18px}.brand{font-size:23px;font-weight:900;color:white;text-decoration:none}.brand b{color:#9dbbff}.muted{color:#9eb1ca}.hero{padding:36px 0 22px}.hero h1{font-size:clamp(32px,5vw,48px);margin:8px 0}.hero p{color:#aabbd0;line-height:1.6}.layout{display:grid;grid-template-columns:300px 1fr;gap:18px}.panel,.course{background:#11243a;border:1px solid #2b4361;border-radius:15px;padding:18px}.panel h2{font-size:18px;margin:0 0 15px}.items{display:grid;gap:8px}.item{width:100%;text-align:left;background:#0b1a2b;border:1px solid #2a405d;color:#eaf1fb;border-radius:10px;padding:12px;cursor:pointer}.item.active{border-color:#9dbbff}.muted.small{font-size:12px}.formgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.field{display:grid;gap:6px;font-size:12px;color:#afc0d5}.field input,.field select,.field textarea{width:100%;background:#081727;border:1px solid #344d6c;border-radius:8px;padding:10px;color:#eef4ff;font:inherit}.field textarea{min-height:90px;resize:vertical}.wide{grid-column:1/-1}.btn{border:0;background:#a9c4ff;color:#091423;border-radius:9px;padding:11px 15px;font-weight:800;cursor:pointer}.btn:disabled{opacity:.5}.actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}.status{color:#b8c8dc;margin:14px 0;line-height:1.5}.module{border:1px solid #2c4564;border-radius:10px;padding:13px;margin:9px 0}.module strong{display:block;margin-bottom:6px}.section{margin-top:22px}.hidden{display:none}@media(max-width:760px){.layout{grid-template-columns:1fr}.formgrid{grid-template-columns:1fr}.wide{grid-column:auto}}`;
function el(tag,attrs={},children=[]){const n=document.createElement(tag);for(const[k,v]of Object.entries(attrs)){if(k==="class")n.className=v;else if(k==="text")n.textContent=v;else n.setAttribute(k,v)}for(const c of children)n.append(c);return n}
function msg(t){state.message=t;const n=root.querySelector("#msg");if(n)n.textContent=t}
function field(label,name,value="",type="text"){const input=el(type==="textarea"?"textarea":"input",{name,type:type==="textarea"?undefined:type});input.value=value??"";const wrap=el("label",{class:"field"},[el("span",{text:label}),input]);return {wrap,input}}
function render(){
 root.replaceChildren(el("style"));root.firstChild.textContent=css;
 const shell=el("main",{class:"shell"});shell.append(el("header",{class:"head"},[el("a",{class:"brand",href:"/"},[el("b",{text:"barkalmo."})]),el("nav",{},[el("a",{class:"muted",href:"/academy-sessions.html",text:"Schedules & attendance →"}),el("span",{text:" · "}),el("a",{class:"muted",href:"/academy-enrolments.html",text:"Enrolments & payments →"}),el("span",{text:" · "}),el("a",{class:"muted",href:"/academy.html",text:"Academy catalogue →"})])]));
 shell.append(el("section",{class:"hero"},[el("div",{class:"muted small",text:"BARKALMO ACADEMY · STAFF WORKSPACE"}),el("h1",{text:state.admin?"Academy administration":"Tutor workspace"}),el("p",{text:state.admin?"Manage course fees, course details, tutor assignment and enrolment availability.":"Manage only the courses assigned to your tutor account. Draft modules and lessons for review before publishing."})]));
 const layout=el("div",{class:"layout"}),left=el("section",{class:"panel"},[el("h2",{text:state.admin?"Course catalogue":"Assigned courses"})]),items=el("div",{class:"items"});
 const list=state.admin?state.courses:state.assigned;
 if(!list.length)items.append(el("p",{class:"muted small",text:"No courses are currently assigned or available."}));
 for(const c of list){const b=el("button",{class:"item"+(state.selected?.courseKey===c.courseKey?" active":""),type:"button"},[el("strong",{text:c.title}),el("div",{class:"muted small",text:c.courseKey})]);b.addEventListener("click",()=>select(c));items.append(b)}
 left.append(items);layout.append(left);
 const right=el("section",{class:"panel"});
 if(!state.selected)right.append(el("p",{class:"muted",text:"Select a course to manage its settings and learning structure."}));
 else if(state.admin)renderAdmin(right,state.selected);else renderTutor(right,state.selected);
 layout.append(right);shell.append(layout);shell.append(el("p",{id:"msg",class:"status",text:state.message}));root.append(shell);
}
function renderAdmin(host,c){
 host.append(el("h2",{text:"Course settings"}));
 const fields=[field("Course title","title",c.title),field("Level (leave blank if unconfirmed)","level",c.level||""),field("Facilitator display name","facilitator",c.facilitator||""),field("Assigned tutor account UUID","tutorAccountId",c.tutorAccountId||""),field("Fee amount (blank = no fixed fee)","priceAmount",c.priceAmount??"","number"),field("Currency","currency",c.currency||"KES"),field("Duration in weeks (leave blank if unconfirmed)","durationWeeks",c.durationWeeks??"","number"),field("Description","description",c.description||"","textarea")];
 const grid=el("div",{class:"formgrid"});fields.forEach((f,i)=>{if(i===7)f.wrap.classList.add("wide");grid.append(f.wrap)});
 const pricing=el("select",{});pricing.append(...["fixed","quote_required"].map(v=>el("option",{value:v,text:v==="fixed"?"Fixed fee":"Quote required"})));pricing.value=c.pricingStatus||"quote_required";
 const modes=el("input",{value:(c.deliveryModes||[]).join(","),placeholder:"online,hybrid"});
 const published=el("input",{type:"checkbox"});published.checked=!!c.published;
 const open=el("input",{type:"checkbox"});open.checked=!!c.enrollmentOpen;
 const extra=el("div",{class:"formgrid"},[el("label",{class:"field"},[el("span",{text:"Pricing state"}),pricing]),el("label",{class:"field"},[el("span",{text:"Delivery modes (comma-separated)"}),modes]),el("label",{class:"field"},[el("span",{text:"Published"}),published]),el("label",{class:"field"},[el("span",{text:"Enrolment open"}),open])]);
 const save=el("button",{class:"btn",type:"button",text:"Save course settings"});save.addEventListener("click",async()=>{const n=Object.fromEntries(fields.map(f=>[f.input.name,f.input.value]));const amount=n.priceAmount.trim()===""?null:Number(n.priceAmount);const duration=n.durationWeeks.trim()===""?null:Number(n.durationWeeks);const tutor=n.tutorAccountId.trim()||null;if(tutor&&!/^[0-9a-f-]{36}$/i.test(tutor)){msg("Tutor account must be a valid account UUID.");return}const payload={title:n.title,level:n.level||null,facilitator:n.facilitator||null,priceAmount:amount,currency:n.currency,pricingStatus:pricing.value,durationWeeks:duration,description:n.description,deliveryModes:modes.value.split(",").map(x=>x.trim()).filter(Boolean),published:published.checked,enrollmentOpen:open.checked};if(tutor!==(c.tutorAccountId||null))payload.tutorAccountId=tutor;await run(async()=>{const r=await api.request("/api/admin/academy/courses/"+encodeURIComponent(c.courseKey),{method:"PATCH",body:payload});Object.assign(c,r.data);msg("Course settings saved.");render()})});
 host.append(grid,extra,el("div",{class:"actions"},[save]));
 host.append(el("p",{class:"muted small",text:"Course key is immutable. Do not enter unconfirmed course fees, duration or levels. A tutor is assigned by their existing Ecosystem account UUID."}));
 renderAuthoring(host,c);
}
function renderTutor(host,c){
 host.append(el("h2",{text:c.title}),el("p",{class:"muted small",text:"Assigned tutor course · Draft content is not visible to learners until published."}));
 renderAuthoring(host,c);
}
function renderAuthoring(host,c){
 const section=el("section",{class:"section"});section.append(el("h2",{text:"Modules and lessons"}));
 const mods=el("div",{class:"items"});
 for(const m of state.modules){const toggle=el("button",{class:"btn",type:"button",text:m.published?"Unpublish module":"Publish module"});toggle.addEventListener("click",()=>run(async()=>{const r=await api.request("/api/tutor/academy/modules/"+m.id,{method:"PATCH",body:{published:!m.published}});m.published=r.data.published;msg(m.published?"Module published.":"Module returned to draft.");render()}));const lessonRows=el("div",{class:"items"});for(const l of (m.lessons||[])){const lessonToggle=el("button",{class:"btn",type:"button",text:l.published?"Unpublish lesson":"Publish lesson"});lessonToggle.addEventListener("click",()=>run(async()=>{const r=await api.request("/api/tutor/academy/lessons/"+l.id,{method:"PATCH",body:{published:!l.published}});l.published=r.data.published;msg(l.published?"Lesson published.":"Lesson returned to draft.");render()}));const materials=el("button",{class:"btn",type:"button",text:"Manage materials"});
materials.addEventListener("click",()=>showLessonMaterials(l,lessonRows));
lessonRows.append(el("div",{class:"row"},[el("span",{text:"Lesson "+l.lessonNumber+": "+l.title}),lessonToggle,materials]));}const box=el("div",{class:"module"},[el("strong",{text:"Module "+m.moduleNumber+": "+m.title}),el("div",{class:"muted small",text:m.summary||"No summary"}),el("div",{class:"muted small",text:(m.lessonCount??0)+" lessons · "+(m.published?"Published":"Draft")}),toggle,lessonRows]);mods.append(box)}
 section.append(mods);
 const title=field("New module title","title"),summary=field("Module summary","summary"),add=el("button",{class:"btn",text:"Create module",type:"button"});add.addEventListener("click",()=>run(async()=>{await api.request("/api/tutor/academy/courses/"+encodeURIComponent(c.courseKey)+"/modules",{method:"POST",body:{title:title.input.value,summary:summary.input.value}});await loadModules(c);msg("Module saved as a draft.");render()}));
 const form=el("div",{class:"formgrid"},[title.wrap,summary.wrap]);section.append(form,el("div",{class:"actions"},[add]));
 if(state.modules.length){const moduleSelect=el("select",{});for(const m of state.modules)moduleSelect.append(el("option",{value:m.id,text:"Module "+m.moduleNumber+" · "+m.title}));const lt=field("Lesson title","lessonTitle"),minutes=field("Estimated minutes","estimatedMinutes","","number"),bodyText=field("Lesson text / instructions","lessonBody","","textarea"),video=field("Optional HTTPS video URL","lessonVideo"),resource=field("Optional HTTPS reading resource URL","lessonResource");const lesson=el("button",{class:"btn",text:"Save lesson draft",type:"button"});lesson.addEventListener("click",()=>run(async()=>{const blocks=[];if(bodyText.input.value.trim())blocks.push({type:"text",text:bodyText.input.value.trim()});if(video.input.value.trim()){if(video.input.value.trim().slice(0,8).toLowerCase()!=="https://"){msg("Video links must use HTTPS.");return}blocks.push({type:"video",url:video.input.value.trim()})}if(resource.input.value.trim()){if(resource.input.value.trim().slice(0,8).toLowerCase()!=="https://"){msg("Reading resource links must use HTTPS.");return}blocks.push({type:"resource",url:resource.input.value.trim()})}if(!lt.input.value.trim()||!blocks.length){msg("Enter a lesson title and at least one content item.");return}await api.request("/api/tutor/academy/modules/"+moduleSelect.value+"/lessons",{method:"POST",body:{title:lt.input.value.trim(),estimatedMinutes:minutes.input.value?Number(minutes.input.value):null,content:{version:1,blocks}}});msg("Lesson saved as a draft. Review it before publishing.");await loadModules(c);render()}));section.append(el("h3",{text:"Create lesson"}),el("p",{class:"muted small",text:"Build a lesson with written instructions and optional HTTPS video or reading links. Attach private PDF, image or MP4 materials. Files remain private and are only available to enrolled learners and authorized Academy staff."}),el("div",{class:"formgrid"},[el("label",{class:"field"},[el("span",{text:"Module"}),moduleSelect]),lt.wrap,minutes.wrap,el("div",{class:"wide"},[bodyText.wrap]),video.wrap,resource.wrap]),el("div",{class:"actions"},[lesson]))}
 host.append(section);
 renderAssessmentManager(host,c);
}

function renderAssessmentManager(host,c){
 const section=el("section",{class:"section"});
 section.append(el("h2",{text:"Assessment builder"}),el("p",{class:"muted small",text:"Create multiple-choice assessments, set the pass mark and attempt limit, then publish only after reviewing the answer key."}));
 const title=field("Assessment title","assessmentTitle"),instructions=field("Learner instructions","assessmentInstructions","","textarea"),pass=field("Pass mark (%)","passMark","50","number"),attempts=field("Allowed attempts","attemptsAllowed","2","number");
 const lessonSelect=el("select",{});lessonSelect.append(el("option",{value:"",text:"Course-level assessment (not tied to a lesson)"}));for(const m of state.modules)for(const l of (m.lessons||[]))lessonSelect.append(el("option",{value:l.id,text:"Week "+m.moduleNumber+" · "+l.title}));
 const duration=field("Time limit in minutes (blank = untimed)","durationMinutes","","number");
 const aiPolicy=el("select",{});for(const [v,t] of [["allowed_with_disclosure","AI allowed with disclosure"],["prohibited","AI prohibited"],["permitted_for_brainstorming","AI allowed for brainstorming only"],["not_applicable","AI policy not applicable"]])aiPolicy.append(el("option",{value:v,text:t}));aiPolicy.value="allowed_with_disclosure";
 const integrity=el("select",{});for(const [v,t] of [["standard","Standard"],["open_book","Open book"],["supervised","Supervised"],["originality_review","Tutor originality review"]])integrity.append(el("option",{value:v,text:t}));
 const questions=el("div",{class:"items"});let questionCount=0,editAssessmentId=null;
 function addQuestion(data=null){
  if(questions.children.length>=100){msg("An assessment can contain at most 100 questions.");return}
  questionCount++;const qid="q"+questionCount;const prompt=field("Question "+questionCount,"prompt",data?.prompt||"","textarea");
  const opts=[1,2,3,4].map(i=>field("Option "+i,"option"+i,data?.options?.[i-1]?.text||""));
  const correct=el("select",{});opts.forEach((o,i)=>correct.append(el("option",{value:String(i+1),text:"Correct answer: option "+(i+1)})));const correctIndex=(data?.options||[]).findIndex(o=>o.id===data?.correctOptionId);correct.value=String(correctIndex>=0?correctIndex+1:1);
  const remove=el("button",{class:"btn",type:"button",text:"Remove question"});
  const card=el("div",{class:"module"},[prompt.wrap,el("div",{class:"formgrid"},opts.map(o=>o.wrap)),el("label",{class:"field"},[el("span",{text:"Answer key"}),correct]),el("div",{class:"actions"},[remove])]);
  remove.addEventListener("click",()=>{if(questions.children.length<=1){msg("Keep at least one question in the assessment.");return}card.remove()});
  card.dataset.questionId=qid;card._get=()=>({id:data?.id||qid,prompt:prompt.input.value.trim(),options:opts.map((o,i)=>({id:String(i+1),text:o.input.value.trim()})),correctOptionId:correct.value,points:Number(data?.points||1)});
  questions.append(card);
 }
 addQuestion();
 const add=el("button",{class:"btn",type:"button",text:"Add another question"});add.addEventListener("click",addQuestion);
 const save=el("button",{class:"btn",type:"button",text:"Save assessment draft"});save.addEventListener("click",()=>run(async()=>{
  const qs=[...questions.children].map(x=>x._get());
  if(!title.input.value.trim()||qs.some(q=>!q.prompt||q.options.some(o=>!o.text))){msg("Complete the assessment title, every question and all four answer options.");return}
  const pm=Number(pass.input.value),al=Number(attempts.input.value);
  if(!Number.isFinite(pm)||pm<0||pm>100||!Number.isInteger(al)||al<1||al>20){msg("Pass mark must be 0–100 and attempts must be 1–20.");return}
  const dm=duration.input.value.trim()===""?null:Number(duration.input.value);if(dm!==null&&(!Number.isInteger(dm)||dm<1||dm>360)){msg("Time limit must be between 1 and 360 minutes, or left blank.");return}const payload={title:title.input.value.trim(),instructions:instructions.input.value.trim(),passMark:pm,attemptsAllowed:al,questions:qs,lessonId:lessonSelect.value||null,durationMinutes:dm,aiUsePolicy:aiPolicy.value,integrityMode:integrity.value};if(editAssessmentId){await api.request("/api/tutor/academy/assessments/"+editAssessmentId+"/edit",{method:"PATCH",body:payload});editAssessmentId=null;}else await api.request("/api/tutor/academy/assessments/course/"+encodeURIComponent(c.courseKey),{method:"POST",body:payload});
  await loadAssessments(c);msg("Assessment draft saved. Learner attempts and historical results remain protected.");render();
 }));
 section.append(el("div",{class:"formgrid"},[title.wrap,pass.wrap,attempts.wrap,el("label",{class:"field"},[el("span",{text:"Link to lesson (optional)"}),lessonSelect]),duration.wrap,el("label",{class:"field"},[el("span",{text:"AI-use policy"}),aiPolicy]),el("label",{class:"field"},[el("span",{text:"Integrity mode"}),integrity]),el("div",{class:"wide"},[instructions.wrap])]),questions,el("div",{class:"actions"},[add,save]));
 const existing=el("div",{class:"section"});existing.append(el("h3",{text:"Saved assessments"}));
 if(!state.assessments.length)existing.append(el("p",{class:"muted small",text:"No assessments have been created for this course yet."}));
 for(const a of state.assessments){const toggle=el("button",{class:"btn",type:"button",text:a.published?"Unpublish":"Publish assessment"});toggle.addEventListener("click",()=>run(async()=>{await api.request("/api/tutor/academy/assessments/"+a.id,{method:"PATCH",body:{published:!a.published}});await loadAssessments(c);msg(a.published?"Assessment unpublished.":"Assessment published for active learners.");render()}));const edit=el("button",{class:"btn",type:"button",text:"Edit draft"});edit.disabled=!!a.published||!!a.hasAttempts;edit.title=a.published?"Unpublish before editing":a.hasAttempts?"Learner attempts exist; create a new assessment to preserve history":"Edit assessment draft";edit.addEventListener("click",()=>{editAssessmentId=a.id;title.input.value=a.title||"";instructions.input.value=a.instructions||"";pass.input.value=String(a.passMark??50);attempts.input.value=String(a.attemptsAllowed??2);duration.input.value=a.durationMinutes??"";lessonSelect.value=a.lessonId||"";aiPolicy.value=a.aiUsePolicy||"allowed_with_disclosure";integrity.value=a.integrityMode||"standard";questions.replaceChildren();questionCount=0;for(const q of (a.questions||[]))addQuestion(q);if(!questions.children.length)addQuestion();save.textContent="Update assessment draft";section.scrollIntoView({behavior:"smooth",block:"start"});msg("Editing draft. This is only allowed before any learner attempt exists.");});existing.append(el("div",{class:"module"},[el("strong",{text:a.title}),el("div",{class:"muted small",text:"Pass mark "+a.passMark+"% · "+a.attemptsAllowed+" attempts · "+(a.durationMinutes?a.durationMinutes+" min":"Untimed")+" · "+(a.lessonTitle?"Lesson: "+a.lessonTitle:(a.lessonId?"Lesson-linked":"Course-level"))+" · AI: "+(a.aiUsePolicy||"allowed_with_disclosure").replaceAll("_"," ")+" · Integrity: "+(a.integrityMode||"standard").replaceAll("_"," ")+" · "+(a.published?"Published":"Draft")}),el("div",{class:"actions"},[toggle,edit])]));}
 section.append(existing);
 const reviewSection=el("section",{class:"section"});reviewSection.append(el("h3",{text:"Originality & integrity review"}),el("p",{class:"muted small",text:"Review learner declarations and assessment integrity records. These are review signals, not proof of AI use or misconduct. A review does not automatically change marks."}));
 if(!state.integrityReviews.length)reviewSection.append(el("p",{class:"muted small",text:"No attempts currently require tutor review."}));
 for(const item of state.integrityReviews){
  const status=el("select",{});status.append(el("option",{value:"reviewed",text:"Reviewed — no further action"}),el("option",{value:"flagged",text:"Flagged for follow-up"}));status.value=item.reviewStatus==="flagged"?"flagged":"reviewed";
  const note=field("Evidence-based review note","reviewNote",item.reviewNote||"","textarea");
  const summary=el("div",{class:"muted small",text:item.assessmentTitle+" · "+(item.lessonTitle||"Course assessment")+" · Learner "+item.learnerAccountId+" · "+(item.submittedAt?new Date(item.submittedAt).toLocaleString():"")});
  const declaration=el("p",{class:"muted small",text:"Learner declaration: "+(item.aiUseDeclaration||"Not recorded")+" · Policy: "+(item.aiUsePolicy||"not specified").replaceAll("_"," ")+" · Integrity: "+(item.integrityMode||"standard").replaceAll("_"," ")});
  const result=el("p",{class:"muted small",text:"Score: "+(item.score??"—")+"% · "+(item.passed?"Passed":"Not passed")+" · Review: "+item.reviewStatus});
  const save=el("button",{class:"btn",type:"button",text:"Save tutor review"});save.addEventListener("click",()=>run(async()=>{if(note.input.value.trim().length<10){msg("Add an evidence-based note of at least 10 characters.");return}await api.request("/api/tutor/academy/assessment-reviews/attempt/"+item.attemptId,{method:"PATCH",body:{reviewStatus:status.value,reviewNote:note.input.value.trim()}});await loadAssessments(c);msg("Tutor review saved. Learner grades were not changed.");render()}));
  reviewSection.append(el("div",{class:"module"},[summary,declaration,result,el("label",{class:"field"},[el("span",{text:"Review outcome"}),status]),note.wrap,el("div",{class:"actions"},[save])]));
 }
 section.append(reviewSection);
 const historySection=el("section",{class:"section"});historySection.append(el("h3",{text:"Tutor review history"}),el("p",{class:"muted small",text:"Previously reviewed or flagged submissions, retained for audit and follow-up. Historical review entries are read-only here."}));
 if(!state.integrityHistory.length)historySection.append(el("p",{class:"muted small",text:"No completed tutor reviews are recorded for this course yet."}));
 for(const item of state.integrityHistory){historySection.append(el("div",{class:"module"},[el("strong",{text:item.assessmentTitle+" · "+(item.lessonTitle||"Course assessment")}),el("div",{class:"muted small",text:"Learner "+item.learnerAccountId+" · "+(item.submittedAt?new Date(item.submittedAt).toLocaleString():"")+" · Score "+(item.score??"—")+"% · "+(item.passed?"Passed":"Not passed")}),el("div",{class:"muted small",text:"Outcome: "+item.reviewStatus+" · "+(item.reviewNote||"No review note recorded")}),el("div",{class:"muted small",text:"AI declaration: "+(item.aiUseDeclaration||"Not recorded")})]));}
 section.append(historySection);host.append(section);
}

async function showLessonMaterials(lesson,host){
 const panel=el("div",{class:"module"});panel.append(el("strong",{text:"Private materials · "+lesson.title}),el("p",{class:"muted small",text:"PDF, JPEG, PNG or MP4 · maximum 25 MB per file"}));
 const list=el("div",{class:"items"},[el("span",{class:"muted small",text:"Loading lesson materials…"})]);panel.append(list);
 const picker=el("input",{type:"file",accept:"application/pdf,image/jpeg,image/png,video/mp4"});
 const upload=el("button",{class:"btn",type:"button",text:"Upload material"});upload.addEventListener("click",()=>picker.click());
 picker.addEventListener("change",async()=>{const file=picker.files?.[0];if(!file)return;upload.disabled=true;upload.textContent="Uploading…";try{
  if(!["application/pdf","image/jpeg","image/png","video/mp4"].includes(file.type)||file.size>25*1024*1024)throw new Error("Choose a PDF, JPEG, PNG or MP4 file no larger than 25 MB.");
  const init=await api.request("/api/academy/file-uploads",{method:"POST",body:{purpose:"lesson_material",lessonId:lesson.id,filename:file.name,mimeType:file.type,sizeBytes:file.size}});
  const result=await window.barkalmoSupabase.storage.from(init.data.bucket).uploadToSignedUrl(init.data.path,init.data.token,file,{contentType:file.type,upsert:false});
  if(result.error)throw result.error;
  await api.request("/api/academy/files/"+init.data.fileId+"/finalize",{method:"POST",body:{}});
  msg("Lesson material uploaded and available to enrolled learners.");panel.remove();await showLessonMaterials(lesson,host);
 }catch(e){msg(e.message||"The lesson material could not be uploaded.");upload.disabled=false;upload.textContent="Upload material";}});
 panel.append(el("div",{class:"actions"},[picker,upload]));host.append(panel);
 try{const r=await api.request("/api/academy/lessons/"+lesson.id+"/files");list.replaceChildren();if(!(r.data||[]).length)list.append(el("span",{class:"muted small",text:"No materials uploaded yet."}));for(const f of r.data||[]){const link=el("button",{class:"btn",type:"button",text:"Open "+f.filename});link.addEventListener("click",async()=>{try{const d=await api.request("/api/academy/files/"+f.id+"/download");window.open(d.data.url,"_blank","noopener,noreferrer");}catch(e){msg(e.message||"Could not open this file.");}});list.append(link);}}
 catch(e){list.replaceChildren(el("span",{class:"muted small",text:e.message||"Could not load materials."}));}
}
async function run(fn){if(state.busy)return;state.busy=true;try{await fn()}catch(e){msg(e.message||"The operation failed.")}finally{state.busy=false}}
async function select(c){state.selected=c;await Promise.all([loadModules(c),loadAssessments(c)]);render()}
async function loadModules(c){const r=await api.request("/api/tutor/academy/courses/"+encodeURIComponent(c.courseKey)+"/modules");state.modules=r.data||[]}
async function loadAssessments(c){const key=encodeURIComponent(c.courseKey);const r=await api.request("/api/tutor/academy/assessments/course/"+key);state.assessments=r.data||[];const reviews=await api.request("/api/tutor/academy/assessment-reviews/course/"+key);state.integrityReviews=reviews.data||[];const history=await api.request("/api/tutor/academy/assessment-reviews/history/course/"+key);state.integrityHistory=history.data||[]}
async function load(){
 const token=await window.barkalmoAuth?.getAccessToken?.();if(!token){location.href="/account.html?mode=signin&returnTo="+encodeURIComponent("/academy-operations.html");return}
 try{const r=await api.request("/api/admin/academy/courses");state.admin=true;state.courses=r.data||[]}catch{try{const r=await api.request("/api/tutor/academy/assigned-courses");state.assigned=r.data||[]}catch(e){msg(e.message||"Your account does not have Academy staff permissions.");render();return}}
 render();
}
load();
