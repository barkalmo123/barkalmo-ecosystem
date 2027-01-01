import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
import {mountBarkalmoSignOut} from "../auth/signout.js";
import {departmentWorkforceRows} from "./workforce-model.js";
mountBarkalmoSignOut();
const $=id=>document.getElementById(id);
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
let departments=[],positions=[],analysis=[];
let serviceState={departments:false,positions:false,analysis:false};
const el=(tag,value="",cls="")=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);if(cls)n.className=cls;return n;};
const option=(value,label)=>{const n=document.createElement("option");n.value=value;n.textContent=label;return n;};
function notice(message,error=false){$("notice").textContent=message;$("notice").classList.toggle("error",error);}
function departmentName(id){return departments.find(d=>d.id===id)?.name||id||"—";}
function setKpis(){if(!serviceState.analysis){for(const id of ["k-approved","k-occupied","k-vacant","k-covered","k-uncovered","k-over"])$(id).textContent="Unavailable";return;}const sum=analysis.reduce((s,x)=>{s.approved+=x.approvedHeadcount||0;s.occupied+=x.occupied||0;s.vacant+=x.vacant||0;s.covered+=x.coveredByOpenRequisitions||0;s.uncovered+=x.uncoveredGap||0;s.over+=x.overCapacity||0;return s;},{approved:0,occupied:0,vacant:0,covered:0,uncovered:0,over:0});$("k-approved").textContent=sum.approved;$("k-occupied").textContent=sum.occupied;$("k-vacant").textContent=sum.vacant;$("k-covered").textContent=sum.covered;$("k-uncovered").textContent=sum.uncovered;$("k-over").textContent=sum.over;}
function render(){
 setKpis();const metrics=new Map(analysis.map(x=>[x.positionId,x]));const rows=$("rows");rows.replaceChildren();
 const query=$("position-search").value.trim().toLowerCase(),status=$("position-status").value;
 const visible=positions.filter(p=>(status==="all"||p.status===status)&&(!query||[p.title,p.code,departmentName(p.departmentId)].some(v=>String(v||"").toLowerCase().includes(query))));
 for(const p of visible){const m=metrics.get(p.id)||{},tr=el("tr"),name=el("td"),strong=el("b",p.title);name.append(strong,document.createElement("br"),el("small",p.code));tr.append(name,el("td",departmentName(p.departmentId)),el("td",m.approvedHeadcount??p.approvedHeadcount??"—"),el("td",serviceState.analysis?(m.occupied??0):"Unavailable"),el("td",serviceState.analysis?(m.vacant??"—"):"Unavailable"),el("td",serviceState.analysis?(m.coveredByOpenRequisitions??0):"Unavailable"),el("td",serviceState.analysis?(m.uncoveredGap??0):"Unavailable"),el("td",serviceState.analysis?(m.overCapacity??0):"Unavailable"));
 const action=el("td"),wrap=el("div","","actions");
 if(p.status==="active"&&(m.uncoveredGap||0)>0){const b=el("button","Suggest Careers draft");b.type="button";b.addEventListener("click",()=>suggest(p,b));wrap.append(b);}
 else wrap.append(el("span",p.status==="active"?"No uncovered gap":"Position archived","pill"));
 action.append(wrap);tr.append(action);rows.append(tr);
 }
 if(!visible.length){const emptyRow=el("tr");const emptyCell=el("td",positions.length?"No positions match the current search or status filter.":serviceState.positions?"No approved positions are available in your permitted department scope.":"Position records are unavailable.","empty");emptyCell.colSpan=9;emptyRow.append(emptyCell);rows.append(emptyRow);}
 const departmentBody=$("department-rows");departmentBody.replaceChildren();if(!serviceState.positions||!serviceState.analysis){const tr=el("tr"),td=el("td","Department totals are unavailable until positions and staffing analysis are both available.","empty");td.colSpan=8;tr.append(td);departmentBody.append(tr);}else{const departmentRows=departmentWorkforceRows(positions,analysis);for(const d of departmentRows){const tr=el("tr");tr.append(el("td",departmentName(d.departmentId)),el("td",d.positions),el("td",d.approved),el("td",d.occupied),el("td",d.vacant),el("td",d.covered),el("td",d.uncovered),el("td",d.overCapacity));departmentBody.append(tr);}if(!departmentRows.length){const tr=el("tr"),td=el("td","No department workforce totals are available in your permitted scope.","empty");td.colSpan=8;tr.append(td);departmentBody.append(tr);}}
 const handoff=$("handoff");handoff.replaceChildren();const eligible=positions.filter(p=>p.status==="active"&&(metrics.get(p.id)?.uncoveredGap||0)>0);
 if(!serviceState.analysis)handoff.append(el("p","Staffing analysis is unavailable. Careers handoff is disabled until the analysis service recovers."));else if(!eligible.length)handoff.append(el("p","There are currently no active positions with uncovered approved vacancies."));
 else for(const p of eligible){const line=el("p");line.append(el("b",p.title+" ("+p.code+")"),el("span"," · "+departmentName(p.departmentId)+" · "+metrics.get(p.id).uncoveredGap+" uncovered seat(s)"));handoff.append(line);}
 const report=$("reports-to");const chosen=report.value;report.replaceChildren(option("","No reporting position"));for(const p of positions.filter(x=>x.status==="active"))report.append(option(p.id,p.title+" ("+p.code+")"));if(chosen)report.value=chosen;
}
async function refresh(){
 const results=await Promise.allSettled([api.request("/v1/hr/departments"),api.request("/v1/hr/workforce/positions?includeArchived=true"),api.request("/v1/hr/workforce/analysis")]);
 const [d,p,a]=results;
 serviceState={departments:d.status==="fulfilled"&&Array.isArray(d.value?.data?.departments),positions:p.status==="fulfilled"&&Array.isArray(p.value?.data?.positions),analysis:a.status==="fulfilled"&&Array.isArray(a.value?.data?.positions)};
 departments=serviceState.departments?d.value.data.departments:[];positions=serviceState.positions?p.value.data.positions:[];analysis=serviceState.analysis?a.value.data.positions:[];
 const select=$("department"),chosen=select.value;select.replaceChildren(option("","Select department"));for(const dep of departments.filter(x=>x.status==="active"))select.append(option(dep.id,dep.name+" ("+dep.code+")"));if(chosen)select.value=chosen;
 const form=$("position-form"),submit=form.querySelector("button[type=submit]");submit.disabled=!serviceState.departments;
 render();
 const issues=[];if(!serviceState.departments)issues.push("department catalogue unavailable; position creation disabled");if(!serviceState.positions)issues.push("position records unavailable");if(!serviceState.analysis)issues.push("staffing analysis unavailable; Careers handoff disabled");
 if(issues.length)throw new Error("Partial workforce data: "+issues.join("; ")+".");
}
async function suggest(position,button){const reason=window.prompt("Explain why this approved vacancy should be sent to Careers as a draft.");if(!reason?.trim())return;button.disabled=true;try{await api.request("/v1/hr/workforce/positions/"+encodeURIComponent(position.id)+"/requisition-suggestion",{method:"POST",body:{reason:reason.trim()}});await refresh();notice("Careers requisition draft created or already linked. It still requires the separate HR approval and Careers publication workflow.");}catch(e){notice(e.message||"Could not create the Careers draft.",true);}finally{button.disabled=false;}}
$("position-form").addEventListener("submit",async event=>{event.preventDefault();const button=event.currentTarget.querySelector("button[type=submit]");button.disabled=true;try{const position={code:$("code").value.trim(),title:$("title").value.trim(),departmentId:$("department").value,employmentType:$("employment-type").value,approvedHeadcount:Number($("headcount").value),reportsToPositionId:$("reports-to").value||null};await api.request("/v1/hr/workforce/positions",{method:"POST",body:{position,reason:$("position-reason").value.trim()}});event.currentTarget.reset();$("headcount").value="1";await refresh();notice("Approved position created and audit event recorded.");}catch(e){notice(e.message||"Position could not be created.",true);}finally{button.disabled=false;}});
$("refresh").addEventListener("click",()=>refresh().then(()=>notice("Workforce records refreshed from the HR service.")).catch(e=>notice(e.message||"Refresh failed.",true)));
["position-search","position-status"].forEach(id=>$(id).addEventListener(id==="position-search"?"input":"change",render));
async function start(){try{if(typeof window.barkalmoAuth?.getAccessToken!=="function")throw new Error("Secure sign-in is not connected. Sign in to your Barkalmo account first.");const token=await window.barkalmoAuth.getAccessToken();if(!token)throw new Error("Sign in is required to view workforce information.");await refresh();$("connection").textContent="Authenticated HR service";notice("Live workforce data loaded. Your department scope and permissions are enforced by the server.");}catch(e){$("connection").textContent=e.status===401?"Sign in required":"Access / service unavailable";notice(e.message||"The workforce service is unavailable or your account lacks HR permissions. No sample data is shown.",true);render();}}
start();