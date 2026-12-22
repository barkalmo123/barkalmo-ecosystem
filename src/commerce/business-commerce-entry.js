import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
const $=id=>document.getElementById(id);
const defaultApiBase=window.location.hostname==="barkalmo-ecosystem-preview.onrender.com"?"https://barkalmo-ecosystem-api.onrender.com":window.location.origin;
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||defaultApiBase,getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
const signInUrl="/account.html?mode=signin&returnTo="+encodeURIComponent("/digital/business-commerce/");
function status(message){const node=$("workspaceStatus");if(node)node.textContent=message;}
function showApplicant(message){$("merchantWorkspace").hidden=true;$("merchantApply").hidden=false;status(message);}
async function start(){
 const account=$("accountLink"),token=await window.barkalmoAuth?.getAccessToken?.();
 if(!token){account.href=signInUrl;account.textContent="Sign in";showApplicant("Browse the marketplace without signing in. Sign in to check merchant access or apply to become a merchant.");return;}
 account.href="/account.html";account.textContent="My Barkalmo account";status("Checking merchant permissions…");
 try{
  // Server-authorized merchant endpoint is the source of truth; client metadata is not trusted.
  const response=await api.request("/v1/merchant/stores"),stores=response.data?.items||[];
  if(stores.length){$("merchantWorkspace").hidden=false;$("merchantApply").hidden=true;status(stores.some(x=>["review","draft"].includes(x.status))?"Your merchant workspace is available. Some storefronts may still be awaiting publication review.":"Your merchant workspace is ready. Customer shopping and merchant management share this module.");}
  else showApplicant("Your account has no assigned merchant storefront yet. You can apply to become a merchant.");
 }catch(error){
  if(error?.status===401){account.href=signInUrl;account.textContent="Sign in";showApplicant("Your session has expired. Sign in again to check merchant workspace access.");}
  else if(error?.status===403||error?.status===404)showApplicant("Your account does not currently have merchant workspace access. You can apply to become a merchant.");
  else{const node=$("workspaceStatus"),retry=document.createElement("button");retry.type="button";retry.className="action";retry.textContent="Retry access check";retry.addEventListener("click",start);node.replaceChildren(document.createTextNode("Merchant access could not be verified. No permissions have been changed. "),retry);}
 }
}
start();
