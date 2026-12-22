import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";

const style=document.createElement("style");
style.textContent=`
.business-commerce-nav{position:relative;z-index:20;background:#0b2033;color:#f7fbff;border-bottom:1px solid #315268;font:600 13px/1.4 system-ui,sans-serif}
.business-commerce-nav *{box-sizing:border-box}
.business-commerce-nav .bcn-inner{max-width:1440px;margin:auto;padding:9px 18px;display:flex;align-items:center;gap:9px;flex-wrap:wrap}
.business-commerce-nav .bcn-brand{font-weight:900;color:#fff;text-decoration:none;margin-right:8px;letter-spacing:-.3px}
.business-commerce-nav a{color:#d8e8f2;text-decoration:none;padding:7px 10px;border-radius:7px}
.business-commerce-nav a:hover,.business-commerce-nav a:focus-visible{background:#1b3b53;color:#fff;outline:2px solid #45d6c5;outline-offset:1px}
.business-commerce-nav .bcn-spacer{flex:1}
.business-commerce-nav .bcn-status{font-size:11px;color:#b8cfde;font-weight:500}
@media(max-width:560px){.business-commerce-nav .bcn-inner{gap:4px;padding:8px 10px}.business-commerce-nav .bcn-brand{width:100%;margin:0}.business-commerce-nav .bcn-spacer{display:none}.business-commerce-nav .bcn-status{width:100%}}
`;
document.head.append(style);
const nav=document.createElement("nav");
nav.className="business-commerce-nav";
nav.setAttribute("aria-label","Business Commerce navigation");
const inner=document.createElement("div");inner.className="bcn-inner";
const link=(label,href)=>{const a=document.createElement("a");a.textContent=label;a.href=href;return a;};
inner.append(link("Barkalmo Commerce","/digital/business-commerce/"));
inner.append(link("Marketplace","/business-eshops.html"));
inner.append(link("My orders","/customer-orders.html"));
const merchant=link("Merchant workspace","/merchant-workspace.html");merchant.hidden=true;merchant.setAttribute("data-merchant-link","");inner.append(merchant);
const apply=link("Become a merchant","/merchant-onboarding.html");inner.append(apply);
const spacer=document.createElement("span");spacer.className="bcn-spacer";inner.append(spacer);
const account=link("Sign in","/account.html?mode=signin&returnTo="+encodeURIComponent(location.pathname+location.search));inner.append(account);
const status=document.createElement("span");status.className="bcn-status";status.setAttribute("role","status");status.setAttribute("aria-live","polite");inner.append(status);
nav.append(inner);
document.body.prepend(nav);

const defaultApiBase=location.hostname==="barkalmo-ecosystem-preview.onrender.com"?"https://barkalmo-ecosystem-api.onrender.com":location.origin;
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||defaultApiBase,getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
async function verifyMerchantAccess(){
 const token=await window.barkalmoAuth?.getAccessToken?.();
 if(!token){status.textContent="Customer access is open; sign in to manage a shop.";return;}
 account.textContent="My account";account.href="/account.html";
 status.textContent="Verifying merchant access…";
 try{
  const response=await api.request("/v1/merchant/stores");
  const stores=response.data?.items||[];
  if(stores.length){merchant.hidden=false;apply.hidden=true;status.textContent="Merchant access verified.";}
  else status.textContent="No merchant workspace assigned to this account yet.";
 }catch(error){
  if(error?.status===401){account.textContent="Sign in";account.href="/account.html?mode=signin&returnTo="+encodeURIComponent(location.pathname+location.search);status.textContent="Session expired; sign in to check merchant access.";}
  else if(error?.status===403||error?.status===404)status.textContent="Merchant access is not assigned to this account.";
  else status.textContent="Merchant access check unavailable; retry from Business Commerce home.";
 }
}
verifyMerchantAccess();
