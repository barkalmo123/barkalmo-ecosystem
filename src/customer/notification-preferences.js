import "../auth/supabase-browser.js";
const API=import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com";
const $=id=>document.getElementById(id);
const form=$("notificationPreferencesForm"),status=$("notificationPreferencesStatus");
if(form){
 (async()=>{
  try{
   const token=await window.barkalmoAuth?.getAccessToken?.();if(!token)throw new Error("Please sign in again.");
   const request=async(method="GET",body)=>{const r=await fetch(API+"/v1/customer/notification-preferences",{method,headers:{authorization:"Bearer "+token,accept:"application/json","content-type":"application/json"},body:body?JSON.stringify(body):undefined,cache:"no-store"});const p=await r.json().catch(()=>({}));if(!r.ok)throw new Error(p.error?.message||"Could not load notification preferences.");return p.data;};
   const render=p=>{const v=p.preferences||{};$("marketingEmailEnabled").checked=!!v.marketingEmailEnabled;$("smsEnabled").checked=!!v.smsEnabled;$("whatsappEnabled").checked=!!v.whatsappEnabled;$("notificationPhone").value=v.phoneE164||"";$("transactionalEmailStatus").textContent="Always on — essential order, payment and fulfilment notices";};
   render(await request());
   form.addEventListener("submit",async e=>{e.preventDefault();const save=$("saveNotificationPreferences");save.disabled=true;status.textContent="Saving…";try{const data=await request("PATCH",{marketingEmailEnabled:$("marketingEmailEnabled").checked,smsEnabled:$("smsEnabled").checked,whatsappEnabled:$("whatsappEnabled").checked,phoneE164:$("notificationPhone").value.trim()});render(data);status.textContent=data.message||"Preferences saved.";}catch(error){status.textContent=error.message||"Could not save preferences.";}finally{save.disabled=false;}});
  }catch(error){status.textContent=error.message||"Notification preferences could not be loaded.";}
 })();
}
