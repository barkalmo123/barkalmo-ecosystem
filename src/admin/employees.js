import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
import {mountBarkalmoSignOut} from "../auth/signout.js";
mountBarkalmoSignOut();
const $=id=>document.getElementById(id);
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
let employees=[],departments=[],positions=[];
let catalogAvailability={departments:false,positions:false};
let employeeDirectoryAvailable=false;
const transitions={onboarding:["active"],active:["on_leave"],on_leave:["active"],resigned:[],terminated:[],retired:[]};
function node(tag,text,className){const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(className)n.className=className;return n;}
function option(value,label){const o=document.createElement("option");o.value=value;o.textContent=label;return o;}
function message(text,error=false){$("notice").textContent=text;$("notice").classList.toggle("error",error);}
function updateKpis(){if(!employeeDirectoryAvailable){for(const id of ["total","active","onboarding","coverage"])$(id).textContent="Unavailable";return;}const total=employees.length,active=employees.filter(x=>x.status==="active").length,onboarding=employees.filter(x=>x.status==="onboarding").length,withManager=employees.filter(x=>x.managerEmployeeId).length;$("total").textContent=total;$("active").textContent=active;$("onboarding").textContent=onboarding;$("coverage").textContent=total?Math.round(withManager/total*100)+"%":"—";}
function fillDepartmentSelect(select,selected=""){select.replaceChildren(option("","Select department"));for(const d of departments.filter(x=>x.status==="active"))select.append(option(d.id,d.name+" ("+d.code+")"));if(selected)select.value=selected;}
function fillPositionSelect(select,departmentId,selected=""){select.replaceChildren(option("","Choose an approved job title"));const matches=positions.filter(p=>p.status==="active"&&p.departmentId===departmentId);for(const p of matches)select.append(option(p.id,p.title+" ("+p.code+")"));if(selected)select.value=selected;select.disabled=!departmentId||!matches.length;}
function render(){
 updateKpis();const q=$("q").value.trim().toLowerCase(),dept=$("dept").value,status=$("status").value;
 const rows=$("rows");rows.replaceChildren();
 const filtered=employees.filter(e=>(!q||[e.displayName,e.jobTitle,e.employeeNumber,e.departmentId].some(v=>String(v||"").toLowerCase().includes(q)))&&(dept==="all"||e.departmentId===dept)&&(status==="all"||e.status===status));
 for(const e of filtered){
  const tr=document.createElement("tr"),name=node("td"),strong=node("b",e.displayName),small=node("small",e.employeeNumber||e.id);name.append(strong,document.createElement("br"),small);
  const role=node("td",e.jobTitle),publicRoleCell=node("td"),publicRoleForm=node("form",undefined,"inline-form"),publicRoleSelect=node("select"),publicRoleReason=node("input"),publicRoleSave=node("button","Save About Us role");
  publicRoleSelect.append(option("","Not assigned"));for(const [value,label] of [["department_head","Departmental head"],["customer_care","Customer care"],["system_troubleshooter","System troubleshooter"]])publicRoleSelect.append(option(value,label));publicRoleSelect.value=e.publicTeamRoleKey||"";
  publicRoleReason.placeholder="Reason for assignment";publicRoleReason.required=true;publicRoleSave.type="submit";publicRoleForm.append(publicRoleSelect,publicRoleReason,publicRoleSave);
  publicRoleForm.addEventListener("submit",async ev=>{ev.preventDefault();publicRoleSave.disabled=true;try{await api.request("/v1/admin/company/team/employees/"+encodeURIComponent(e.id)+"/role",{method:"PATCH",body:{roleKey:publicRoleSelect.value||null,reason:publicRoleReason.value,expectedVersion:e.version}});await refresh();message("About Us leadership assignment updated. The public team directory synchronizes automatically for active employees.");}catch(err){message(err.message||"Only the Superadmin can assign About Us roles.",true);}finally{publicRoleSave.disabled=false;}});
  publicRoleCell.append(publicRoleForm);
  const department=node("td",departments.find(d=>d.id===e.departmentId)?.name||e.departmentId),type=node("td",e.employmentType.replaceAll("_"," ")),manager=employees.find(x=>x.id===e.managerEmployeeId),reportsTo=node("td",manager?.displayName||"Not assigned"),state=node("td"),pill=node("span",e.status.replaceAll("_"," "),"pill "+(e.status==="active"?"active":e.status==="onboarding"?"onboarding":"leave"));state.append(pill);
  const version=node("td",e.version),actions=node("td");
  const actionWrap=node("div",undefined,"row-actions");
  const statusForm=node("form",undefined,"inline-form"),next=node("select"),date=node("input"),reason=node("input"),save=node("button","Update status");
  next.append(option("","Change status"));for(const value of transitions[e.status]||[])next.append(option(value,value.replaceAll("_"," ")));
  date.type="date";date.required=true;reason.placeholder="Reason for change";reason.required=true;save.type="submit";
  statusForm.append(next,date,reason,save);
  statusForm.addEventListener("submit",async ev=>{ev.preventDefault();if(!next.value)return;save.disabled=true;try{await api.request("/v1/hr/employees/"+encodeURIComponent(e.id)+"/employment-status",{method:"PATCH",body:{status:next.value,effectiveAt:date.value,reason:reason.value,expectedVersion:e.version}});await refresh();message("Employment status updated and audit recorded.");}catch(err){message(err.message||"Could not update employment status.",true);}finally{save.disabled=false;}});
  const transferForm=node("form",undefined,"inline-form"),target=node("select"),targetPosition=node("select"),targetManager=node("select"),transferReason=node("input"),move=node("button","Transfer employee");
  fillDepartmentSelect(target);target.value=e.departmentId;fillPositionSelect(targetPosition,e.departmentId,e.positionId||"");
  const fillManagers=()=>{targetManager.replaceChildren(option("","No reporting manager"));for(const candidate of employees.filter(x=>x.id!==e.id&&x.status==="active"&&x.departmentId===target.value))targetManager.append(option(candidate.id,candidate.displayName+" · "+candidate.jobTitle));if(e.managerEmployeeId&&employees.some(x=>x.id===e.managerEmployeeId&&x.departmentId===target.value))targetManager.value=e.managerEmployeeId;};
  fillManagers();target.addEventListener("change",()=>{fillPositionSelect(targetPosition,target.value);fillManagers();});
  transferReason.placeholder="Reason for transfer";transferReason.required=true;move.type="submit";
  move.disabled=!catalogAvailability.departments||!catalogAvailability.positions;\n  transferForm.append(target,targetPosition,targetManager,transferReason,move);
  transferForm.addEventListener("submit",async ev=>{ev.preventDefault();if(!target.value||!targetPosition.value)return;move.disabled=true;try{await api.request("/v1/hr/employees/"+encodeURIComponent(e.id)+"/department",{method:"PATCH",body:{departmentId:target.value,positionId:targetPosition.value,managerEmployeeId:targetManager.value||null,reason:transferReason.value,expectedVersion:e.version}});await refresh();message("Department, approved position and reporting manager updated with an audit record.");}catch(err){message(err.message||"Could not transfer employee.",true);}finally{move.disabled=false;}});
  const accountStatus=node("p",e.accountId?"Login account linked":"No login account linked","muted");
  if(!e.accountId){
   const linkForm=node("form",undefined,"inline-form"),email=node("input"),find=node("button","Find account"),accountSelect=node("select"),linkReason=node("input"),linkButton=node("button","Link employee account");
   email.type="email";email.required=true;email.placeholder="Existing account email";find.type="button";accountSelect.append(option("","Select verified account"));accountSelect.disabled=true;linkReason.required=true;linkReason.placeholder="Reason for linking";linkButton.type="submit";linkButton.disabled=true;
   find.addEventListener("click",async()=>{find.disabled=true;try{const result=await api.request("/v1/admin/accounts?q="+encodeURIComponent(email.value.trim())+"&limit=50");const requestedEmail=email.value.trim().toLowerCase();const matches=(result?.data?.accounts||[]).filter(a=>a.status==="active"&&a.verifiedAt&&String(a.email||"").trim().toLowerCase()===requestedEmail);accountSelect.replaceChildren(option("","Select verified account"));for(const a of matches)accountSelect.append(option(a.id,(a.displayName||"Account")+" · "+a.email));accountSelect.disabled=!matches.length;linkButton.disabled=!matches.length;message(matches.length?"Verified accounts found. Select the correct employee account.":"No active, verified account matched. Ask the employee to register and verify their email first.",!matches.length);}catch(err){message(err.message||"Account search is not permitted for this administrator.",true);}finally{find.disabled=false;}});
   accountSelect.addEventListener("change",()=>{linkButton.disabled=!accountSelect.value;});
   linkForm.addEventListener("submit",async ev=>{ev.preventDefault();if(!accountSelect.value)return;linkButton.disabled=true;try{await api.request("/v1/hr/employees/"+encodeURIComponent(e.id)+"/account-link",{method:"POST",body:{accountId:accountSelect.value,reason:linkReason.value,expectedVersion:e.version}});await refresh();message("Employee account linked. The employee can sign in with their existing Barkalmo account.");}catch(err){message(err.code==="ACCOUNT_NOT_ELIGIBLE"?"This account does not yet have the Employee role. Open Account Administration, invite the Employee role, have the person accept it, then retry linking.":err.message||"Account linking failed. Refresh the employee record and try again.",true);}finally{linkButton.disabled=false;}});
   linkForm.append(email,find,accountSelect,linkReason,linkButton);actionWrap.append(accountStatus,linkForm);
  }else actionWrap.append(accountStatus);
  actionWrap.append(statusForm,transferForm);actions.append(actionWrap);tr.append(name,role,publicRoleCell,department,type,reportsTo,state,version,actions);rows.append(tr);
 }
 if(!filtered.length){const tr=node("tr"),td=node("td",employees.length?"No matching employees.":"No employee records have been created yet.");td.colSpan=9;tr.append(td);rows.append(tr);}
 const tree=$("tree");tree.replaceChildren();for(const e of employees){const card=node("article",undefined,"person"),manager=employees.find(x=>x.id===e.managerEmployeeId);card.append(node("b",e.displayName),node("span",e.jobTitle),node("p",(departments.find(d=>d.id===e.departmentId)?.name||e.departmentId)+" · reports to "+(manager?.displayName||"Not assigned"),"muted"));tree.append(card);}if(!employees.length)tree.append(node("p","No reporting relationships are available yet.","muted"));
}
async function refresh(){
 const results=await Promise.allSettled([api.request("/v1/hr/employees?limit=100"),api.request("/v1/hr/departments"),api.request("/v1/hr/workforce/positions")]);
 const [employeeResult,departmentResult,positionResult]=results;
 employeeDirectoryAvailable=employeeResult.status==="fulfilled"&&Array.isArray(employeeResult.value?.data?.employees);
 catalogAvailability={departments:departmentResult.status==="fulfilled"&&Array.isArray(departmentResult.value?.data?.departments),positions:positionResult.status==="fulfilled"&&Array.isArray(positionResult.value?.data?.positions)};
 if(!employeeDirectoryAvailable){employees=[];updateKpis();throw employeeResult.status==="rejected"?employeeResult.reason:new Error("Employee records are unavailable or the HR response is invalid.");}
 employees=employeeResult.value.data.employees;
 departments=catalogAvailability.departments?departmentResult.value.data.departments:[];
 positions=catalogAvailability.positions?positionResult.value.data.positions:[];
 const filter=$("dept");const selected=filter.value;filter.replaceChildren(option("all","All departments"));for(const d of departments)filter.append(option(d.id,d.name));filter.value=departments.some(d=>d.id===selected)?selected:"all";filter.disabled=!catalogAvailability.departments;
 fillDepartmentSelect($("new-department"));fillPositionSelect($("new-position"),$("new-department").value);
 const createButton=$("create-employee").querySelector("button[type=submit]");if(createButton)createButton.disabled=!catalogAvailability.departments||!catalogAvailability.positions;
 render();
 if(!catalogAvailability.departments||!catalogAvailability.positions)message("Employee directory loaded (up to 100 records). "+(!catalogAvailability.departments?"Department catalogue unavailable. ":"")+(!catalogAvailability.positions?"Approved-position catalogue unavailable. ":"")+"Creation and transfers are restricted until catalogues recover.",true);
}
async function start(){
 $("connection").textContent="Connecting securely…";
 try{
  if(typeof window.barkalmoAuth?.getAccessToken!=="function")throw new Error("Secure sign-in is not connected. Sign in to your Barkalmo account first.");
  const token=await window.barkalmoAuth.getAccessToken();if(!token)throw new Error("Sign in is required to view employee records.");
  await refresh();$("connection").textContent="Authenticated HR API";message("Live employee records loaded from the HR product database. Restricted fields are not returned by this directory.");
 }catch(err){$("connection").textContent=err.status===401?"Sign in required":"HR service unavailable";message(err.message||"The HR database or product adapter is not connected. No sample records are shown.",true);$("rows").replaceChildren();$("rows").append(node("tr"));const td=node("td",err.message||"HR service unavailable.");td.colSpan=9;$("rows").firstChild.append(td);}
}
$("create-employee").addEventListener("submit",async ev=>{ev.preventDefault();const form=ev.currentTarget,button=form.querySelector("button[type=submit]");button.disabled=true;try{await api.request("/v1/hr/employees",{method:"POST",body:{employee:{displayName:$("new-name").value,jobTitle:positions.find(p=>p.id===$("new-position").value)?.title,positionId:$("new-position").value,departmentId:$("new-department").value,employmentType:$("new-type").value},reason:$("new-reason").value}});form.reset();await refresh();message("Employee record created in HR and audit event recorded.");}catch(err){message(err.message||"Employee record could not be created.",true);}finally{button.disabled=false;}});
$("new-department").addEventListener("change",()=>fillPositionSelect($("new-position"),$("new-department").value));
["q","dept","status"].forEach(id=>$(id).addEventListener(id==="q"?"input":"change",render));
$("refresh").addEventListener("click",()=>refresh().then(()=>message("Employee records refreshed.")).catch(e=>message(e.message,true)));
start();
