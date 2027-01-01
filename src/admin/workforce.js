import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
import {mountBarkalmoSignOut} from "../auth/signout.js";
mountBarkalmoSignOut();
const $=id=>document.getElementById(id);
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
let departments=[],positions=[],analysis=[];
const el=(tag,value="",cls="")=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);if(cls)n.className=cls;return n;};
const option=(value,label)=>{const n=document.createElement("option");n.value=value;n.textContent=label;return n;};
function notice(message,error=false){$("notice").textContent=message;$("notice").classList.toggle("error",error);}
function departmentName(id){return departments.find(d=>d.id===id)?.name||id||"—";}
function setKpis(){const sum=analysis.reduce((s,x)=>{s.approved+=x.approvedHeadcount||0;s.occupied+=x.occupied||0;s.vacant+=x.vacant||0;s.covered+=x.coveredByOpenRequisitions||0;s.uncovered+=x.uncoveredGap||0;s.over+=x.overCapacity||0;return s;},{approved:0,occupied:0,vacant:0,covered:0,uncovered:0,over:0});$("k-approved").textContent=sum.approved;$("k-occupied").textContent=sum.occupied;$("k-vacant").textContent=sum.vacant;$("k-covered").textContent=sum.covered;$("k-uncovered").textContent=sum.uncovered;$("k-over").textContent=sum.over;}
function render(){
 setKpis();const metrics=new Map(analysis.map(x=>[x.positionId,x]));const rows=$("rows");rows.replaceChildren();
 for(const p of positions){const m=metrics.get(p.id)||{},tr=el("tr"),name=el("td"),strong=el("b",p.title);name.append(strong,document.createElement("br"),el("small",p.code));tr.append(name,el("td",departmentName(p.departmentId)),el("td",m.approvedHeadcount??p.approvedHeadcount??"—"),el("td",m.occupied??0),el("td",m.vacant??"—"),el("td",m.coveredByOpenRequisitions??0),el("td",m.uncoveredGap??0),el("td",m.overCapacity??0));
 const action=el("td"),wrap=el("div","","actions");
 if(p.status==="active"&&(m.requisitionStatus==="draft_pending_hr_approval")){const b=el("button","Approve HR requisition");b.type="button";b.addEventListener("click",()=>approveRequisition(p,b));wrap.append(b);}
 else if(p.status==="active"&&(m.uncoveredGap||0)>0){const b=el("button","Suggest Careers draft");b.type="button";b.addEventListener("click",()=>suggest(p,b));wrap.append(b);}
 else wrap.append(el("span",p.status!=="active"?"Position archived":m.requisitionStatus?"Requisition submitted":"No uncovered gap","pill"));
 action.append(wrap);tr.append(action);rows.append(tr);
 }
 if(!positions.length){const emptyRow=el("tr");const emptyCell=el("td","No approved positions are available in your permitted department scope.","empty");emptyCell.colSpan=9;emptyRow.append(emptyCell);rows.append(emptyRow);}
 const handoff=$("handoff");handoff.replaceChildren();const eligible=positions.filter(p=>p.status==="active"&&(metrics.get(p.id)?.uncoveredGap||0)>0);
 if(!eligible.length)handoff.append(el("p","There are currently no active positions with uncovered approved vacancies."));
 else for(const p of eligible){const line=el("p");line.append(el("b",p.title+" ("+p.code+")"),el("span"," · "+departmentName(p.departmentId)+" · "+metrics.get(p.id).uncoveredGap+" uncovered seat(s)"));handoff.append(line);}
 const report=$("reports-to");const chosen=report.value;report.replaceChildren(option("","No reporting position"));for(const p of positions.filter(x=>x.status==="active"))report.append(option(p.id,p.title+" ("+p.code+")"));if(chosen)report.value=chosen;
}
async function refresh(){
 const [d,p,a]=await Promise.all([api.request("/v1/hr/departments"),api.request("/v1/hr/workforce/positions"),api.request("/v1/hr/workforce/analysis")]);
 departments=d?.data?.departments||[];positions=p?.data?.positions||[];analysis=a?.data?.positions||[];
 const select=$("department"),chosen=select.value;select.replaceChildren(option("","Select department"));for(const dep of departments.filter(x=>x.status==="active"))select.append(option(dep.id,dep.name+" ("+dep.code+")"));if(chosen)select.value=chosen;
 render();
}
async function approveRequisition(position,button){const reason=window.prompt("Record the HR approval reason for this Careers requisition.");if(!reason?.trim())return;button.disabled=true;try{await api.request("/v1/hr/workforce/positions/"+encodeURIComponent(position.id)+"/requisition-approval",{method:"POST",body:{reason:reason.trim()}});await refresh();notice("HR requisition approved. Careers publication remains a separate recruiter action.");}catch(e){notice(e.message||"HR requisition approval failed.",true);}finally{button.disabled=false;}}
async function suggest(position,button){const reason=window.prompt("Explain why this approved vacancy should be sent to Careers as a draft.");if(!reason?.trim())return;button.disabled=true;try{await api.request("/v1/hr/workforce/positions/"+encodeURIComponent(position.id)+"/requisition-suggestion",{method:"POST",body:{reason:reason.trim()}});await refresh();notice("Careers requisition draft created or already linked. It still requires the separate HR approval and Careers publication workflow.");}catch(e){notice(e.message||"Could not create the Careers draft.",true);}finally{button.disabled=false;}}
$("position-form").addEventListener("submit",async event=>{event.preventDefault();const button=event.currentTarget.querySelector("button[type=submit]");button.disabled=true;try{const position={code:$("code").value.trim(),title:$("title").value.trim(),departmentId:$("department").value,employmentType:$("employment-type").value,approvedHeadcount:Number($("headcount").value),reportsToPositionId:$("reports-to").value||null};await api.request("/v1/hr/workforce/positions",{method:"POST",body:{position,reason:$("position-reason").value.trim()}});event.currentTarget.reset();$("headcount").value="1";await refresh();notice("Approved position created and audit event recorded.");}catch(e){notice(e.message||"Position could not be created.",true);}finally{button.disabled=false;}});
$("refresh").addEventListener("click",()=>refresh().then(()=>notice("Workforce records refreshed from the HR service.")).catch(e=>notice(e.message||"Refresh failed.",true)));
async function start(){try{if(typeof window.barkalmoAuth?.getAccessToken!=="function")throw new Error("Secure sign-in is not connected. Sign in to your Barkalmo account first.");const token=await window.barkalmoAuth.getAccessToken();if(!token)throw new Error("Sign in is required to view workforce information.");await refresh();$("connection").textContent="Authenticated HR service";notice("Live workforce data loaded. Your department scope and permissions are enforced by the server.");}catch(e){$("connection").textContent=e.status===401?"Sign in required":"Access / service unavailable";notice(e.message||"The workforce service is unavailable or your account lacks HR permissions. No sample data is shown.",true);$("rows").replaceChildren();const tr=el("tr"),td=el("td",e.message||"Workforce service unavailable.","empty");td.colSpan=9;tr.append(td);$("rows").append(tr);}}
start();