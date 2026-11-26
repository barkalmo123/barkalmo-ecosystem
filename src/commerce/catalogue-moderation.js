import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
import {mountBarkalmoSignOut} from "../auth/signout.js";
mountBarkalmoSignOut();
const $=id=>document.getElementById(id);
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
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
async function load(){
 $("notice").textContent="Loading review queue…";
 try{const token=await window.barkalmoAuth?.getAccessToken?.();if(!token){location.replace("/account.html?mode=signin&returnTo=%2Fadmin-commerce.html");return;}
  const result=await api.request("/v1/admin/commerce/review-queue"),stores=result.data?.storefronts||[],products=result.data?.products||[];
  $("storefronts").replaceChildren();$("products").replaceChildren();
  if(!stores.length)$("storefronts").append(node("div","empty","No merchant storefronts are awaiting review."));
  else stores.forEach(x=>$("storefronts").append(card(x,"storefront")));
  if(!products.length)$("products").append(node("div","empty","No products are awaiting review."));
  else products.forEach(x=>$("products").append(card(x,"product")));
  $("notice").textContent=stores.length+" storefronts and "+products.length+" products awaiting review.";
 }catch(e){$("notice").textContent=e.message||"The moderation queue is unavailable.";if(e?.status===401)location.replace("/account.html?mode=signin&returnTo=%2Fadmin-commerce.html");}
}
$("refresh").addEventListener("click",load);load();
