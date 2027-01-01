import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";

const $=id=>document.getElementById(id);
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
let departments=[];
let includeArchived=false;
const node=(tag,value,className)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);if(className)n.className=className;return n;};
function status(message,isError=false){$("notice").textContent=message;$("notice").classList.toggle("error",isError);}
function render(){
 const active=departments.filter(d=>d.status==="active");
 const archived=departments.filter(d=>d.status!=="active");
 $("total-count").textContent=String(departments.length);
 $("active-count").textContent=String(active.length);
 $("archived-count").textContent=String(archived.length);
 $("head-count").textContent="Not available";
 const query=$("search").value.trim().toLowerCase();
 const rows=$("rows");rows.replaceChildren();
 const visible=departments.filter(d=>[d.name,d.code,d.description,d.status].some(v=>String(v||"").toLowerCase().includes(query)));
 for(const d of visible){
  const tr=document.createElement("tr");
  const name=node("td"),strong=node("strong",d.name),id=node("small",d.id);name.append(strong,document.createElement("br"),id);
  tr.append(name,node("td",d.code),node("td",d.description||"—"),node("td",d.status,"status "+(d.status==="active"?"active":"archived")),node("td",d.version));
  rows.append(tr);
 }
 if(!visible.length){const tr=document.createElement("tr"),td=node("td",query?"No matching departments.":"No department records have been returned by the HR service.");td.colSpan=5;td.className="empty";tr.append(td);rows.append(tr);}
 $("record-note").textContent=includeArchived?"Showing active and archived HR department records.":"Showing active HR department records. Archived records are hidden.";
}
async function refresh(){
 const result=await api.request("/v1/hr/departments?includeArchived="+String(includeArchived));
 departments=result?.data?.departments||[];
 if(!Array.isArray(departments))throw new Error("The HR service returned an invalid department list.");
 render();
}
$("refresh").addEventListener("click",async()=>{const b=$("refresh");b.disabled=true;try{await refresh();status("Live HR department records refreshed.");}catch(e){status(e.message||"HR department service unavailable.",true);}finally{b.disabled=false;}});
$("search").addEventListener("input",render);
$("include-archived").addEventListener("change",async e=>{includeArchived=e.currentTarget.checked;try{await refresh();status("Department records updated.");}catch(err){status(err.message||"Unable to load department records.",true);}});
(async()=>{
 try{
  const token=await window.barkalmoAuth?.getAccessToken?.();
  if(!token)throw new Error("Sign in with an account permitted to read HR departments.");
  await refresh();
  $("connection").textContent="Connected · HR API";
  status("Live department records loaded. No sample organization data is displayed.");
 }catch(e){
  $("connection").textContent="Not connected";
  departments=[];render();
  status(e.message||"HR department service unavailable. No sample data is shown.",true);
 }
})();
