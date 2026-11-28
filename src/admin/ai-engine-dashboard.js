import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
import {mountBarkalmoSignOut} from "../auth/signout.js";
mountBarkalmoSignOut();
const $=id=>document.getElementById(id);
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
const fmt=n=>new Intl.NumberFormat().format(Number(n||0));
const money=n=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:4}).format(Number(n||0));
function node(tag,cls,content){const x=document.createElement(tag);if(cls)x.className=cls;if(content!==undefined)x.textContent=String(content);return x;}
function metric(label,value,note=""){const card=node("article","metric");card.append(node("span","muted",label),node("strong","",value),node("small","muted",note));return card;}
function renderOverview(data){
 const t=data?.totals||{},root=$("metrics");root.replaceChildren(
 metric("AI requests · 30 days",fmt(t.requests),"Successful: "+fmt(t.success)+" · Failed: "+fmt(t.errors)),
 metric("Tokens processed",fmt(Number(t.input_tokens||0)+Number(t.output_tokens||0)),"Input "+fmt(t.input_tokens)+" · Output "+fmt(t.output_tokens)),
 metric("Estimated provider cost",money(t.estimated_cost_usd),"Reported provider cost estimate"),
 metric("Active users",fmt(t.active_users),"Distinct signed-in users"),
 metric("Active conversations",fmt(data.active_conversations),"Last 30 days"),
 metric("Fallback responses",fmt(t.fallback_count),"Provider failover events")
 );
 const health=$("providers");health.replaceChildren();
 for(const [name,state] of Object.entries(data.provider_health||{})){const row=node("div","provider-row");row.append(node("b","",name),node("span","status "+(state.status==="healthy"?"good":state.status==="not_configured"?"muted":"warn"),state.status));health.append(row);}
 const daily=$("daily");daily.replaceChildren();const rows=(data.daily||[]).slice(-14),max=Math.max(1,...rows.map(x=>Number(x.requests||0)));
 if(!rows.length)daily.append(node("p","muted","No AI usage events have been recorded for this application in the last 30 days."));
 for(const d of rows){const row=node("div","day-row"),label=node("span","",d.date.slice(5)),bar=node("div","bar"),fill=node("i");fill.style.width=(Number(d.requests||0)/max*100)+"%";bar.append(fill);row.append(label,bar,node("b","",fmt(d.requests)));daily.append(row);}
 const prov=$("provider-usage");prov.replaceChildren();
 for(const p of data.providers||[]){const row=node("div","provider-row");row.append(node("span","",String(p.provider||"unknown")+" · "+String(p.model||"unknown")),node("b","",fmt(p.requests)+" requests · "+fmt(p.errors)+" errors"));prov.append(row);}
 $("storage-status").textContent="Storage: "+(data.storage?.backend||"unknown")+" · "+(data.storage?.durable?"durable":"not confirmed durable");
 $("updated").textContent="Updated "+new Date().toLocaleString();
}
function fillSettings(settings){$("default-provider").value=settings.default_provider||"gemini";$("fallback-provider").value=settings.fallback_provider||"groq";$("default-model").value=settings.default_model||"";$("max-tokens").value=String(settings.max_tokens||1200);$("requests-per-minute").value=String(settings.requests_per_minute||30);$("system-prompt").value=settings.system_prompt||"";}
async function load(){
 $("notice").textContent="Loading AI monitoring and configuration…";
 try{
  const token=await window.barkalmoAuth?.getAccessToken?.();if(!token){location.replace("/account.html?mode=signin&returnTo=%2Fadmin-ai.html");return;}
  const [overview,settings]=await Promise.all([api.request("/api/admin/ai/overview"),api.request("/api/admin/ai/settings")]);
  renderOverview(overview.data);fillSettings(settings.data.settings||{});$("notice").textContent="Connected to the independent Barkalmo AI Engine.";
 }catch(e){$("notice").textContent=e.message||"AI Engine monitoring is unavailable.";if(e?.status===403)$("notice").textContent="Your account does not have permission to manage Barkalmo AI.";if(e?.status===401)location.replace("/account.html?mode=signin&returnTo=%2Fadmin-ai.html");}
}
$("settings-form").addEventListener("submit",async event=>{
 event.preventDefault();const button=$("save-settings");button.disabled=true;$("settings-message").textContent="Saving configuration…";
 try{const payload={default_provider:$("default-provider").value,fallback_provider:$("fallback-provider").value,default_model:$("default-model").value.trim(),max_tokens:Number($("max-tokens").value),requests_per_minute:Number($("requests-per-minute").value),system_prompt:$("system-prompt").value};
  const result=await api.request("/api/admin/ai/settings",{method:"PATCH",body:payload});fillSettings(result.data.settings);$("settings-message").textContent="AI configuration saved and audited.";
 }catch(e){$("settings-message").textContent=e.message||"Configuration could not be saved.";}finally{button.disabled=false;}
});
$("refresh").addEventListener("click",load);load();
