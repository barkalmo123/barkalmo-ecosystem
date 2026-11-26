import "../auth/supabase-browser.js";
import "./notification-preferences.js";
const $=id=>document.getElementById(id);
const API=import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com";
const showError=message=>{$("access-state").textContent="Access check unavailable";$("access-state").style.background="#fff0f0";$("access-state").style.color="#9c3e3e";$("notice").classList.add("error");$("notice").textContent=message;};
$("signout").addEventListener("click",async()=>{await window.barkalmoAuth?.signOut?.();location.replace("/account.html");});
(async()=>{
 try{
  if(!window.barkalmoAuth?.isConfigured)throw new Error("Secure sign-in is not configured. Contact the platform administrator.");
  const token=await window.barkalmoAuth.getAccessToken();
  if(!token){location.replace("/account.html?mode=signin&returnTo=%2Fcustomer-dashboard.html");return;}
  const [userResult,response]=await Promise.all([
   window.barkalmoAuth.getUser(),
   fetch(API+"/v1/workspace/home",{headers:{authorization:"Bearer "+token,accept:"application/json"},cache:"no-store"})
  ]);
  if(userResult.error||!userResult.data?.user)throw new Error("Your account session could not be verified. Please sign in again.");
  if(response.status===401){await window.barkalmoAuth.signOut();location.replace("/account.html?mode=signin&returnTo=%2Fcustomer-dashboard.html");return;}
  if(!response.ok)throw new Error("Barkalmo could not verify your workspace permissions right now.");
  const payload=await response.json(),data=payload?.data;
  if(!Array.isArray(data?.workspaces)||!data.workspaces.some(w=>w.id==="customer")){location.replace("/workspace.html");return;}
  const user=userResult.data.user,meta=user.user_metadata||{};
  $("display-name").textContent=typeof meta.display_name==="string"&&meta.display_name.trim()?meta.display_name.trim():user.email?.split("@")[0]||"Barkalmo customer";
  $("email").textContent=user.email||"Verified account";
  $("account-category").textContent=meta.account_type==="business-client"?"Business client category":"Customer category";
  $("access-state").textContent="Customer access verified";
  $("workspace-state").textContent="Customer workspace ready";
  $("workspace-detail").textContent=data.roles.map(r=>r.name).filter(Boolean).join(" · ")||"Customer";

  const api=async(path,options={})=>{const response=await fetch(API+path,{...options,headers:{authorization:"Bearer "+token,accept:"application/json","content-type":"application/json",...(options.headers||{})},cache:"no-store"});const payload=await response.json().catch(()=>({}));if(!response.ok)throw new Error(payload.error?.message||payload.error?.code||"Commerce request failed.");return payload.data||{};};
  const money=(minor,currency="KES")=>new Intl.NumberFormat("en-KE",{style:"currency",currency}).format(Number(minor||0)/100);
  const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
  const ordersHost=$("customerOrders"),wishlistHost=$("customerWishlist"),reviewsHost=$("customerReviews");
  const notificationsHost=$("customerNotifications"),notificationCount=$("notificationCount"),markAllNotificationsRead=$("markAllNotificationsRead");
  document.querySelectorAll("[data-commerce-tab]").forEach(button=>button.addEventListener("click",()=>{document.querySelectorAll("[data-commerce-tab]").forEach(x=>x.classList.toggle("active",x===button));document.querySelectorAll(".commerce-panel").forEach(x=>x.classList.toggle("active",x.id===button.dataset.commerceTab));}));
  async function loadNotifications(){
   notificationsHost.replaceChildren(node("p","muted","Loading notifications…"));
   try{
    const data=await api("/v1/customer/notifications"),items=data.items||[],unread=Number(data.unreadCount||0);
    notificationCount.textContent=String(unread);notificationCount.setAttribute("aria-label",unread+" unread notifications");
    markAllNotificationsRead.disabled=unread===0;notificationsHost.replaceChildren();
    if(!items.length){notificationsHost.append(node("p","muted","You have no order notifications yet. Updates will appear here as you shop."));return;}
    for(const item of items){
     const card=node("article","notification-item"+(item.readAt?"":" unread")),content=node("div",""),actions=node("div","notification-actions");
     content.append(node("h3","",item.title),node("p","",item.body),node("div","notification-meta",(item.storefrontName?item.storefrontName+" · ":"")+"Order "+item.orderId+" · "+new Date(item.createdAt).toLocaleString()));
     if(!item.readAt){const mark=node("button","","Mark read");mark.type="button";mark.addEventListener("click",async()=>{mark.disabled=true;try{await api("/v1/customer/notifications/"+encodeURIComponent(item.notificationId)+"/read",{method:"POST"});await loadNotifications();}catch(error){mark.disabled=false;content.append(node("p","muted",error.message||"Could not update notification."));}});actions.append(mark);}
     const view=document.createElement("a");view.href="/customer-dashboard.html?orderId="+encodeURIComponent(item.orderId)+"#orders";view.textContent="View order";actions.append(view);
     card.append(content,actions);notificationsHost.append(card);
    }
   }catch(error){notificationsHost.replaceChildren(node("p","muted",error.message||"Notifications could not be loaded."));}
  }
  markAllNotificationsRead.addEventListener("click",async()=>{markAllNotificationsRead.disabled=true;try{await api("/v1/customer/notifications/read-all",{method:"POST"});await loadNotifications();}catch(error){markAllNotificationsRead.disabled=false;notificationsHost.prepend(node("p","muted",error.message||"Could not mark notifications as read."));}});
  async function loadOrders(){
   ordersHost.replaceChildren(node("p","muted","Loading your orders…"));
   try{const data=await api("/v1/customer/orders"),items=data.items||[];ordersHost.replaceChildren();
    if(!items.length){ordersHost.append(node("p","muted","No orders have been placed with this account yet."));return;}
    for(const order of items){const card=node("article","commerce-row"),left=node("div",""),right=node("div","");if(new URLSearchParams(location.search).get("orderId")===order.orderId){card.style.borderColor="#6485db";card.style.background="#f7f9ff";card.id="order-"+order.orderId;}left.append(node("h3","",order.storefrontName||"Barkalmo merchant"),node("p","muted","Order "+order.orderId+" · "+new Date(order.createdAt).toLocaleString()),node("p","muted",(order.items||[]).map(x=>x.name+" × "+x.quantity).join(" · ")));right.append(node("strong","",money(order.totalMinor,order.currency)),node("p","muted","Payment: "+order.paymentStatus+" · Fulfilment: "+order.fulfilmentStatus));card.append(left,right);
     const actions=node("div","commerce-actions");for(const item of order.items||[]){const review=node("button","","Review "+item.name);review.type="button";review.addEventListener("click",()=>showReviewForm(card,order,item));actions.append(review);}if(actions.childNodes.length)card.append(actions);ordersHost.append(card);
    }
   }catch(e){ordersHost.replaceChildren(node("p","muted",e.message||"Orders could not be loaded."));}
  }
  function showReviewForm(card,order,item){
   card.querySelector(".review-form")?.remove();const form=node("form","review-form"),rating=node("select",""),title=node("input",""),body=node("textarea",""),submit=node("button","","Submit review");rating.setAttribute("aria-label","Rating");for(let n=5;n>=1;n--){const option=node("option","",n+" stars");option.value=String(n);rating.append(option);}title.placeholder="Review title";title.maxLength=120;body.placeholder="Share your experience (at least 10 characters)";body.minLength=10;body.maxLength=3000;submit.type="submit";form.append(rating,title,body,submit);form.addEventListener("submit",async e=>{e.preventDefault();if(title.value.trim().length<2||body.value.trim().length<10)return;submit.disabled=true;try{await api("/v1/customer/reviews",{method:"POST",body:JSON.stringify({tenantId:order.tenantId,productId:item.productId,orderId:order.orderId,rating:Number(rating.value),title:title.value.trim(),body:body.value.trim()})});form.replaceChildren(node("p","muted","Review submitted for merchant moderation."));await loadReviews();}catch(error){form.prepend(node("p","muted",error.message||"Review could not be submitted."));submit.disabled=false;}});card.append(form);
  }
  async function loadWishlist(){
   wishlistHost.replaceChildren(node("p","muted","Loading your wishlist…"));
   try{const data=await api("/v1/customer/wishlist"),items=data.items||[];wishlistHost.replaceChildren();if(!items.length){wishlistHost.append(node("p","muted","Your wishlist is empty. Save products from the marketplace to see them here."));return;}
    for(const item of items){const row=node("article","commerce-row"),info=node("div",""),actions=node("div","commerce-actions");info.append(node("h3","",item.name),node("p","muted",item.storefrontName||item.storefrontSlug||"Barkalmo shop"),node("strong","",money(item.priceMinor,item.currency)));const remove=node("button","","Remove");remove.addEventListener("click",async()=>{remove.disabled=true;try{await api("/v1/customer/wishlist/"+encodeURIComponent(item.tenantId)+"/"+encodeURIComponent(item.productId),{method:"DELETE"});await loadWishlist();}catch(e){remove.disabled=false;notice(e.message||"Could not remove saved product.");}});actions.append(remove);row.append(info,actions);wishlistHost.append(row);}
   }catch(e){wishlistHost.replaceChildren(node("p","muted",e.message||"Wishlist could not be loaded."));}
  }
  async function loadReviews(){
   reviewsHost.replaceChildren(node("p","muted","Loading your reviews…"));
   try{const data=await api("/v1/customer/reviews"),items=data.items||[];reviewsHost.replaceChildren();if(!items.length){reviewsHost.append(node("p","muted","You have not submitted any product reviews yet."));return;}
    for(const item of items){const row=node("article","commerce-row"),info=node("div","");info.append(node("h3","",item.productName),node("div","rating","★".repeat(item.rating)+"☆".repeat(5-item.rating)),node("p","",item.title),node("p","muted",item.body),node("p","muted","Status: "+item.status));if(item.merchantResponse)info.append(node("p","muted","Merchant response: "+item.merchantResponse));row.append(info);reviewsHost.append(row);}
   }catch(e){reviewsHost.replaceChildren(node("p","muted",e.message||"Reviews could not be loaded."));}
  }
  await Promise.all([loadNotifications(),loadOrders(),loadWishlist(),loadReviews()]);
 }catch(error){showError(error.message||"Could not load your customer workspace.");}
})();