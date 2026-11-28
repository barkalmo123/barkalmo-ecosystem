import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
import {mountBarkalmoSignOut} from "../auth/signout.js";
import { getDashboardSnapshot, filterSurfaces, ECOSYSTEM_SURFACES } from "./dashboard-model.js";

mountBarkalmoSignOut();

const $=id=>document.getElementById(id);
const snapshot=getDashboardSnapshot();
const apiClient=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
const labels={foundation:"Foundation",integration:"Integration","integration-pending":"Integration pending",planned:"Planned"};
$("total").textContent=snapshot.total;
$("foundation").textContent=snapshot.counts.foundation??0;
$("integration").textContent=snapshot.counts.integration??0;
$("planned").textContent=(snapshot.counts.planned??0)+(snapshot.counts["integration-pending"]??0);
const domains=[...new Set(ECOSYSTEM_SURFACES.map(x=>x.domain))].sort();
for(const domain of domains){const option=document.createElement("option");option.value=domain;option.textContent=domain;$("domain").append(option);}
function el(tag,className,text){const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=String(text);return node;}
function renderRows(){
 const rows=filterSurfaces({query:$("search").value,domain:$("domain").value,status:$("status").value});
 const body=$("surface-rows");body.replaceChildren();
 for(const item of rows){const tr=document.createElement("tr"),name=el("td"),strong=el("strong","",item.name),small=el("small","",item.domain),state=el("td"),pill=el("span","pill "+item.status,labels[item.status]),detail=el("td","",item.detail);name.append(strong,small);state.append(pill);tr.append(name,state,detail);body.append(tr);}
 if(!rows.length){const tr=document.createElement("tr"),td=el("td","empty","No matching ecosystem areas.");td.colSpan=3;tr.append(td);body.append(tr);}
 $("result-count").textContent=`Showing ${rows.length} of ${snapshot.total} mapped areas`;
}
function renderCounts(){const order=["foundation","integration","integration-pending","planned"],total=snapshot.total,root=$("counts");root.replaceChildren();for(const key of order){const wrap=el("div"),row=el("div","count-row"),name=el("span","",labels[key]),number=el("b","",snapshot.counts[key]??0),bar=el("div","bar"),fill=el("span");fill.style.width=`${total?(snapshot.counts[key]??0)/total*100:0}%`;bar.append(fill);row.append(name,number);wrap.append(row,bar);root.append(wrap);}}
function renderLive(data){
 const root=$("live-sections");root.replaceChildren();
 const sections=data?.sections??{};
 const titles={ecosystem:"Ecosystem",people:"People & HR",careers:"Careers",finance:"Company finance",operations:"Operations"};
 for(const [key,value] of Object.entries(sections)){
  const card=el("article","card"),status=el("span","pill "+(value.status==="healthy"?"integration":value.status==="degraded"?"integration-pending":"planned"),String(value.status||"unavailable").toUpperCase());
  const title=el("div","kpi-label",titles[key]||key),countList=el("div","");card.append(status,title);
  const counts=value.counts||{},entries=Object.entries(counts);
  if(entries.length){for(const [label,n] of entries){const line=el("div","count-row");line.append(el("span","",label.replace(/[A-Z]/g,m=>" "+m.toLowerCase())),el("b","",n));countList.append(line);}}
  else countList.append(el("div","kpi-foot",value.message||"No operational counts supplied."));
  if(value.updatedAt)countList.append(el("div","kpi-foot","Updated "+new Date(value.updatedAt).toLocaleString()));
  card.append(countList);root.append(card);
 }
 if(!root.children.length)root.append(el("div","card","No operational sections returned."));
 $("live-updated").textContent=data?.generatedAt?"Snapshot generated "+new Date(data.generatedAt).toLocaleString():"Operational snapshot received.";
}
async function refreshWorkspace(){
 const root=$("role-nav");
 root.replaceChildren(el("div","side-label","Loading permissions from your secure session…"));
 try{
  const tokenProvider=window.barkalmoAuth?.getAccessToken;
  if(typeof tokenProvider!=="function")throw new Error("Secure sign-in is not connected.");
  const accessToken=await tokenProvider();
  if(accessToken){const signIn=document.getElementById("sign-in-link");if(signIn)signIn.hidden=true;}
  if(typeof accessToken!=="string"||!accessToken)throw new Error("Sign in to load your workspace.");
  const payload=await apiClient.request("/v1/admin/workspace/bootstrap");
  const groups=payload?.data?.navigation;
  if(!Array.isArray(groups))throw new Error("The server returned an invalid workspace configuration.");
  root.replaceChildren();
  const workspaceCards=$("authorized-workspace-groups");
  workspaceCards?.replaceChildren();
  let visibleCount=0;
  const directory=payload?.data?.administratorDirectory;
  const hasAdminDirectory=Array.isArray(directory)&&directory.length>0;
  if(hasAdminDirectory){
   const groups=new Map();
   for(const item of directory){
    if(typeof item.label!=="string"||typeof item.href!=="string"||!item.href.startsWith("/"))continue;
    const groupName=String(item.group||"Administration");
    if(!groups.has(groupName))groups.set(groupName,el("section","group"));
    const group=groups.get(groupName);
    if(item.accessible){
     const card=el("a","");card.href=item.href;card.append(el("b","",item.label),el("small","",String(item.status||"verification_pending").replaceAll("_"," ")));if(item.sensitive)card.dataset.sensitive="true";group.append(card);
    }else{
     const card=el("div","directory-locked");card.setAttribute("aria-disabled","true");card.append(el("b","",item.label),el("small","","Access not assigned · "+String(item.status||"verification_pending").replaceAll("_"," ")));group.append(card);
    }
    visibleCount++;
   }
   for(const [groupName,group] of groups){group.prepend(el("h3","",groupName));workspaceCards?.append(group);}
  }
  for(const group of groups){
   const section=el("section","group"),heading=el("h3","",group.label||"Modules");section.append(heading);
   const cardGroup=el("section","group"),cardHeading=el("h3","",group.label||"Modules");cardGroup.append(cardHeading);
   for(const item of Array.isArray(group.items)?group.items:[]){
    if(typeof item.label!=="string"||typeof item.href!=="string"||!item.href.startsWith("/"))continue;
    const link=el("a","",item.sensitive?item.label+" · restricted":item.label);link.href=item.href;if(typeof item.apiBasePath==="string")link.dataset.apiBasePath=item.apiBasePath;if(Array.isArray(item.routeIds))link.dataset.gatewayRouteIds=item.routeIds.join(",");if(item.sensitive)link.dataset.sensitive="true";link.title=item.sensitive?"Restricted capability: compensation amounts are not visible to ordinary employees.":"Open authorized module workspace.";section.append(link);
    const card=el("a","");card.href=item.href;card.append(el("b","",item.label),el("small","",String(item.status||"verification_pending").replaceAll("_"," ")));if(item.sensitive)card.dataset.sensitive="true";if(typeof item.apiBasePath==="string")card.dataset.apiBasePath=item.apiBasePath;cardGroup.append(card);visibleCount++;
   }
   if(section.children.length>1)root.append(section);
   if(cardGroup.children.length>1&&!hasAdminDirectory)workspaceCards?.append(cardGroup);
  }
  if(!root.children.length)root.append(el("div","side-label","No modules have been assigned to this account."));
  if(workspaceCards&&!visibleCount)workspaceCards.append(el("div","empty","No administrator workspaces have been assigned to this account."));
 }catch(error){root.replaceChildren(el("div","side-label",error.message||"Workspace permissions could not be loaded."));}
}
async function refreshLive(){
 const status=$("session-status");status.textContent="Checking authenticated session…";
 const root=$("live-sections");root.replaceChildren(el("div","card","Loading live operational snapshot…"));
 try{
  const tokenProvider=window.barkalmoAuth?.getAccessToken;
  if(typeof tokenProvider!=="function")throw new Error("The host application has not connected its secure access-token provider.");
  const accessToken=await tokenProvider();
  if(typeof accessToken!=="string"||!accessToken)throw new Error("Sign in to view operational data.");
  const payload=await apiClient.request("/v1/admin/dashboard/snapshot");
  renderLive(payload.data);status.textContent="Authenticated dashboard";
 }catch(error){
  root.replaceChildren(el("div","card",error.message||"Could not load operational data."));
  $("live-updated").textContent="No live snapshot available.";
  if(error?.status===401)status.textContent="Sign in required";else if(error?.status===403)status.textContent="Access restricted";else status.textContent="Not connected";
 }
}
["search","domain","status"].forEach(id=>$(id).addEventListener(id==="search"?"input":"change",renderRows));
$("refresh-live").addEventListener("click",refreshLive);
$("mobile-menu").addEventListener("click",()=>{const nav=$("role-nav");nav.style.display=nav.style.display==="block"?"none":"block";});
const customerExperience=$("customer-experience");
customerExperience?.addEventListener("click",async()=>{
 customerExperience.disabled=true;customerExperience.textContent="Signing out…";
 try{
  const result=await window.barkalmoAuth?.signOut?.();
  if(result?.error)throw result.error;
  const returnTo=encodeURIComponent("/customer-dashboard.html");
  window.location.replace("/account.html?mode=signin&returnTo="+returnTo);
 }catch(error){
  customerExperience.disabled=false;customerExperience.textContent="Could not switch account";
  customerExperience.title=error?.message||"Sign out failed";
 }
});
renderRows();renderCounts();refreshWorkspace();refreshLive();
