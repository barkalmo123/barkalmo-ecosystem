const $=id=>document.getElementById(id),el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const host=location.hostname.toLowerCase(),slug=host.endsWith(".barkalmo.co.ke")?host.slice(0,-".barkalmo.co.ke".length):new URLSearchParams(location.search).get("slug");
const api="https://barkalmo-ecosystem-api.onrender.com/v1/marketplace/storefronts/";
const money=(minor,currency)=>new Intl.NumberFormat("en-KE",{style:"currency",currency:currency||"KES"}).format(Number(minor||0)/100);
let store=null,products=[],cart=new Map();
function render(){
 const q=$("productSearch").value.trim().toLowerCase();let rows=products.filter(p=>(p.name+" "+p.description).toLowerCase().includes(q));
 const sort=$("sort").value;if(sort==="price-low")rows.sort((a,b)=>a.priceMinor-b.priceMinor);if(sort==="price-high")rows.sort((a,b)=>b.priceMinor-a.priceMinor);if(sort==="name")rows.sort((a,b)=>a.name.localeCompare(b.name));
 $("products").replaceChildren();if(!rows.length){$("products").append(el("div","empty","No published products match your search."));}
 rows.forEach(p=>{const card=el("article","product"),pic=el("div","pic"),name=el("h3","",p.name),desc=el("p","muted",p.description||"Available from this merchant"),price=el("div","price",money(p.priceMinor,p.currency)),btn=el("button","btn","Add to basket");
 if(p.imageUrl){const img=el("img","");img.src=p.imageUrl;img.alt=p.name;img.loading="lazy";pic.append(img)}else pic.textContent="📦";
 btn.addEventListener("click",()=>{const x=cart.get(p.productId)||{...p,quantity:0};x.quantity++;cart.set(p.productId,x);renderCart();});card.append(pic,name,desc,price,btn);$("products").append(card);});
 $("resultsCount").textContent=rows.length+" products";$("productCount").textContent=products.length+" products";
}
function renderCart(){let count=0,total=0;$("cartItems").replaceChildren();for(const p of cart.values()){count+=p.quantity;total+=p.priceMinor*p.quantity;const row=el("div","cartrow"),name=el("b","",p.name+" × "+p.quantity),price=el("span","",money(p.priceMinor*p.quantity,p.currency));row.append(name,price);$("cartItems").append(row);} $("openCart").textContent="Cart ("+count+")";$("cartTotal").textContent="Subtotal: "+money(total,store?.currency||"KES");}
async function load(){if(!slug){$("shopName").textContent="Shop not found";$("shopDescription").textContent="Open a valid merchant shop URL.";return;}
 try{const r=await fetch(api+encodeURIComponent(slug));if(!r.ok)throw new Error("This shop is not published or does not exist.");const data=await r.json();store=data.data.storefront;products=data.data.products||[];$("shopName").textContent=store.name;$("crumbName").textContent=store.name;$("shopInitial").textContent=(store.name||"B").slice(0,1).toUpperCase();$("shopDescription").textContent=store.description||"Shop products from "+store.name;$("shopCurrency").textContent=store.currency||"KES";$("shopCountry").textContent=store.countryCode||"";document.title=store.name+" | Barkalmo Shop";render();renderCart();}
 catch(e){$("shopName").textContent="Shop unavailable";$("shopDescription").textContent=e.message||"The shop is temporarily unavailable.";$("products").replaceChildren(el("div","empty","This merchant shop is not available yet."));}}
$("productSearch").addEventListener("input",render);$("searchBtn").addEventListener("click",()=>{$("productSearch").value=$("search").value;render();});$("search").addEventListener("keydown",e=>{if(e.key==="Enter"){$("productSearch").value=e.target.value;render();}});
$("openCart").addEventListener("click",()=>$("drawer").classList.add("open"));$("closeCart").addEventListener("click",()=>$("drawer").classList.remove("open"));$("drawer").addEventListener("click",e=>{if(e.target.id==="drawer")$("drawer").classList.remove("open");});load();
