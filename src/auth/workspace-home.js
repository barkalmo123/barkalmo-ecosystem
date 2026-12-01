import "./supabase-browser.js";
import {createApiClient} from "../api/client.js";
const status=document.getElementById("status"),grid=document.getElementById("workspaces");
const apiClient=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
const setStatus=(message,error=false)=>{status.textContent=message;status.className="status"+(error?" error":"");};
const safeHref=value=>typeof value==="string"&&value.startsWith("/")&&!value.startsWith("//")&&!value.includes("\\")?value:null;
document.getElementById("signout").addEventListener("click",async()=>{await window.barkalmoAuth?.signOut?.();location.replace("/account.html");});
(async()=>{
 if(!window.barkalmoAuth?.isConfigured){setStatus("Authentication is not configured. Please contact the platform administrator.",true);return;}
 try{
  const token=await window.barkalmoAuth.getAccessToken();
  if(!token){location.replace("/account.html?mode=signin&returnTo=%2Fworkspace.html");return;}
  // The portal and API are separate Render services. Always send workspace
  // requests to the central API origin, never to the static-site origin.
  const payload=await apiClient.request("/v1/workspace/home",{headers:{"Cache-Control":"no-store"}});
  const data=payload?.data;
  if(!data||!Array.isArray(data.workspaces)||!Array.isArray(data.roles))throw new Error("The workspace response was incomplete.");
  const superAdmin=data.roles.some(role=>role?.key==="super-admin");
  if(superAdmin){
   const adminWorkspace=data.workspaces.find(item=>item.id==="admin"&&safeHref(item.href));
   const target=safeHref(adminWorkspace?.href)||"/admin-dashboard.html";
   location.replace(target);return;
  }
  if(data.landingHref){const target=safeHref(data.landingHref);if(target){location.replace(target);return;}}
  grid.replaceChildren();
  if(!data.workspaces.length){setStatus("Your account is signed in, but no approved role-specific workspace has been assigned. Ask an authorized Barkalmo administrator to review your onboarding. No administrator access has been granted.");return;}
  const roleNames=data.roles.map(role=>role.name).filter(Boolean);
  setStatus(roleNames.length?"Verified account roles: "+roleNames.join(", ")+". Choose an authorized workspace below.":"Your authorized workspaces are ready.");
  for(const item of data.workspaces){
   const href=safeHref(item.href);
   const card=document.createElement("article");card.className="card";
   const tag=document.createElement("div");tag.className="tag";tag.textContent=(item.group||"Workspace")+" · "+(item.status==="preview"?"PREVIEW":item.status==="verification_pending"?"VERIFY INTEGRATION":"SETUP PENDING");
   const title=document.createElement("h2");title.textContent=item.label||"Workspace";
   const description=document.createElement("p");description.textContent=item.description||"Workspace access is assigned by Barkalmo.";
   card.append(tag,title,description);
   if(href){const link=document.createElement("a");link.href=href;link.textContent="Open workspace →";card.append(link);}
   else{const pending=document.createElement("div");pending.className="tag";pending.textContent="Dashboard integration pending";card.append(pending);}
   grid.append(card);
  }
 }catch(error){if(error?.status===401||error?.code==="AUTHENTICATION_REQUIRED"){await window.barkalmoAuth.signOut();location.replace("/account.html?mode=signin&returnTo=%2Fworkspace.html");return;}setStatus(error.message||"Workspace access could not be loaded.",true);}
})();
