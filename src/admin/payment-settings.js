import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
import {mountBarkalmoSignOut} from "../auth/signout.js";
mountBarkalmoSignOut();
const $=id=>document.getElementById(id);
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
const MODULES=[
 {id:"payment_collection",name:"Payment collection",description:"Customer payments for services, subscriptions, course fees and orders."},
 {id:"automatic_payouts",name:"Automatic payouts and transfers",description:"Vendor, facilitator and recipient transfers after required approval."},
 {id:"business_profiles",name:"Business profiles and transaction separation",description:"Separate business identities, settlement ledgers and transaction ownership."}
];
const fmt=minor=>(minor===null||minor===undefined)?"":(Number(minor)/100).toFixed(2);
const safeText=value=>String(value??"");
function field(label,id,value,type="text",attrs=""){return '<div class="field"><label for="'+id+'">'+label+'</label><input id="'+id+'" type="'+type+'" value="'+safeText(value).replaceAll('"',"&quot;")+'" '+attrs+'></div>';}
function checked(value){return value?"checked":"";}
function card(module,s){
 const root=document.createElement("article");root.className="panel";
 const status=s.providerStatus==="verified"?"Verified":s.providerStatus==="pending-verification"?"Pending verification":s.providerStatus==="restricted"?"Restricted":s.providerStatus==="failed"?"Verification failed":"Not configured";
 root.innerHTML='<h2>'+module.name+'</h2><p class="muted">'+module.description+'</p><span class="status">Provider: '+status+' · '+(s.enabled?"Enabled":"Disabled")+'</span>'+
 '<div class="two">'+field("Service amount (KES)","amount-"+module.id,fmt(s.serviceAmountMinor),"number",'min="0" step="0.01"')+field("Platform fee (%)","fee-"+module.id,(Number(s.platformFeeBps||0)/100).toFixed(2),"number",'min="0" max="100" step="0.01"')+'</div>'+
 '<div class="two">'+field("Minimum amount (KES)","min-"+module.id,fmt(s.minimumAmountMinor),"number",'min="0" step="0.01"')+field("Maximum amount (KES)","max-"+module.id,fmt(s.maximumAmountMinor),"number",'min="0" step="0.01"')+'</div>'+
 '<div class="field"><label for="reference-'+module.id+'">Provider / settlement account reference (not a secret)</label><input id="reference-'+module.id+'" maxlength="160" value="'+safeText(s.providerReference).replaceAll('"',"&quot;")+'" placeholder="Provider account reference"></div>'+
 '<div class="field"><label>Payment methods</label><div class="checks">'+["mpesa","paystack","invoice"].map(x=>'<label class="check"><input type="checkbox" data-provider="'+x+'" '+checked((s.providerMethods||[]).includes(x))+'>'+({mpesa:"M-Pesa",paystack:"Paystack",invoice:"Invoice / manual reconciliation"}[x])+'</label>').join("")+'</div></div>'+
 '<div class="switches"><label class="check"><input id="approval-'+module.id+'" type="checkbox" '+checked(s.adminApprovalRequired)+'> Require administrator approval for payouts / transfers</label>'+
 '<label class="check"><input id="release-'+module.id+'" type="checkbox" '+checked(s.automaticReleaseEnabled)+' '+(s.providerStatus!=="verified"?"disabled":"")+'> Automatically release approved payouts after verification</label>'+
 '<label class="check"><input id="enabled-'+module.id+'" type="checkbox" '+checked(s.enabled)+' '+(s.providerStatus!=="verified"?"disabled":"")+'> Enable this payment module</label></div>'+
 '<div class="warning">Provider state: '+status+'. Saving a new provider reference or method selection resets verification. Enabling remains blocked until verification is completed.</div>'+
 '<div class="field"><label for="reason-'+module.id+'">Reason for this change (required)</label><input id="reason-'+module.id+'" maxlength="500" placeholder="Explain why these settings are changing"></div>'+
 '<div class="actions"><span class="msg" id="message-'+module.id+'">Version '+s.version+'</span><button class="btn" data-save="'+module.id+'">Save settings</button></div>';
 root.querySelector('[data-save]').addEventListener("click",()=>save(module,s.version,root));return root;
}
function amount(id){const raw=$(id).value.trim();if(!raw)return null;const n=Number(raw);if(!Number.isFinite(n)||n<0||!Number.isSafeInteger(Math.round(n*100)))throw new Error("Enter a valid non-negative KES amount.");return Math.round(n*100);}
async function save(module,version,root){
 const id=module.id,button=root.querySelector("[data-save]"),message=$("message-"+id);button.disabled=true;message.textContent="Saving…";
 try{
  const methods=[...root.querySelectorAll("[data-provider]:checked")].map(x=>x.dataset.provider);
  const fee=Number($("fee-"+id).value);
  if(!Number.isFinite(fee)||fee<0||fee>100)throw new Error("Platform fee must be between 0% and 100%.");
  const reason=$("reason-"+id).value.trim();if(reason.length<12)throw new Error("Provide a reason of at least 12 characters.");
  const body={expectedVersion:version,reason,serviceAmountMinor:amount("amount-"+id),minimumAmountMinor:amount("min-"+id),maximumAmountMinor:amount("max-"+id),platformFeeBps:Math.round(fee*100),providerMethods:methods,providerReference:$("reference-"+id).value.trim()||null,adminApprovalRequired:$("approval-"+id).checked,automaticReleaseEnabled:$("release-"+id).checked,enabled:$("enabled-"+id).checked};
  const result=await api.request("/v1/admin/payments/modules/"+id,{method:"PATCH",body});
  const updated=result.data.settings;message.textContent="Saved · version "+updated.version+" · "+updated.providerStatus;
  $("notice").textContent=module.name+" settings saved and audit logged.";
  await load();
 }catch(error){message.textContent=error.message||"Save failed.";if(error?.status===401)location.replace("/account.html?mode=signin&returnTo=%2Fadmin-payments.html");}
 finally{button.disabled=false;}
}
async function load(){
 $("notice").textContent="Loading payment settings…";
 try{
  const token=await window.barkalmoAuth?.getAccessToken?.();if(!token){location.replace("/account.html?mode=signin&returnTo=%2Fadmin-payments.html");return;}
  const result=await api.request("/v1/admin/payments/modules");const rows=result.data?.items||[];const root=$("modules");root.replaceChildren();
  for(const module of MODULES){const settings=rows.find(x=>x.moduleId===module.id);if(settings)root.append(card(module,settings));}
  $("notice").textContent="Payment settings loaded. All three modules remain disabled until provider verification.";
 }catch(error){$("notice").textContent=error.message||"Payment settings are unavailable.";if(error?.status===403)$("notice").textContent="Your account does not have the admin:billing:manage permission.";if(error?.status===401)location.replace("/account.html?mode=signin&returnTo=%2Fadmin-payments.html");}
}
$("refresh").addEventListener("click",()=>{load();loadMerchantAccounts();});load();loadMerchantAccounts();

