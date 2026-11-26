import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
import {mountBarkalmoSignOut} from "../auth/signout.js";
mountBarkalmoSignOut();
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
const $=id=>document.getElementById(id),el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
function field(label,id,type="text",placeholder=""){const wrap=el("div","field"),l=el("label","",label),input=el("input","field");input.id=id;input.type=type;input.placeholder=placeholder;wrap.append(l,input);return wrap;}
function renderPayments(accounts,stores){
 const section=$("payments");section.replaceChildren();
 const head=el("div","heading"),left=el("div","");left.append(el("div","eyebrow","MERCHANT PAYMENT SETUP"),el("h1","","Your payment methods"),el("p","","Add your own M-Pesa Till, Paybill or Daraja STK Push credentials. Provider secrets are encrypted on the server."));head.append(left);section.append(head);
 const panel=el("div","card");panel.style.marginTop="18px";
 if(!stores.length){panel.append(el("p","muted","Your business must be approved before payment accounts can be configured."));section.append(panel);return;}
 const grid=el("div","formgrid"),storeWrap=el("div","field full"),storeLabel=el("label","","Business"),storeSelect=el("select","search");storeSelect.id="merchantPaymentTenant";
 stores.forEach(s=>{const o=el("option","",s.merchantName+" · "+s.name);o.value=s.tenantId;storeSelect.append(o);});storeWrap.append(storeLabel,storeSelect);
 const methodWrap=el("div","field"),methodLabel=el("label","","M-Pesa payment method"),method=el("select","search");method.id="merchantPaymentMethod";[["till","M-Pesa Till (customer pays manually)"],["paybill","M-Pesa Paybill (customer pays manually)"],["daraja_stk","Daraja API · STK Push (request payment on phone)"]].forEach(([v,l])=>{const o=el("option","",l);o.value=v;method.append(o);});methodWrap.append(methodLabel,method);
 const shortcode=field("Till / Paybill shortcode","merchantShortcode","text","e.g. 123456"),display=field("Account display name","merchantPaymentName","text","My business M-Pesa"),reference=field("Account number / reference (Paybill)","merchantPaymentReference","text","Optional account number");
 const environmentWrap=el("div","field"),envLabel=el("label","","Daraja environment"),environment=el("select","search");environment.id="merchantDarajaEnvironment";[["sandbox","Sandbox / test"],["production","Production"]].forEach(([v,l])=>{const o=el("option","",l);o.value=v;environment.append(o);});environmentWrap.append(envLabel,environment);
 const credentials=el("div","formgrid");credentials.id="darajaCredentials";const consumerKey=field("Daraja consumer key","darajaConsumerKey","text","Consumer key"),consumerSecret=field("Daraja consumer secret","darajaConsumerSecret","password","Consumer secret"),passkey=field("Daraja STK passkey","darajaPasskey","password","Lipa Na M-Pesa passkey");credentials.append(consumerKey,consumerSecret,passkey);
 const save=el("button","btn","Save payment method");save.type="button";save.addEventListener("click",async()=>{
  if(!storeSelect.value||!shortcode.querySelector("input").value.trim()){return notice("Choose your business and enter the M-Pesa shortcode.");}
  save.disabled=true;
  const payload={tenantId:storeSelect.value,method:method.value,shortcode:shortcode.querySelector("input").value.trim(),displayName:display.querySelector("input").value.trim()||"M-Pesa",accountReference:reference.querySelector("input").value.trim(),environment:environment.value};
  if(method.value==="daraja_stk"){payload.consumerKey=consumerKey.querySelector("input").value;payload.consumerSecret=consumerSecret.querySelector("input").value;payload.passkey=passkey.querySelector("input").value;}
  try{await api.request("/v1/merchant/payment-accounts",{method:"POST",body:payload});[consumerKey,consumerSecret,passkey].forEach(x=>x.querySelector("input").value="");notice("Payment method saved securely. It remains disabled until provider verification is completed.");await loadPayments();}
  catch(e){notice(e.message||"Could not save payment method.");}
  finally{save.disabled=false;}
 });
 const note=el("p","footnote","M-Pesa Till and Paybill details are displayed as customer payment instructions. Daraja credentials are encrypted at rest and never returned to the browser. No payment will be initiated until verification, callback validation and provider activation are complete.");
 const list=el("div","card");list.style.marginTop="16px";list.append(el("h2","","Configured payment methods"));const rows=el("div","list");
 accounts.forEach(a=>{const r=el("div","listrow"),name=el("b","",a.displayName+" · "+a.method.replace("_"," ").toUpperCase()),state=el("span","pill amber",a.enabled&&a.status==="verified"?"Enabled":"Not verified / disabled");r.append(name,state);rows.append(r);});
 if(!accounts.length)rows.append(el("p","muted","No merchant payment accounts have been added yet."));
 list.append(rows);grid.append(storeWrap,methodWrap,shortcode,display,reference,environmentWrap);panel.append(grid,credentials,save,note);section.append(panel,list);
 const toggle=()=>credentials.classList.toggle("hidden",method.value!=="daraja_stk");method.addEventListener("change",toggle);toggle();
}
function notice(message){const n=$("merchantLiveNotice");if(n)n.textContent=message;else{const x=el("div","notice info",message);$("payments").prepend(x);x.id="merchantLiveNotice";}}
let stores=[];
async function loadPayments(){
 const [s,a]=await Promise.all([api.request("/v1/merchant/stores"),api.request("/v1/merchant/payment-accounts")]);
 stores=s.data?.items||[];renderPayments(a.data?.items||[],stores);
 const storeSection=$("store");if(storeSection){let banner=$("merchantPublicUrl");if(!banner){banner=el("div","notice info");banner.id="merchantPublicUrl";storeSection.prepend(banner);}const live=stores[0];banner.textContent=live?.publicUrl?"Your shop URL: "+live.publicUrl+" · Status: "+live.status:"Your shop URL will appear here after your business is approved and its storefront is provisioned.";}
}
async function start(){const token=await window.barkalmoAuth?.getAccessToken?.();if(!token){location.replace("/account.html?mode=signin&returnTo=%2Fmerchant-workspace.html");return;}try{await loadPayments();}catch(e){notice(e.message||"Merchant workspace data is unavailable.");}}
start();
