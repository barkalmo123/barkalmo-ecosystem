import "../auth/supabase-browser.js";
const API=import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com";
const $=id=>document.getElementById(id);
const catalogue=$("catalogue"),select=$("serviceId"),notice=$("form-notice"),requests=$("requests");
const statusLabel={received:"Received",triaged:"Under review",awaiting_customer:"Awaiting your response",quoted:"Quote ready",in_progress:"In progress",ready_for_review:"Ready for review",completed:"Completed",cancelled:"Cancelled"};
let services=[];
const showNotice=(message,error=false)=>{notice.textContent=message;notice.className="notice show"+(error?" error":"");};
const escapeText=value=>String(value??"");
function serviceCard(service){
 const card=document.createElement("article");card.className="service";
 const tag=document.createElement("div");tag.className="tag";tag.textContent=service.modes?.includes("remote")&&service.modes?.includes("onsite")?"Remote & onsite":(service.modes||[]).join(" & ");
 const title=document.createElement("h3");title.textContent=service.name;
 const description=document.createElement("p");description.textContent=service.description;
 const foot=document.createElement("div");foot.className="foot";
 const timing=document.createElement("span");timing.textContent=service.turnaround||"Timing confirmed after review";
 const choose=document.createElement("button");choose.type="button";choose.textContent="Request service";choose.addEventListener("click",()=>{select.value=service.id;$("request-form").scrollIntoView({behavior:"smooth",block:"center"});$("summary").focus();});
 foot.append(timing,choose);card.append(tag,title,description,foot);return card;
}
async function loadCatalogue(){
 try{
  const response=await fetch(API+"/api/public/hybrid-cyber/services",{headers:{accept:"application/json"},cache:"no-store"});
  const payload=await response.json();if(!response.ok)throw new Error(payload.error?.message||"Service catalogue is unavailable.");
  services=Array.isArray(payload.data)?payload.data:[];
  catalogue.replaceChildren();select.replaceChildren(new Option("Choose a service",""));
  for(const service of services){catalogue.append(serviceCard(service));select.add(new Option(service.name,service.id));}
  $("catalogue-state").textContent=services.length+" services available";
  if(!services.length)catalogue.innerHTML='<div class="empty">No services are currently listed. Please check back shortly.</div>';
 }catch(error){$("catalogue-state").textContent="Catalogue unavailable";catalogue.innerHTML='<div class="empty">We could not load the service catalogue. Please refresh the page shortly.</div>';}
}
async function accessToken(){if(!window.barkalmoAuth?.isConfigured)return null;return window.barkalmoAuth.getAccessToken();}
async function loadRequests(){
 const token=await accessToken();
 if(!token){$("request-access").textContent="Sign in to view and track your service requests.";requests.innerHTML='<div class="empty">No request list is available until you sign in.</div>';return;}
 try{
  const response=await fetch(API+"/api/hybrid-cyber/requests",{headers:{authorization:"Bearer "+token,accept:"application/json"},cache:"no-store"});
  const payload=await response.json();if(response.status===401){await window.barkalmoAuth.signOut();location.replace("/account.html?mode=signin&returnTo=%2Fservices%2Fhybrid-cyber%2F");return;}
  if(!response.ok)throw new Error(payload.error?.message||"Your requests could not be loaded.");
  const items=Array.isArray(payload.data)?payload.data:[];
  $("request-access").textContent="Your request history is linked to your Barkalmo account.";
  $("account-link").textContent="Open customer workspace";$("account-link").href="/customer-dashboard.html";
  requests.replaceChildren();
  if(!items.length){requests.innerHTML='<div class="empty">You have not submitted a Hybrid Cyber request yet.</div>';return;}
  for(const item of items){
   const card=document.createElement("article");card.className="request";
   const top=document.createElement("div");top.className="request-top";
   const ref=document.createElement("strong");ref.textContent=item.reference;
   const badge=document.createElement("span");badge.className="status";badge.textContent=statusLabel[item.status]||item.status;
   const title=document.createElement("p");title.textContent=(item.serviceName||item.serviceId)+" · "+(item.deliveryMode==="onsite"?"Onsite":"Remote");
   const summary=document.createElement("p");summary.textContent=item.summary;
   const date=document.createElement("p");date.textContent=new Date(item.createdAt).toLocaleString();
   top.append(ref,badge);card.append(top,title,summary,date);requests.append(card);
  }
 }catch(error){requests.innerHTML='<div class="empty"></div>';requests.firstChild.textContent=error.message||"Requests could not be loaded.";}
}
$("request-form").addEventListener("submit",async event=>{
 event.preventDefault();const token=await accessToken();
 if(!token){location.href="/account.html?mode=signin&returnTo=%2Fservices%2Fhybrid-cyber%2F";return;}
 const button=$("submit-request");button.disabled=true;button.textContent="Submitting…";
 try{
  const response=await fetch(API+"/api/hybrid-cyber/requests",{method:"POST",headers:{authorization:"Bearer "+token,"content-type":"application/json",accept:"application/json"},body:JSON.stringify({serviceId:select.value,deliveryMode:$("deliveryMode").value,preferredContact:$("preferredContact").value,contactPhone:$("contactPhone").value.trim()||undefined,preferredTime:$("preferredTime").value.trim()||undefined,summary:$("summary").value.trim(),details:$("details").value.trim()})});
  const payload=await response.json().catch(()=>({}));
  if(response.status===401){await window.barkalmoAuth.signOut();location.href="/account.html?mode=signin&returnTo=%2Fservices%2Fhybrid-cyber%2F";return;}
  if(!response.ok)throw new Error(payload.error?.message||payload.error?.code||"Your request could not be submitted.");
  showNotice("Request "+payload.data.reference+" was submitted. Track its progress in Your requests.");
  $("request-form").reset();await loadRequests();
 }catch(error){showNotice(error.message||"Your request could not be submitted.",true);}
 finally{button.disabled=false;button.textContent="Submit service request";}
});
(async()=>{await loadCatalogue();await loadRequests();})().catch(error=>showNotice(error.message||'The Hybrid Cyber workspace could not be loaded.',true));
