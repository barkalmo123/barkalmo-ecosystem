import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
const $=id=>document.getElementById(id);
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
let departments=[];
function note(s,error=false){$("notice").textContent=s;$("notice").classList.toggle("error",error);}
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;}
function render(){
 const root=$("rows");root.replaceChildren();
 for(const d of departments){
  const tr=document.createElement("tr"),name=el("td"),strong=el("b",d.name),sub=el("small",d.id);name.append(strong,document.createElement("br"),sub);
  const code=el("td",d.code),description=el("td",d.description||"—"),status=el("td"),pill=el("span",d.status,"pill "+(d.status==="archived"?"archived":"")),version=el("td",d.version),actions=el("td");
  status.append(pill);const group=el("div",undefined,"actions");
  if(d.status==="active"){
   const edit=el("button","Edit","secondary"),archive=el("button","Archive");
   edit.addEventListener("click",async()=>{const nextName=prompt("Department name",d.name);if(nextName===null)return;const nextDescription=prompt("Description",d.description||"");if(nextDescription===null)return;const reason=prompt("Reason for this change");if(!reason)return;try{await api.request("/v1/hr/departments/"+encodeURIComponent(d.id),{method:"PATCH",body:{patch:{name:nextName,description:nextDescription},reason,expectedVersion:d.version}});await refresh();note("Department updated and audit event recorded.");}catch(e){note(e.message||"Department update failed.",true);}});
   archive.addEventListener("click",async()=>{const reason=prompt("Reason for archiving this department");if(!reason)return;if(!confirm("Archive "+d.name+"? Existing employee history will be retained."))return;try{await api.request("/v1/hr/departments/"+encodeURIComponent(d.id)+"/archive",{method:"DELETE",body:{reason,expectedVersion:d.version}});await refresh();note("Department archived; its history is retained.");}catch(e){note(e.message||"Department archive failed.",true);}});
   group.append(edit,archive);
  }
  actions.append(group);tr.append(name,code,description,status,version,actions);root.append(tr);
 }
 if(!departments.length){const tr=el("tr"),td=el("td","No departments have been created.");td.colSpan=6;td.className="empty";tr.append(td);root.append(tr);}
}
async function refresh(){const r=await api.request("/v1/hr/departments");departments=r?.data?.departments||[];render();}
$("create").addEventListener("submit",async e=>{e.preventDefault();const b=e.currentTarget.querySelector("button");b.disabled=true;try{await api.request("/v1/hr/departments",{method:"POST",body:{department:{name:$("name").value,code:$("code").value,description:$("description").value},reason:$("reason").value}});e.currentTarget.reset();await refresh();note("Department created and audit event recorded.");}catch(err){note(err.message||"Department creation failed.",true);}finally{b.disabled=false;}});
$("refresh").addEventListener("click",()=>refresh().then(()=>note("Department records refreshed.")).catch(e=>note(e.message,true)));
(async()=>{try{if(!await window.barkalmoAuth?.getAccessToken?.())throw new Error("Sign in is required to view HR departments.");await refresh();$("connection").textContent="Authenticated HR API";note("Live department records loaded.");}catch(e){$("connection").textContent="Not connected";note(e.message||"HR service unavailable. No sample departments are shown.",true);$("rows").replaceChildren();const tr=el("tr"),td=el("td",e.message||"HR service unavailable.");td.colSpan=6;td.className="empty";tr.append(td);$("rows").append(tr);}})();
