import "../auth/supabase-browser.js";
const $=id=>document.getElementById(id);
const api="https://barkalmo-ecosystem-api.onrender.com";
const now=new Date();$("period").value=now.getFullYear()+"-"+String(now.getMonth()+1).padStart(2,"0");
const money=(minor,currency)=>new Intl.NumberFormat(undefined,{style:"currency",currency,maximumFractionDigits:2}).format(Number(minor||0)/100);
function status(message,error=false){$("status").textContent=message;$("status").className="status"+(error?" error":"");}
function clear(){for(const id of ["entries","budgets","settlements","scope"])$(id).textContent="—";$("currency-totals").replaceChildren(Object.assign(document.createElement("article"),{className:"panel muted",textContent:"No verified financial data loaded."}));}
$("signout").addEventListener("click",async()=>{await window.barkalmoAuth?.signOut?.();location.replace("/account.html");});
async function load(){
 const period=$("period").value;if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(period)){status("Choose a valid reporting month.",true);return;}
 if(!window.barkalmoAuth?.isConfigured){clear();status("Authentication is not configured. Contact the platform administrator.",true);return;}
 status("Loading authorized finance data…");
 try{
  const token=await window.barkalmoAuth.getAccessToken();if(!token){location.replace("/account.html?mode=signin&returnTo=%2Ffinance-dashboard.html");return;}
  const response=await fetch(api+"/v1/finance/dashboard?period="+encodeURIComponent(period),{headers:{authorization:"Bearer "+token,accept:"application/json"},cache:"no-store"});
  const body=await response.json().catch(()=>null);
  if(!response.ok){if(response.status===401){location.replace("/account.html?mode=signin&returnTo=%2Ffinance-dashboard.html");return;}throw new Error(response.status===403?"Your account does not have finance dashboard permission.":"Finance data is not available from the API right now.");}
  const d=body?.data;if(!d||d.scope!=="barkalmo_company"||!d.totalsByCurrency||!Array.isArray(d.budgets))throw new Error("The finance API returned an incomplete report.");
  $("entries").textContent=String(Number(d.ledgerEntryCount||0));$("budgets").textContent=String(d.budgets.length);
  $("settlements").textContent=d.settlementEvidenceCount===null?"Restricted":String(Number(d.settlementEvidenceCount||0));
  $("settlement-scope").textContent=d.settlementCountScope==="all_departments"?"All authorized departments":"Not aggregated for restricted scope";
  $("scope").textContent="Company";const host=$("currency-totals");host.replaceChildren();
  const currencies=Object.entries(d.totalsByCurrency);
  if(!currencies.length){const empty=document.createElement("article");empty.className="panel muted";empty.textContent="No posted entries for this period.";host.append(empty);}
  for(const [currency,v] of currencies){const card=document.createElement("article");card.className="panel";const title=document.createElement("strong");title.textContent=currency;const dl=document.createElement("dl");for(const [label,value] of [["Income",v.incomeMinor],["Expenses",v.expenseMinor],["Net recorded",v.netRecordedMinor]]){const dt=document.createElement("dt");dt.textContent=label;const dd=document.createElement("dd");dd.textContent=money(value,currency);dl.append(dt,dd);}card.append(title,dl);host.append(card);}
  status("Finance report loaded from the authenticated company ledger for "+period+". Merchant funds are excluded.");
 }catch(e){clear();status(e.message||"Unable to load finance data.",true);}
}
$("refresh").addEventListener("click",load);$("period").addEventListener("change",load);load();