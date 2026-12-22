import "/src/auth/supabase-browser.js";
import {createApiClient} from "/src/api/client.js";

const $=id=>document.getElementById(id);
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const host=location.hostname.toLowerCase();
const slug=host.endsWith(".barkalmo.co.ke")?host.slice(0,-".barkalmo.co.ke".length):new URLSearchParams(location.search).get("slug");
const previewHosts=new Set(["barkalmo-ecosystem-preview.onrender.com","barkalmo-business-commerce-preview.onrender.com"]);\nconst defaultApiBase=previewHosts.has(location.hostname)?"https://barkalmo-ecosystem-api.onrender.com":location.origin;
const apiBase=window.BARKALMO_API_BASE_URL||defaultApiBase;
const customerApi=createApiClient({baseUrl:apiBase,getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
const money=(minor,currency="KES")=>new Intl.NumberFormat("en-KE",{style:"currency",currency}).format(Number(minor||0)/100);
const safeImage=value=>{try{const u=new URL(value,location.origin);return ["https:","http:"].includes(u.protocol)?u.href:null;}catch{return null;}};
const available=p=>p.trackInventory?Math.max(0,Number(p.availableQuantity??p.stockOnHand??p.stockQuantity??0)):null;
let store=null,products=[],cart=new Map(),wishlist=new Set(),activeCategory="all",activeProduct=null;

function notice(message){const node=$("detailReviews");if(node)node.textContent=message;}
function renderStoreBranding(){
 const content=store?.content||{},logoUrl=safeImage(content.storeLogoUrl),heroUrl=safeImage(content.heroImageUrl);
 const brand=document.querySelector(".nav .logo");if(brand){brand.replaceChildren();if(logoUrl){const img=el("img","");img.src=logoUrl;img.alt=(store?.name||"Shop")+" logo";img.style.cssText="width:34px;height:34px;object-fit:contain;vertical-align:middle;margin-right:8px";brand.append(img);}brand.append(document.createTextNode(store?.name||"barkalmo"));const dot=el("span","");dot.textContent=".";brand.append(dot);}
 const hero=document.querySelector(".hero-art");if(hero&&heroUrl){hero.style.backgroundImage=`linear-gradient(#17132622,#17132622),url("${heroUrl}")`;hero.style.backgroundSize="cover";hero.style.backgroundPosition="center";hero.replaceChildren();}
 let banner=$("storeAnnouncement");if(!banner){banner=el("div","notice");banner.id="storeAnnouncement";const main=document.querySelector("main.shell");const heroSection=main?.querySelector(".hero");if(main&&heroSection)main.insertBefore(banner,heroSection);}
 banner.textContent=content.announcement||"";banner.hidden=!content.announcement;
}
function setTheme(){document.body.classList.remove("theme-orange","theme-lilac","theme-dark","theme-warm");const value=["orange","lilac","dark","warm"].includes(store?.themeId)?store.themeId:"orange";document.body.classList.add("theme-"+value);}
function imageNode(url,alt,container){const src=safeImage(url);if(!src){container.textContent="📦";return;}const img=el("img","");img.src=src;img.alt=alt||"Product image";img.loading="lazy";img.decoding="async";img.referrerPolicy="no-referrer";img.addEventListener("error",()=>{container.replaceChildren(el("span","","📦"));},{once:true});container.append(img);}
function renderBusinessProfile(){
 const panel=$("businessInfo");if(!panel||!store)return;panel.replaceChildren();
 const name=store.merchantName||store.name,wrap=el("div","business-profile"),logo=el("div","shoplogo"),copy=el("div","profile-copy");
 imageNode(store.businessLogoUrl,name+" logo",logo);if(!safeImage(store.businessLogoUrl))logo.textContent=(name||"B").slice(0,1).toUpperCase();
 copy.append(el("h2","",name||"Business information"));
 if(store.businessDescription)copy.append(el("p","",store.businessDescription));
 const locationText=[store.businessCity,store.businessAddress,store.countryCode].filter(Boolean).join(" · ");if(locationText)copy.append(el("p","",locationText));
 const links=el("div","business-links");
 if(store.businessEmail){const a=el("a","","Email business");a.href="mailto:"+store.businessEmail;links.append(a);}
 if(store.businessPhone){const a=el("a","","Call business");a.href="tel:"+store.businessPhone;links.append(a);}
 if(store.businessWebsite){try{const u=new URL(store.businessWebsite);if(u.protocol==="https:"){const a=el("a","","Business website");a.href=u.href;a.target="_blank";a.rel="noopener noreferrer";links.append(a);}}catch{}}
 if(links.childNodes.length)copy.append(links);wrap.append(logo,copy);panel.append(wrap);
 panel.hidden=!(store.merchantName||store.businessDescription||locationText||store.businessEmail||store.businessPhone||store.businessWebsite||store.businessLogoUrl);
}
function persistCart(){if(!store)return;try{localStorage.setItem("barkalmo.cart."+store.slug,JSON.stringify([...cart.values()].map(p=>({productId:p.productId,quantity:p.quantity}))));}catch{}}
function stockLabel(p){const qty=available(p);if(qty===null)return "Availability confirmed at checkout";return qty>0?qty+" available":"Currently out of stock";}
function renderCategories(){
 const host=$("categoryFilters");host.replaceChildren();
 const categories=[...new Set(products.map(p=>p.categoryName).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
 const options=[{value:"all",label:"All products"},...categories.map(x=>({value:x,label:x}))];
 options.forEach(item=>{const b=el("button","chip"+(activeCategory===item.value?" active":""),item.label);b.type="button";b.setAttribute("aria-pressed",String(activeCategory===item.value));b.addEventListener("click",()=>{activeCategory=item.value;renderCategories();renderProducts();});host.append(b);});
 host.hidden=categories.length===0;
}
function productCard(p){
 const card=el("article","product"),pic=el("div","pic"),name=el("h3","",p.name),meta=el("p","muted",[p.categoryName,...(p.tags||[])].filter(Boolean).join(" · ")||"From "+(store?.name||"this shop")),price=el("div","price",money(p.priceMinor,p.currency||store?.currency)),actions=el("div","product-actions"),add=el("button","btn","Add to basket"),wish=el("button","btn light icon",wishlist.has(p.productId)?"♥":"♡");
 imageNode(p.imageUrl,p.name,pic);const qty=available(p);if(qty!==null){const badge=el("span","stock-badge"+(qty<=0?" out":""),qty>0?(qty+" left"):"Out of stock");pic.append(badge);}
 name.tabIndex=0;name.setAttribute("role","button");name.setAttribute("aria-label","View details for "+p.name);name.addEventListener("click",()=>openDetails(p));name.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();openDetails(p);}});
 add.type="button";add.disabled=qty!==null&&qty<=0;add.textContent=add.disabled?"Out of stock":"Add to basket";add.addEventListener("click",()=>addToCart(p));
 wish.type="button";wish.setAttribute("aria-label",wishlist.has(p.productId)?"Remove from wishlist":"Save to wishlist");wish.setAttribute("aria-pressed",String(wishlist.has(p.productId)));wish.addEventListener("click",()=>toggleWishlist(p,wish));
 actions.append(add,wish);card.append(pic,name,meta,price,el("p","muted",stockLabel(p)),actions);return card;
}
function renderProducts(){
 const query=$("productSearch").value.trim().toLowerCase(),sort=$("sort").value,stockOnly=$("stockFilter").value==="available";
 let rows=products.filter(p=>(p.name+" "+(p.description||"")+" "+(p.categoryName||"")+" "+(p.tags||[]).join(" ")).toLowerCase().includes(query));
 if(activeCategory!=="all")rows=rows.filter(p=>p.categoryName===activeCategory);
 if(stockOnly)rows=rows.filter(p=>!p.trackInventory||available(p)>0);
 if(sort==="price-low")rows.sort((a,b)=>Number(a.priceMinor)-Number(b.priceMinor));
 if(sort==="price-high")rows.sort((a,b)=>Number(b.priceMinor)-Number(a.priceMinor));
 if(sort==="name")rows.sort((a,b)=>a.name.localeCompare(b.name));
 const host=$("products");host.replaceChildren();if(!rows.length)host.append(el("div","empty","No published products match these filters. Try another search or category."));
 else rows.forEach(p=>host.append(productCard(p)));
 $("resultsCount").textContent=rows.length+" of "+products.length+" products";
 $("productCount")&&($("productCount").textContent=products.length+" products");
}
function addToCart(p){
 const qty=available(p),current=cart.get(p.productId)||{...p,quantity:0};
 if(qty!==null&&current.quantity>=qty){window.alert("Only "+qty+" unit(s) are currently available.");return;}
 current.quantity++;cart.set(p.productId,current);renderCart();
}
function renderCart(){
 let count=0,total=0;const host=$("cartItems");host.replaceChildren();
 for(const p of cart.values()){
  count+=p.quantity;total+=Number(p.priceMinor||0)*p.quantity;
  const row=el("div","cartrow"),name=el("b","",p.name),price=el("span","",money(Number(p.priceMinor||0)*p.quantity,p.currency||store?.currency)),controls=el("div","cartquantity"),minus=el("button","btn light","−"),qty=el("span","",String(p.quantity)),plus=el("button","btn light","+"),remove=el("button","btn light","Remove");
  minus.type=plus.type=remove.type="button";minus.disabled=p.quantity<=1;plus.disabled=available(p)!==null&&p.quantity>=available(p);
  minus.setAttribute("aria-label","Decrease "+p.name);plus.setAttribute("aria-label","Increase "+p.name);
  minus.addEventListener("click",()=>{if(p.quantity>1)p.quantity--;renderCart();});
  plus.addEventListener("click",()=>{if(available(p)===null||p.quantity<available(p))p.quantity++;renderCart();});
  remove.addEventListener("click",()=>{cart.delete(p.productId);renderCart();});
  controls.append(minus,qty,plus,remove);row.append(name,price,controls);host.append(row);
 }
 $("openCart").textContent="Basket ("+count+")";$("cartTotal").textContent="Subtotal: "+money(total,store?.currency||"KES");$("checkout").disabled=count===0;
 persistCart();
}
async function toggleWishlist(p,button){
 const token=await window.barkalmoAuth?.getAccessToken?.();
 if(!token){location.assign("/account.html?mode=signin&returnTo="+encodeURIComponent(location.pathname+location.search));return;}
 button.disabled=true;
 try{
  if(wishlist.has(p.productId)){await customerApi.request("/v1/customer/wishlist/"+encodeURIComponent(store.tenantId)+"/"+encodeURIComponent(p.productId),{method:"DELETE"});wishlist.delete(p.productId);}
  else{await customerApi.request("/v1/customer/wishlist",{method:"POST",body:{tenantId:store.tenantId,productId:p.productId}});wishlist.add(p.productId);}
  button.textContent=wishlist.has(p.productId)?"♥":"♡";button.setAttribute("aria-pressed",String(wishlist.has(p.productId)));
 }catch(e){window.alert(e.message||"Wishlist could not be updated.");}
 finally{button.disabled=false;}
}
async function loadReviews(p){
 const host=$("detailReviews");host.replaceChildren(el("p","muted","Loading customer reviews…"));
 try{
  const url=apiBase+"/v1/marketplace/product-reviews?tenantId="+encodeURIComponent(store.tenantId)+"&productId="+encodeURIComponent(p.productId);
  const response=await fetch(url,{headers:{accept:"application/json"}});if(!response.ok)throw new Error("Reviews unavailable");
  const result=await response.json(),summary=result.data?.summary||{},reviews=result.data?.reviews||[];
  host.replaceChildren();
  if(Number(summary.reviewCount)>0)host.append(el("p","", "★ "+Number(summary.averageRating).toFixed(1)+" / 5 · "+summary.reviewCount+" review(s)"));
  else host.append(el("p","muted","No published reviews yet."));
  reviews.slice(0,4).forEach(review=>{const line=el("div","review-line");line.append(el("b","", "★".repeat(Math.max(0,Math.min(5,Number(review.rating)||0)))+" · "+(review.title||"Customer review")),el("p","",review.body||""));host.append(line);});
 }catch{host.replaceChildren(el("p","muted","Customer reviews are temporarily unavailable."));}
}
function openDetails(p){
 activeProduct=p;$("detailName").textContent=p.name;$("detailDescription").textContent=p.description||"Product details are provided by this merchant.";
 $("detailMeta").textContent=[p.categoryName,...(p.tags||[])].filter(Boolean).join(" · ");$("detailPrice").textContent=money(p.priceMinor,p.currency||store.currency);
 $("detailStock").textContent=stockLabel(p);const image=$("detailImage");image.replaceChildren();imageNode(p.imageUrl,p.name,image);
 const add=$("detailAdd"),qty=available(p);add.disabled=qty!==null&&qty<=0;add.textContent=add.disabled?"Out of stock":"Add to basket";
 $("detailWishlist").textContent=wishlist.has(p.productId)?"♥ Saved":"♡ Save";
 $("detailAdd").onclick=()=>{addToCart(p);$("productDialog").classList.remove("open");$("productDialog").setAttribute("aria-hidden","true");};
 $("detailWishlist").onclick=()=>toggleWishlist(p,$("detailWishlist"));
 $("productDialog").classList.add("open");$("productDialog").setAttribute("aria-hidden","false");loadReviews(p);
}
function restoreCart(){
 try{const saved=JSON.parse(localStorage.getItem("barkalmo.cart."+store.slug)||"[]");if(!Array.isArray(saved))return;
  for(const item of saved){const p=products.find(x=>x.productId===item.productId),qty=Number(item.quantity),availableQty=p?available(p):0;
   if(p&&Number.isInteger(qty)&&qty>0&&(availableQty===null||availableQty>0))cart.set(p.productId,{...p,quantity:Math.min(qty,availableQty===null?99:availableQty)});
  }
 }catch{}
}
async function load(){
 if(!slug){$("shopName").textContent="Shop not found";$("shopDescription").textContent="Open a valid merchant shop URL.";return;}
 try{
  const response=await fetch(apiBase+"/v1/marketplace/storefronts/"+encodeURIComponent(slug),{headers:{accept:"application/json"}});
  if(!response.ok)throw new Error("This shop is not published or does not exist.");
  const data=await response.json();store=data.data?.storefront;products=data.data?.products||[];if(!store)throw new Error("This shop is not currently published.");
  if(await window.barkalmoAuth?.getAccessToken?.()){try{const saved=await customerApi.request("/v1/customer/wishlist");wishlist=new Set((saved.data?.items||[]).filter(x=>x.tenantId===store.tenantId).map(x=>x.productId));}catch{wishlist=new Set();}}
  restoreCart();const content=store.content||{},seo=store.seo||{},name=store.merchantName||store.name;
  $("shopName").textContent=content.headline||store.name;$("crumbName").textContent=store.name;$("shopDescription").textContent=content.intro||"Discover products from "+store.name+".";
  $("shopCurrency")&&($("shopCurrency").textContent=store.currency||"KES");$("shopCountry")&&($("shopCountry").textContent=store.countryCode||"");
  $("shopCta").textContent=content.cta||"Shop now";$("shopCta").href="#productSection";$("shopStats").replaceChildren(el("span","",store.currency||"KES"),el("span","",store.countryCode||""),el("span","",products.length+" published products"));
  document.title=(seo.title||store.name)+" | Barkalmo Shop";const meta=document.querySelector('meta[name="description"]');if(meta)meta.content=seo.description||content.intro||"Shop products from "+store.name;
  $("year").textContent=String(new Date().getFullYear());setTheme();renderStoreBranding();renderBusinessProfile();renderCategories();renderProducts();renderCart();
 }catch(error){$("shopName").textContent="Shop unavailable";$("shopDescription").textContent=error.message||"The shop is temporarily unavailable.";$("products").replaceChildren(el("div","empty","This merchant shop is not available yet."));}
}
$("productSearch").addEventListener("input",()=>{ $("search").value=$("productSearch").value;renderProducts();});
$("search").addEventListener("input",()=>{ $("productSearch").value=$("search").value;renderProducts();});
$("searchBtn").addEventListener("click",()=>{$("productSearch").value=$("search").value;renderProducts();$("productSection").scrollIntoView({behavior:"smooth"});});
$("sort").addEventListener("change",renderProducts);$("stockFilter").addEventListener("change",renderProducts);
$("openCart").addEventListener("click",()=>{$("drawer").classList.add("open");$("drawer").setAttribute("aria-hidden","false");});
$("closeCart").addEventListener("click",()=>{$("drawer").classList.remove("open");$("drawer").setAttribute("aria-hidden","true");});
$("drawer").addEventListener("click",e=>{if(e.target.id==="drawer"){$("drawer").classList.remove("open");$("drawer").setAttribute("aria-hidden","true");}});
$("closeDetail").addEventListener("click",()=>{$("productDialog").classList.remove("open");$("productDialog").setAttribute("aria-hidden","true");});
$("productDialog").addEventListener("click",e=>{if(e.target.id==="productDialog"){$("productDialog").classList.remove("open");$("productDialog").setAttribute("aria-hidden","true");}});
document.addEventListener("keydown",e=>{if(e.key==="Escape"){ $("drawer").classList.remove("open");$("productDialog").classList.remove("open");$("drawer").setAttribute("aria-hidden","true");$("productDialog").setAttribute("aria-hidden","true");}});
$("checkout").addEventListener("click",()=>{const items=[...cart.values()].map(p=>({productId:p.productId,variantId:p.variantId||null,quantity:p.quantity}));if(!store||!items.length)return;localStorage.setItem("barkalmo.checkout.cart",JSON.stringify({storefrontSlug:store.slug,items}));location.assign("/customer-checkout.html?store="+encodeURIComponent(store.slug));});
load();
