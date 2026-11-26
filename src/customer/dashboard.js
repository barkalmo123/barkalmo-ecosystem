import "../auth/supabase-browser.js";
const $=id=>document.getElementById(id);
const API=import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com";
const showError=message=>{$("access-state").textContent="Access check unavailable";$("access-state").style.background="#fff0f0";$("access-state").style.color="#9c3e3e";$("notice").classList.add("error");$("notice").textContent=message;};
$("signout").addEventListener("click",async()=>{await window.barkalmoAuth?.signOut?.();location.replace("/account.html");});
(async()=>{
 try{
  if(!window.barkalmoAuth?.isConfigured)throw new Error("Secure sign-in is not configured. Contact the platform administrator.");
  const token=await window.barkalmoAuth.getAccessToken();
  if(!token){location.replace("/account.html?mode=signin&returnTo=%2Fcustomer-dashboard.html");return;}
  const [userResult,response]=await Promise.all([
   window.barkalmoAuth.getUser(),
   fetch(API+"/v1/workspace/home",{headers:{authorization:"Bearer "+token,accept:"application/json"},cache:"no-store"})
  ]);
  if(userResult.error||!userResult.data?.user)throw new Error("Your account session could not be verified. Please sign in again.");
  if(response.status===401){await window.barkalmoAuth.signOut();location.replace("/account.html?mode=signin&returnTo=%2Fcustomer-dashboard.html");return;}
  if(!response.ok)throw new Error("Barkalmo could not verify your workspace permissions right now.");
  const payload=await response.json(),data=payload?.data;
  if(!Array.isArray(data?.workspaces)||!data.workspaces.some(w=>w.id==="customer")){location.replace("/workspace.html");return;}
  const user=userResult.data.user,meta=user.user_metadata||{};
  $("display-name").textContent=typeof meta.display_name==="string"&&meta.display_name.trim()?meta.display_name.trim():user.email?.split("@")[0]||"Barkalmo customer";
  $("email").textContent=user.email||"Verified account";
  $("account-category").textContent=meta.account_type==="business-client"?"Business client category":"Customer category";
  $("access-state").textContent="Customer access verified";
  $("workspace-state").textContent="Customer workspace ready";
  $("workspace-detail").textContent=data.roles.map(r=>r.name).filter(Boolean).join(" · ")||"Customer";
 }catch(error){showError(error.message||"Could not load your customer workspace.");}
})();