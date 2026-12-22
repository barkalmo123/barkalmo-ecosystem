import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
import {mountBarkalmoSignOut} from "../auth/signout.js";
mountBarkalmoSignOut();
const $=id=>document.getElementById(id);
const previewHosts=new Set(["barkalmo-ecosystem-preview.onrender.com","barkalmo-business-commerce-preview.onrender.com"]);
const defaultApiBase=previewHosts.has(window.location.hostname.toLowerCase())?"https://barkalmo-ecosystem-api.onrender.com":window.location.origin;
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||defaultApiBase,getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
function node(tag,cls,value){const n=document.createElement(tag);if(cls)n.className=cls;if(value!==undefined)n.textContent=String(value);return n;}
function card(item,type){
 const root=node("article","card"),title=node("h3","",item.name),meta=node("div","meta",(item.merchantName||"Merchant")+" · "+(item.slug||item.id)+(item.storefrontName?" · "+item.storefrontName:""));
 const details=node("p","muted",type==="product"?(item.currency||"KES")+" "+(Number(item.priceMinor||0)/100).toFixed(2):"Storefront · "+item.status);
 const reason=node("input","reason");reason.placeholder="Reason for approval (at least 12 characters)";reason.maxLength=500;
 const button=node("button","btn","Publish");button.type="button";button.addEventListener("click",async()=>{if(reason.value.trim().length<12){$("notice").textContent="Enter a review reason of at least 12 characters.";return;}button.disabled=true;
  try{await api.request("/v1/admin/commerce/"+(type==="storefront"?"storefronts":"products")+"/"+encodeURIComponent(item.id)+"/publish",{method:"POST",body:{reason:reason.value.trim()}});$("notice").textContent=type+" published and moderation event audited.";await load();}
  catch(e){$("notice").textContent=e.message||"Publication failed.";button.disabled=false;}
 });
 root.append(title,meta,details,reason,button);return root;
}
function applicationCard(item){
 const root=node("article","card"),title=node("h3","",item.businessName),meta=node("div","meta",(item.businessType||"Business")+" · "+(item.countryCode||"")+" · "+(item.contactEmail||""));
 const shopUrl=node("div","meta",item.preferredSubdomain?"Reserved URL: https://"+item.preferredSubdomain+".barkalmo.co.ke":"Shop URL will be reserved during review"),phone=node("p","muted",item.contactPhone||"No phone provided"),description=node("p","muted",item.description||"No description provided");
 const reason=node("input","reason");reason.placeholder="Approval reason (at least 12 characters)";reason.maxLength=500;
 const button=node("button","btn","Approve & create shop");button.type="button";button.addEventListener("click",async()=>{if(reason.value.trim().length<12){$("notice").textContent="Enter a clear approval reason of at least 12 characters.";return;}button.disabled=true;
  try{const result=await api.request("/v1/admin/commerce/merchant-applications/"+encodeURIComponent(item.applicationId)+"/approve",{method:"POST",body:{reason:reason.value.trim()}});$("notice").textContent="Merchant approved. Store URL: "+result.data.publicUrl;await load();}
  catch(e){$("notice").textContent=e.message||"Merchant approval failed.";button.disabled=false;}
 });
 root.append(title,meta,shopUrl,phone,description,reason,button);return root;
}
function paymentCard(item){
 const root=node("article","card"),title=node("h3","",item.merchantName+" · "+item.displayName),meta=node("div","meta",(item.method||"M-Pesa")+" · "+item.shortcode+" · "+item.environment);
 const reason=node("input","reason");reason.placeholder="Verification reason (12+ characters)";reason.maxLength=500;
 const evidence=node("input","reason");evidence.placeholder="Provider evidence / case reference";evidence.maxLength=180;
 const button=node("button","btn","Verify & enable payment method");button.type="button";button.addEventListener("click",async()=>{if(reason.value.trim().length<12||evidence.value.trim().length<5){$("notice").textContent="Add a clear reason and provider evidence reference.";return;}button.disabled=true;
  try{await api.request("/v1/admin/commerce/payment-accounts/"+encodeURIComponent(item.paymentAccountId)+"/verify",{method:"POST",body:{reason:reason.value.trim(),evidenceReference:evidence.value.trim()}});$("notice").textContent="Merchant payment account verified and enabled. Payment initiation is still subject to order and callback controls.";await load();}
  catch(e){$("notice").textContent=e.message||"Payment verification failed.";button.disabled=false;}
 });
 root.append(title,meta,reason,evidence,button);return root;
}
async function load(){
 $("notice").textContent="Loading review queue…";
 try{const token=await window.barkalmoAuth?.getAccessToken?.();if(!token){location.replace("/account.html?mode=signin&returnTo=%2Fadmin-commerce.html");return;}
  const [result,appResult,payResult]=await Promise.all([api.request("/v1/admin/commerce/review-queue"),api.request("/v1/admin/commerce/merchant-applications"),api.request("/v1/admin/commerce/payment-accounts")]),stores=result.data?.storefronts||[],products=result.data?.products||[],applications=appResult.data?.applications||[],paymentAccounts=payResult.data?.paymentAccounts||[];
  $("applications").replaceChildren();$("paymentAccounts").replaceChildren();$("storefronts").replaceChildren();$("products").replaceChildren();
  if(!paymentAccounts.length)$("paymentAccounts").append(node("div","empty","No merchant payment accounts are awaiting verification."));else paymentAccounts.forEach(x=>$("paymentAccounts").append(paymentCard(x)));
  if(!applications.length)$("applications").append(node("div","empty","No merchant applications are awaiting approval."));else applications.forEach(x=>$("applications").append(applicationCard(x)));
  if(!stores.length)$("storefronts").append(node("div","empty","No merchant storefronts are awaiting review."));
  else stores.forEach(x=>$("storefronts").append(card(x,"storefront")));
  if(!products.length)$("products").append(node("div","empty","No products are awaiting review."));
  else products.forEach(x=>$("products").append(card(x,"product")));
  $("notice").textContent=paymentAccounts.length+" payment accounts awaiting verification, "+applications.length+" merchant applications, "+stores.length+" storefronts and "+products.length+" products awaiting review.";
 }catch(e){$("notice").textContent=e.message||"The moderation queue is unavailable.";if(e?.status===401)location.replace("/account.html?mode=signin&returnTo=%2Fadmin-commerce.html");}
}
$("refresh").addEventListener("click",load);load();