function merchantAccountCard(account){
 const root=document.createElement("article");root.className="panel";
 const title=document.createElement("h2");title.textContent=(account.merchantName||"Merchant")+" · "+account.displayName;
 const meta=document.createElement("p");meta.className="muted";meta.textContent=account.method.toUpperCase()+" · "+account.shortcode+" · "+account.environment;
 const status=document.createElement("span");status.className="status";status.textContent=account.status+" · "+(account.enabled?"Enabled":"Disabled");
 const details=document.createElement("p");details.className="muted";details.textContent=account.method==="daraja_stk"?(account.credentialsReady?"Daraja credentials stored securely":"Daraja credentials missing"):"Manual M-Pesa settlement details";
 root.append(title,meta,status,details);
 if(account.status!=="verified"){
  const ref=document.createElement("input");ref.className="field";ref.placeholder="Verification reference (provider test / business proof)";
  const notes=document.createElement("input");notes.className="field";notes.placeholder="Verification notes";
  const reason=document.createElement("input");reason.className="field";reason.placeholder="Reason for approval (minimum 12 characters)";
  const enable=document.createElement("label");enable.className="check";const checkbox=document.createElement("input");checkbox.type="checkbox";checkbox.checked=true;enable.append(checkbox,document.createTextNode("Enable this method after verification"));
  const approve=document.createElement("button");approve.className="btn";approve.textContent="Verify account";
  approve.addEventListener("click",async()=>{approve.disabled=true;try{const r=await api.request("/v1/admin/commerce/merchant-payment-accounts/"+encodeURIComponent(account.paymentAccountId),{method:"PATCH",body:{action:"verify",verificationReference:ref.value.trim(),verificationNotes:notes.value.trim(),reason:reason.value.trim(),enable:checkbox.checked}});$("merchantPaymentNotice").textContent="Merchant account verified. "+(r.data.paymentAccount.enabled?"It is now enabled.":"It remains disabled.");await loadMerchantAccounts();}catch(e){$("merchantPaymentNotice").textContent=e.message||"Verification failed.";}finally{approve.disabled=false;}});
  const reject=document.createElement("button");reject.className="btn";reject.textContent="Reject";reject.style.background="#8a3140";reject.addEventListener("click",async()=>{if(reason.value.trim().length<12){$("merchantPaymentNotice").textContent="Enter a review reason of at least 12 characters.";return;}reject.disabled=true;try{await api.request("/v1/admin/commerce/merchant-payment-accounts/"+encodeURIComponent(account.paymentAccountId),{method:"PATCH",body:{action:"reject",reason:reason.value.trim()}});$("merchantPaymentNotice").textContent="Merchant payment account rejected.";await loadMerchantAccounts();}catch(e){$("merchantPaymentNotice").textContent=e.message||"Rejection failed.";}finally{reject.disabled=false;}});
  root.append(ref,notes,reason,enable,approve,reject);
 }else if(account.enabled){
  const reason=document.createElement("input");reason.className="field";reason.placeholder="Reason for disabling (minimum 12 characters)";
  const disable=document.createElement("button");disable.className="btn";disable.textContent="Disable payment method";disable.addEventListener("click",async()=>{disable.disabled=true;try{await api.request("/v1/admin/commerce/merchant-payment-accounts/"+encodeURIComponent(account.paymentAccountId),{method:"PATCH",body:{action:"disable",reason:reason.value.trim()}});await loadMerchantAccounts();}catch(e){$("merchantPaymentNotice").textContent=e.message||"Could not disable payment method.";}finally{disable.disabled=false;}});root.append(reason,disable);
 }else{
  const reason=document.createElement("input");reason.className="field";reason.placeholder="Reason for re-enabling (minimum 12 characters)";
  const enable=document.createElement("button");enable.className="btn";enable.textContent="Enable verified method";enable.addEventListener("click",async()=>{enable.disabled=true;try{await api.request("/v1/admin/commerce/merchant-payment-accounts/"+encodeURIComponent(account.paymentAccountId),{method:"PATCH",body:{action:"verify",verificationReference:account.verificationReference||"previously-verified",verificationNotes:account.verificationNotes||reason.value.trim(),reason:reason.value.trim(),enable:true}});await loadMerchantAccounts();}catch(e){$("merchantPaymentNotice").textContent=e.message||"Could not enable payment method.";}finally{enable.disabled=false;}});root.append(reason,enable);
 }
 return root;
}
async function loadMerchantAccounts(){
 const notice=$("merchantPaymentNotice"),root=$("merchantPaymentAccounts");if(!notice||!root)return;
 try{const result=await api.request("/v1/admin/commerce/merchant-payment-accounts");root.replaceChildren();const items=result.data?.items||[];for(const account of items)root.append(merchantAccountCard(account));notice.textContent=items.length?items.length+" merchant payment account(s) loaded. Review each account before enabling.":"No merchant payment accounts have been submitted yet.";}
 catch(error){notice.textContent=error.message||"Merchant payment accounts are unavailable.";if(error?.status===403)notice.textContent="Your account needs admin:billing:manage to review merchant payment accounts.";}
}
