import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
import {mountBarkalmoSignOut} from "../auth/signout.js";
mountBarkalmoSignOut();
const $=id=>document.getElementById(id);
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
let stores=[],store=null,products=[];
function notice(message){const node=$("notice");if(node)node.textContent=message;}
function text(node,value){if(node)node.textContent=value??"";}
function money(minor,currency="KES"){return new Intl.NumberFormat("en-KE",{style:"currency",currency}).format(Number(minor||0)/100);}
function theme(value){
 const selected=["orange","lilac","dark","warm"].includes(value)?value:"orange";
 const preview=$("store"),hero=$("heroSection"),section=$("productSection");
 preview.style.background=selected==="dark"?"#161321":selected==="warm"?"#faf4e9":"#fff";
 preview.style.color=selected==="dark"?"#f6f0ff":"#211b32";
 hero.style.background=selected==="dark"?"linear-gradient(120deg,#302442,#1d192b)":selected==="warm"?"linear-gradient(120deg,#eee1cb,#faf4e9)":selected==="orange"?"linear-gradient(120deg,#fff0df,#fffaf4)":"linear-gradient(120deg,#eee8fa,#f8f6fc)";
 hero.style.color=selected==="dark"?"#fff":"#211b32";
 section.style.background=selected==="dark"?"#201a2c":selected==="warm"?"#fffaf1":"#fff";
 section.style.color=selected==="dark"?"#fff":"#211b32";
 $("theme").value=selected;
}
function syncPreview(){
 text($("previewName"),$("storeName").value||"YOUR STORE");
 text($("footerName"),$("storeName").value||"YOUR STORE");
 text($("previewHeadline"),$("headline").value||$("storeName").value||"Your shop");
 text($("previewIntro"),$("intro").value);
 text($("previewCta"),$("cta").value||"Shop now");
 text($("year"),String(new Date().getFullYear()));
 theme($("theme").value);
}
function renderProducts(){
 const grid=$("productGrid");grid.replaceChildren();
 if(!products.length){const empty=document.createElement("p");empty.className="small";empty.textContent="No published or draft products yet. Add products from your merchant workspace.";grid.append(empty);}
 for(const p of products){
  const card=document.createElement("article");card.className="product-card";
  const image=document.createElement("div");image.className="product-image";
  if(p.imageUrl){const img=document.createElement("img");img.src=p.imageUrl;img.alt=p.name;img.loading="lazy";image.append(img);}else image.textContent="📦";
  const name=document.createElement("h4");name.textContent=p.name;
  const price=document.createElement("div");price.className="price";price.textContent=money(p.priceMinor,p.currency||store?.currency||"KES");
  const stock=document.createElement("small");stock.className="small";stock.textContent=p.trackInventory?((Number(p.stockQuantity??p.stockOnHand)||0)+" in stock"):"Inventory not tracked";
  card.append(image,name,price,stock);grid.append(card);
 }
 text($("catalogueList"),products.length+" live catalogue items · "+products.map(p=>p.name).join(" · "));
}
function populate(storefront){
 store=storefront;const content=store.content||{},seo=store.seo||{};
 $("storeName").value=store.name||"";
 $("headline").value=content.headline||store.name||"";
 $("intro").value=content.intro||"";
 $("cta").value=content.cta||"Shop now";
 $("theme").value=store.themeId||"orange";
 $("seoTitle").value=seo.title||store.name||"";
 $("seoDescription").value=seo.description||content.intro||"";
 $("storeUrl").value=store.publicUrl||"Assigned after approval";
 $("storeStatus").textContent=(store.status||"draft").toUpperCase()+" · "+(store.publicUrl||"URL pending");
 const open=$("openPublicStore");open.href=store.publicUrl||"#";open.classList.toggle("disabled",store.status!=="published");open.style.pointerEvents=store.status==="published"?"auto":"none";open.style.opacity=store.status==="published"?"1":".45";
 const preview=$("previewOnRender");preview.href="https://barkalmo-ecosystem-preview.onrender.com/storefront.html?slug="+encodeURIComponent(store.slug||"");preview.style.pointerEvents=store.status==="published"?"auto":"none";preview.style.opacity=store.status==="published"?"1":".45";
 $("publish").disabled=store.status!=="draft";$("publish").textContent=store.status==="review"?"Awaiting review":store.status==="published"?"Published":"Submit for review";
 syncPreview();
}
async function loadProducts(){
 try{const r=await api.request("/v1/merchant/stores/"+encodeURIComponent(store.storefrontId)+"/products");products=r.data?.items||[];renderProducts();}
 catch(e){products=[];renderProducts();notice(e.message||"Merchant catalogue could not be loaded.");}
}
async function selectStore(id){
 const next=stores.find(x=>x.storefrontId===id);if(!next)return;
 populate(next);await loadProducts();
}
async function load(){
 const token=await window.barkalmoAuth?.getAccessToken?.();
 if(!token){location.replace("/account.html?mode=signin&returnTo=%2Fstore-builder.html");return;}
 try{
  const r=await api.request("/v1/merchant/stores");stores=r.data?.items||[];
  if(!stores.length){notice("No approved merchant storefront is assigned to this account yet. Complete merchant onboarding first.");$("publish").disabled=true;$("save").disabled=true;return;}
  const selector=$("storeSelector");selector.replaceChildren();
  for(const s of stores){const o=document.createElement("option");o.value=s.storefrontId;o.textContent=s.name+" · "+s.status;selector.append(o);}
  selector.addEventListener("change",()=>selectStore(selector.value));
  await selectStore(stores[0].storefrontId);notice("Connected to your live Barkalmo merchant storefront.");
 }catch(e){notice(e.message||"Merchant storefront could not be loaded.");if(e?.status===401)location.replace("/account.html?mode=signin&returnTo=%2Fstore-builder.html");}
}
async function save(){
 if(!store)return;const reason=$("changeReason").value.trim();if(reason.length<12){notice("Enter a design-change reason of at least 12 characters.");$("changeReason").focus();return;}
 const button=$("save");button.disabled=true;button.textContent="Saving…";
 try{
  const result=await api.request("/v1/merchant/stores/"+encodeURIComponent(store.storefrontId)+"/design",{method:"PATCH",body:{name:$("storeName").value.trim(),headline:$("headline").value.trim(),intro:$("intro").value.trim(),cta:$("cta").value.trim(),themeId:$("theme").value,seoTitle:$("seoTitle").value.trim(),seoDescription:$("seoDescription").value.trim(),reason}});
  const updated=result.data?.storefront;if(updated){const index=stores.findIndex(x=>x.storefrontId===updated.storefrontId);if(index>=0)stores[index]={...stores[index],...updated,publicUrl:store.publicUrl};populate(stores[index]||{...store,...updated});}
  notice("Storefront design saved to Barkalmo Commerce and audit logged. "+(store.status==="published"?"Changes are live.":"Your shop remains subject to publication review."));
 }catch(e){notice(e.message||"Storefront design could not be saved.");}
 finally{button.disabled=false;button.textContent="Save design";}
}
async function publish(){
 if(!store)return;if(store.status!=="draft"){notice(store.status==="review"?"Your storefront is already awaiting administrator review.":"Your storefront is already published.");return;}
 const button=$("publish");button.disabled=true;button.textContent="Submitting…";
 try{const r=await api.request("/v1/merchant/stores/"+encodeURIComponent(store.storefrontId)+"/submit",{method:"POST",body:{}});const updated=r.data?.storefront||r.data?.storefront;store={...store,...(updated||{}),status:updated?.status||"review"};populate(store);notice("Storefront submitted for administrator publication review.");}
 catch(e){notice(e.message||"Storefront could not be submitted.");button.disabled=false;button.textContent="Submit for review";}
}
document.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll("[data-tab]").forEach(x=>x.classList.toggle("active",x===b));["design","products","settings"].forEach(id=>$(id).classList.toggle("hidden",id!==b.dataset.tab));}));
document.querySelectorAll("[data-device]").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll("[data-device]").forEach(x=>x.classList.toggle("active",x===b));$("store").classList.toggle("mobile",b.dataset.device==="mobile");}));
["storeName","headline","intro","cta","theme"].forEach(id=>$(id).addEventListener("input",syncPreview));
$("previewCta").addEventListener("click",()=> $("productSection").scrollIntoView({behavior:"smooth",block:"start"}));
$("save").addEventListener("click",save);$("publish").addEventListener("click",publish);
load();
