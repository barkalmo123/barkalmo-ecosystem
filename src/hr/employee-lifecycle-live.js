import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
import {mountBarkalmoSignOut} from "../auth/signout.js";

mountBarkalmoSignOut();
const api=createApiClient({
 baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",
 getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()
});
const $=id=>document.getElementById(id);
const el=(tag,value,className)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);if(className)n.className=className;return n;};
const card=(name,detail,status)=>{
 const item=el("div",undefined,"item"),content=el("div");
 content.append(el("b",name),el("small",detail));
 item.append(content,el("span",status,"pill"));
 return item;
};
const errorMessage=result=>result.status==="rejected"?(result.reason?.message||"Service unavailable"):"Invalid response from HR service.";
function setUnavailable(){
 for(const id of ["hire","onboard","clearance","revoke"])$(id).textContent="Unavailable";
 for(const id of ["incoming","outgoing","worklist"]){
  $(id).replaceChildren(el("p","Records unavailable. Refresh after HR service access is restored.","muted"));
 }
}
async function load(){
 const refresh=$("refresh");
 if(refresh)refresh.disabled=true;
 try{
  const token=await window.barkalmoAuth?.getAccessToken?.();
  if(!token)throw new Error("Sign in with an authorized HR account.");
  const [onboardingResult,exitResult]=await Promise.allSettled([
   api.request("/v1/hr/onboarding/cases?limit=100"),
   api.request("/v1/hr/employee-exits/cases?limit=100")
  ]);
  const onboardingAvailable=onboardingResult.status==="fulfilled"&&Array.isArray(onboardingResult.value?.data?.onboarding);
  const exitsAvailable=exitResult.status==="fulfilled"&&Array.isArray(exitResult.value?.data?.cases);
  const onboarding=onboardingAvailable?onboardingResult.value.data.onboarding:[];
  const exits=exitsAvailable?exitResult.value.data.cases:[];
  $("hire").textContent=onboardingAvailable?String(onboarding.filter(c=>c.status==="awaiting_hr_approval").length):"Unavailable";
  $("onboard").textContent=onboardingAvailable?String(onboarding.filter(c=>c.status==="onboarding").length):"Unavailable";
  $("clearance").textContent=exitsAvailable?String(exits.filter(c=>["approved","effective"].includes(c.status)&&(c.clearanceItems||[]).some(i=>i.status==="pending")).length):"Unavailable";
  $("revoke").textContent=exitsAvailable?String(exits.filter(c=>c.status==="effective"&&c.revocation?.status!=="completed").length):"Unavailable";
  for(const [id,rows,available,label] of [
   ["incoming",onboarding,onboardingAvailable,"Onboarding"],
   ["outgoing",exits,exitsAvailable,"Exit"]
  ]){
   $(id).replaceChildren();
   if(!available){
    $(id).append(el("p",label+" records unavailable: "+errorMessage(id==="incoming"?onboardingResult:exitResult),"muted"));
    continue;
   }
   if(!rows.length)$(id).append(el("p","No live cases in your permission scope.","muted"));
   for(const c of rows){
    const pending=id==="incoming"?(c.tasks||[]).filter(t=>!["complete","waived"].includes(t.status)).length:(c.clearanceItems||[]).filter(t=>t.status==="pending").length;
    const entry=card(label+" "+(c.id||c.onboardingId||"record"),c.status+" · "+pending+" outstanding",c.status);
    if(id==="outgoing"&&c.status==="effective"&&c.revocation?.status!=="completed"){
     const button=el("button","Retry access revocation","action");button.type="button";
     button.addEventListener("click",async()=>{
      button.disabled=true;
      try{
       await api.request("/v1/hr/employee-exits/revocation-retries",{method:"POST",body:{exitCaseId:c.id,expectedVersion:c.version}});
       await load();
      }catch(error){$("notice").textContent=error.message||"Revocation retry failed.";}
      finally{button.disabled=false;}
     });
     entry.append(button);
    }
    $(id).append(entry);
   }
  }
  $("worklist").replaceChildren();
  if(onboardingAvailable)for(const c of onboarding)for(const task of (c.tasks||[]).filter(t=>!["complete","waived"].includes(t.status)))$("worklist").append(card(task.key,"Onboarding "+(c.id||c.onboardingId),"Pending"));
  if(exitsAvailable)for(const c of exits)for(const item of (c.clearanceItems||[]).filter(t=>t.status==="pending"))$("worklist").append(card(item.key,"Exit "+c.id,"Pending"));
  if(!$("worklist").children.length)$("worklist").append(el("p","No outstanding tasks in the available records.","muted"));
  if(onboardingAvailable&&exitsAvailable){
   $("notice").textContent="Connected to live onboarding and exit records. No synthetic records are displayed.";
  }else{
   const failed=[!onboardingAvailable?"onboarding ("+errorMessage(onboardingResult)+")":null,!exitsAvailable?"exit ("+errorMessage(exitResult)+")":null].filter(Boolean).join("; ");
   $("notice").textContent="Partial HR data: "+failed+". Unavailable services are labelled as unavailable, not counted as zero.";
  }
 }catch(error){
  setUnavailable();
  $("notice").textContent=error.message||"Lifecycle data unavailable. No sample records are displayed.";
 }finally{
  if(refresh)refresh.disabled=false;
 }
}
$("refresh")?.addEventListener("click",load);
load();
