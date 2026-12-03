import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
import {mountBarkalmoSignOut} from "../auth/signout.js";
mountBarkalmoSignOut();
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
const $=s=>document.querySelector(s);
const say=(id,value,error=false)=>{const n=$(id);n.textContent=value;n.classList.toggle("error",error);};
const parseArray=(value,label)=>{let result;try{result=JSON.parse(value||"[]");}catch{throw new Error(label+" must be valid JSON.");}if(!Array.isArray(result))throw new Error(label+" must be a JSON array.");return result;};
async function refresh(){
 const [active,drafts]=await Promise.all([
  api.request("/v1/hr/domain/payroll/rulesets?status=active"),
  api.request("/v1/hr/domain/payroll/rulesets?status=draft")
 ]);
 const activeRows=active.data?.rulesets||[],draftRows=drafts.data?.rulesets||[];
 const root=$("#activeRules");root.replaceChildren();
 if(!activeRows.length){const p=document.createElement("p");p.className="muted";p.textContent="No active company rulesets yet. Payroll preparation will remain blocked until one is approved.";root.append(p);}
 for(const r of activeRows){const card=document.createElement("article");card.className="notice";const title=document.createElement("strong");title.textContent=r.name+" · "+r.currency;const detail=document.createElement("p");detail.className="muted";detail.textContent=r.effectiveFrom+" to "+(r.effectiveTo||"open-ended")+" · version "+r.version;card.append(title,detail);const close=document.createElement("button");close.type="button";close.textContent="Set final effective date";close.addEventListener("click",async()=>{const effectiveTo=window.prompt("Last date this ruleset should apply (YYYY-MM-DD):",r.effectiveTo||"");if(!effectiveTo)return;const reason=window.prompt("Audit reason for closing this ruleset:");if(!reason?.trim())return;close.disabled=true;try{await api.request("/v1/hr/domain/payroll/rulesets/"+encodeURIComponent(r.id)+"/close",{method:"PATCH",body:{effectiveTo,reason:reason.trim(),expectedVersion:r.version}});await refresh();say("#notice","Ruleset period updated. You can now create the next effective-dated policy.");}catch(error){say("#notice",error.message||"Could not close ruleset period.",true);close.disabled=false;}});card.append(close);root.append(card);}
 const select=$("#draftSelect");select.replaceChildren();const placeholder=document.createElement("option");placeholder.value="";placeholder.textContent="Select a draft";select.append(placeholder);
 for(const r of draftRows){const option=document.createElement("option");option.value=r.id;option.dataset.version=r.version;option.textContent=r.name+" · "+r.currency+" · v"+r.version;select.append(option);}
 say("#notice","Connected. "+activeRows.length+" active ruleset(s), "+draftRows.length+" draft(s).");
}
$("#rulesForm").addEventListener("submit",async event=>{
 event.preventDefault();const form=event.currentTarget,button=form.querySelector("button");button.disabled=true;
 try{const data=new FormData(form);const ruleset={name:data.get("name"),currency:String(data.get("currency")).trim().toUpperCase(),effectiveFrom:data.get("effectiveFrom"),effectiveTo:data.get("effectiveTo")||null,earningRules:parseArray(data.get("earningRules"),"Earnings"),deductionRules:parseArray(data.get("deductionRules"),"Deductions"),taxRules:parseArray(data.get("taxRules"),"Tax rules"),employerCostRules:parseArray(data.get("employerCostRules"),"Employer costs"),notes:data.get("notes")||""};const result=await api.request("/v1/hr/domain/payroll/rulesets",{method:"POST",body:{ruleset,reason:data.get("reason")}});say("#saveMessage","Draft saved: "+(result.data?.ruleset?.id||"created")+". A different authorized reviewer must approve it.");form.reset();await refresh();}
 catch(error){say("#saveMessage",error.message||"Could not save payroll ruleset.",true);}
 finally{button.disabled=false;}
});
$("#reviewForm").addEventListener("submit",async event=>{
 event.preventDefault();const button=event.currentTarget.querySelector("button"),select=$("#draftSelect"),option=select.selectedOptions[0];if(!option?.value)return;button.disabled=true;
 try{await api.request("/v1/hr/domain/payroll/rulesets/"+encodeURIComponent(option.value)+"/review",{method:"POST",body:{decision:$("#decision").value,reason:$("#reviewReason").value,expectedVersion:Number(option.dataset.version)}});say("#reviewMessage","Ruleset review saved and audit-logged.");$("#reviewReason").value="";await refresh();}
 catch(error){say("#reviewMessage",error.message||"Ruleset review failed.",true);}
 finally{button.disabled=false;}
});
$("#refresh").addEventListener("click",()=>refresh().catch(error=>say("#notice",error.message||"Rulesets unavailable.",true)));
(async()=>{if(!await window.barkalmoAuth?.getAccessToken?.())throw new Error("Sign in with an authorized Super Admin account.");await refresh();})().catch(error=>say("#notice",error.message||"Company payroll rules are unavailable.",true));
