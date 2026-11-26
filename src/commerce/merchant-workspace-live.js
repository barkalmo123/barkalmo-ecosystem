import "../auth/supabase-browser.js";
import {createApiClient} from "../api/client.js";
import {mountBarkalmoSignOut} from "../auth/signout.js";
mountBarkalmoSignOut();
const api=createApiClient({baseUrl:import.meta.env.VITE_BARKALMO_API_BASE_URL||"https://barkalmo-ecosystem-api.onrender.com",getAccessToken:()=>window.barkalmoAuth?.getAccessToken?.()});
const $=id=>document.getElementById(id),el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
function field(label,id,type="text",placeholder=""){const wrap=el("div","field"),l=el("label","",label),input=el("input","field");input.id=id;input.type=type;input.placeholder=placeholder;wrap.append(l,input);return wrap;}
async function renderPayments(accounts,stores){
 const section=$("payments");section.replaceChildren();
 const head=el("div","heading"),left=el("div","");left.append(el("div","eyebrow","MERCHANT PAYMENT SETUP"),el("h1","","Your payment methods"),el("p","","Add your own M-Pesa Till, Paybill or Daraja STK Push credentials. Provider secrets are encrypted on the server."));head.append(left);section.append(head);
 const panel=el("div","card");panel.style.marginTop="18px";
 if(!stores.length){panel.append(el("p","muted","Your business must be approved before payment accounts can be configured."));section.append(panel);return;}
 const grid=el("div","formgrid"),storeWrap=el("div","field full"),storeLabel=el("label","","Business"),storeSelect=el("select","search");storeSelect.id="merchantPaymentTenant";
 stores.forEach(s=>{const o=el("option","",s.merchantName+" · "+s.name);o.value=s.tenantId;storeSelect.append(o);});storeWrap.append(storeLabel,storeSelect);
 const methodWrap=el("div","field"),methodLabel=el("label","","M-Pesa payment method"),method=el("select","search");method.id="merchantPaymentMethod";[["till","M-Pesa Till (customer pays manually)"],["paybill","M-Pesa Paybill (customer pays manually)"],["daraja_stk","Daraja API · STK Push (request payment on phone)"]].forEach(([v,l])=>{const o=el("option","",l);o.value=v;method.append(o);});methodWrap.append(methodLabel,method);
 const typeWrap=el("div","field"),typeLabel=el("label","","Daraja STK transaction type"),transactionType=el("select","search");[["CustomerPayBillOnline","Paybill"],["CustomerBuyGoodsOnline","Buy Goods / Till"]].forEach(([v,l])=>{const o=el("option","",l);o.value=v;transactionType.append(o);});typeWrap.append(typeLabel,transactionType);const shortcode=field("Till / Paybill shortcode","merchantShortcode","text","e.g. 123456"),display=field("Account display name","merchantPaymentName","text","My business M-Pesa"),reference=field("Account number / reference (Paybill)","merchantPaymentReference","text","Optional account number");
 const environmentWrap=el("div","field"),envLabel=el("label","","Daraja environment"),environment=el("select","search");environment.id="merchantDarajaEnvironment";[["sandbox","Sandbox / test"],["production","Production"]].forEach(([v,l])=>{const o=el("option","",l);o.value=v;environment.append(o);});environmentWrap.append(envLabel,environment);
 const credentials=el("div","formgrid");credentials.id="darajaCredentials";const consumerKey=field("Daraja consumer key","darajaConsumerKey","text","Consumer key"),consumerSecret=field("Daraja consumer secret","darajaConsumerSecret","password","Consumer secret"),passkey=field("Daraja STK passkey","darajaPasskey","password","Lipa Na M-Pesa passkey");credentials.append(consumerKey,consumerSecret,passkey);
 const save=el("button","btn","Save payment method");save.type="button";save.addEventListener("click",async()=>{
  if(!storeSelect.value||!shortcode.querySelector("input").value.trim()){return notice("Choose your business and enter the M-Pesa shortcode.");}
  save.disabled=true;
  const payload={tenantId:storeSelect.value,method:method.value,shortcode:shortcode.querySelector("input").value.trim(),displayName:display.querySelector("input").value.trim()||"M-Pesa",accountReference:reference.querySelector("input").value.trim(),environment:environment.value,transactionType:transactionType.value};
  if(method.value==="daraja_stk"){payload.consumerKey=consumerKey.querySelector("input").value;payload.consumerSecret=consumerSecret.querySelector("input").value;payload.passkey=passkey.querySelector("input").value;}
  try{await api.request("/v1/merchant/payment-accounts",{method:"POST",body:payload});[consumerKey,consumerSecret,passkey].forEach(x=>x.querySelector("input").value="");notice("Payment method saved securely. It remains disabled until provider verification is completed.");await loadPayments();}
  catch(e){notice(e.message||"Could not save payment method.");}
  finally{save.disabled=false;}
 });
 const note=el("p","footnote","M-Pesa Till and Paybill details are displayed as customer payment instructions. Daraja credentials are encrypted at rest and never returned to the browser. No payment will be initiated until verification, callback validation and provider activation are complete.");
 const list=el("div","card");list.style.marginTop="16px";list.append(el("h2","","Configured payment methods"));const rows=el("div","list");
 accounts.forEach(a=>{const r=el("div","listrow"),name=el("b","",a.displayName+" · "+a.method.replace("_"," ").toUpperCase()),state=el("span","pill amber",a.enabled&&a.status==="verified"?"Enabled":"Not verified / disabled");r.append(name,state);rows.append(r);});
 if(!accounts.length)rows.append(el("p","muted","No merchant payment accounts have been added yet."));
 list.append(rows);grid.append(storeWrap,methodWrap,typeWrap,shortcode,display,reference,environmentWrap);panel.append(grid,credentials,save,note);section.append(panel,list);await renderFulfilmentPolicies(section,stores);
 const toggle=()=>{credentials.classList.toggle("hidden",method.value!=="daraja_stk");typeWrap.classList.toggle("hidden",method.value!=="daraja_stk");};method.addEventListener("change",toggle);toggle();
}
let liveProducts=[],liveOrders=[];
function renderOverview(){
 const host=$("merchantOverviewStats");if(!host)return;
 const metrics=[["Business shops",stores.length],["Products",liveProducts.length],["Orders",liveOrders.length],["Awaiting payment",liveOrders.filter(x=>["unpaid","pending"].includes(x.paymentStatus)).length]];
 host.replaceChildren(...metrics.map(([label,value])=>{const card=el("div","stat");card.append(el("small","",label),el("strong","",String(value)));return card;}));
 const identity=$("merchantIdentity");if(identity)identity.textContent=stores[0]?.merchantName||"Merchant account";
}
function notice(message){const n=$("merchantLiveNotice");if(n)n.textContent=message;else{const x=el("div","notice info",message);$("payments").prepend(x);x.id="merchantLiveNotice";}}
let stores=[];

async function renderFulfilmentPolicies(section,stores){
 const card=el("div","card");card.style.marginTop="18px";card.append(el("div","eyebrow","CHECKOUT CONFIGURATION"),el("h2","","Shipping and tax policies"),el("p","muted","Configure delivery zones, collection availability and your business tax status. Checkout remains unavailable until both policies are saved."));
 const store=el("select","search");stores.forEach(s=>{const o=el("option","",s.name);o.value=s.tenantId;store.append(o);});
 const zoneName=field("Shipping zone name","shippingZoneName","text","Kenya mainland"),countries=field("Country codes (comma separated)","shippingCountries","text","KE"),rate=field("Delivery rate (KES)","shippingRate","number","250"),threshold=field("Free delivery from (KES, optional)","shippingThreshold","number","5000"),allow=el("input","");allow.type="checkbox";
 const collection=el("label","field");collection.append(allow,el("span","","Allow customer collection / pickup"));
 const shipReason=field("Reason for shipping policy","shippingReason","text","Merchant delivery terms approved");
 const shipButton=el("button","btn","Save shipping zone");shipButton.type="button";shipButton.addEventListener("click",async()=>{const amount=Number(rate.querySelector("input").value),thresholdValue=threshold.querySelector("input").value;const countryList=countries.querySelector("input").value.split(",").map(x=>x.trim().toUpperCase()).filter(Boolean);if(!Number.isFinite(amount)||amount<0||!shipReason.querySelector("input").value.trim()||shipReason.querySelector("input").value.trim().length<12){notice("Enter a valid shipping rate and a reason of at least 12 characters.");return;}shipButton.disabled=true;try{await api.request("/v1/merchant/fulfilment-policies/shipping-zones",{method:"POST",body:{tenantId:store.value,zoneName:zoneName.querySelector("input").value,countries:countryList,rateMinor:Math.round(amount*100),currency:(stores.find(x=>x.tenantId===store.value)?.currency||"KES"),freeShippingThresholdMinor:thresholdValue?Math.round(Number(thresholdValue)*100):null,allowCollection:allow.checked,reason:shipReason.querySelector("input").value.trim()}});notice("Shipping zone saved. Customer delivery quotes will use this policy.");await refresh();}catch(e){notice(e.message||"Shipping policy could not be saved.");}finally{shipButton.disabled=false;}});
 const taxRegistered=el("input","");taxRegistered.type="checkbox";taxRegistered.checked=false;const taxLabel=el("label","field");taxLabel.append(taxRegistered,el("span","","Business is registered to collect tax"));
 const taxName=field("Tax name","merchantTaxName","text","VAT"),taxRate=field("Tax rate (%)","merchantTaxRate","number","0"),taxReason=field("Reason for tax policy","merchantTaxReason","text","Business tax status confirmed");
 const taxButton=el("button","btn","Save tax policy");taxButton.type="button";taxButton.addEventListener("click",async()=>{const rateValue=Number(taxRate.querySelector("input").value);if(!Number.isFinite(rateValue)||rateValue<0||rateValue>30||taxReason.querySelector("input").value.trim().length<12){notice("Enter a valid tax rate and a reason of at least 12 characters.");return;}taxButton.disabled=true;try{const s=stores.find(x=>x.tenantId===store.value);await api.request("/v1/merchant/fulfilment-policies/tax",{method:"POST",body:{tenantId:store.value,countryCode:s?.countryCode||"KE",currency:s?.currency||"KES",taxRegistered:taxRegistered.checked,taxName:taxName.querySelector("input").value||"VAT",ratePercent:taxRegistered.checked?rateValue:0,applyToShipping:false,reason:taxReason.querySelector("input").value.trim()}});notice("Tax status saved. Checkout can now calculate the merchant's tax policy.");await refresh();}catch(e){notice(e.message||"Tax policy could not be saved.");}finally{taxButton.disabled=false;}});
 const grid=el("div","formgrid");grid.append(store,zoneName,countries,rate,threshold,collection,shipReason);card.append(el("h3","","Delivery setup"),grid,shipButton);
 const taxGrid=el("div","formgrid");taxGrid.append(taxLabel,taxName,taxRate,taxReason);card.append(el("h3","","Tax setup"),taxGrid,taxButton);
 const current=el("div","muted");card.append(current);section.append(card);
 async function refresh(){try{const r=await api.request("/v1/merchant/fulfilment-policies?tenantId="+encodeURIComponent(store.value));const d=r.data||{};current.textContent="Saved zones: "+(d.shippingZones||[]).length+" · Tax policies: "+(d.taxPolicies||[]).length+" · Collection: "+((d.shippingProfiles||[]).some(x=>x.allowCollection)?"enabled":"not enabled");}catch(e){current.textContent=e.message||"Saved policies could not be loaded.";}}
 store.addEventListener("change",refresh);await refresh();
}

async function loadPayments(){
 const [s,a]=await Promise.all([api.request("/v1/merchant/stores"),api.request("/v1/merchant/payment-accounts")]);
 stores=s.data?.items||[];renderOverview();await renderPayments(a.data?.items||[],stores);
 const storeSection=$("store");if(storeSection){let banner=$("merchantPublicUrl");if(!banner){banner=el("div","notice info");banner.id="merchantPublicUrl";storeSection.prepend(banner);}const live=stores[0];banner.textContent=live?.publicUrl?"Your shop URL: "+live.publicUrl+" · Status: "+live.status:"Your shop URL will appear here after your business is approved and its storefront is provisioned.";}
}

async function loadProducts(){
 const section=$("products");if(!section||!stores.length)return;
 section.replaceChildren();const head=el("div","heading"),title=el("div","");title.append(el("div","eyebrow","LIVE PRODUCT CATALOGUE"),el("h1","","Products and listings"),el("p","","Create products, add product images and submit listings for publication review."));head.append(title);section.append(head);
 const selectWrap=el("div","field"),label=el("label","","Storefront"),select=el("select","search");stores.forEach(s=>{const o=el("option","",s.name+" · "+s.status);o.value=s.storefrontId;select.append(o);});selectWrap.append(label,select);section.append(selectWrap);
 const form=el("div","card");form.style.margin="14px 0";form.append(el("h2","","Add a product"));
 const grid=el("div","formgrid");const name=field("Product name","liveProductName","text","e.g. Wireless headphones"),price=field("Price (KES)","liveProductPrice","number","2500"),sku=field("SKU (optional)","liveProductSku","text","SKU-001"),category=field("Product category","liveProductCategory","text","e.g. Electronics"),tags=field("Search tags (comma separated)","liveProductTags","text","phone, accessories, wireless"),seoTitle=field("Product SEO title (optional)","liveProductSeoTitle","text","Search result title"),image=field("Product image HTTPS URL (optional)","liveProductImage","url","https://…"),stock=field("Opening stock quantity","liveProductStock","number","0");
 const descWrap=el("div","field full"),descLabel=el("label","","Description"),desc=el("textarea","field");desc.id="liveProductDescription";desc.placeholder="Product details, features and specifications";descWrap.append(descLabel,desc);const seoDescWrap=el("div","field full"),seoDescLabel=el("label","","Product SEO description (optional)"),seoDesc=el("textarea","field");seoDesc.id="liveProductSeoDescription";seoDesc.maxLength=160;seoDesc.placeholder="A concise search description (up to 160 characters)";seoDescWrap.append(seoDescLabel,seoDesc);
 const save=el("button","btn","Save product draft");save.type="button";save.addEventListener("click",async()=>{const n=name.querySelector("input").value.trim(),p=Number(price.querySelector("input").value);if(!n||!Number.isFinite(p)||p<0){notice("Enter a product name and a valid price.");return;}save.disabled=true;
  const slug=n.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
  try{await api.request("/v1/merchant/stores/"+encodeURIComponent(select.value)+"/products",{method:"POST",body:{name:n,slug,description:desc.value,sku:sku.querySelector("input").value,categoryName:category.querySelector("input").value.trim()||null,tags:tags.querySelector("input").value.split(",").map(x=>x.trim()).filter(Boolean),seo:{title:seoTitle.querySelector("input").value.trim(),description:seoDesc.value.trim()},imageUrl:image.querySelector("input").value||null,priceMinor:Math.round(p*100),stockQuantity:Number(stock.querySelector("input").value||0)}});notice("Product draft saved. Submit it for review when ready.");[name,price,sku,category,tags,seoTitle,image,stock].forEach(x=>x.querySelector("input").value="");desc.value="";seoDesc.value="";await renderProductRows(select.value);}
  catch(e){notice(e.message||"Could not save product.");}finally{save.disabled=false;}
 });
 grid.append(name,price,sku,category,tags,seoTitle,image,stock,descWrap,seoDescWrap);form.append(grid,save);section.append(form);
 const list=el("div","card");list.append(el("h2","","Your products"));const table=el("div","tablewrap");table.id="liveMerchantProductRows";list.append(table);section.append(list);
 select.addEventListener("change",()=>renderProductRows(select.value));await renderProductRows(select.value);
}
async function renderProductRows(storefrontId){
 const host=$("liveMerchantProductRows");if(!host)return;host.replaceChildren(el("p","muted","Loading products…"));
 try{const result=await api.request("/v1/merchant/stores/"+encodeURIComponent(storefrontId)+"/products"),items=result.data?.items||[];liveProducts=items;renderOverview();
  host.replaceChildren();if(!items.length){host.append(el("p","muted","No products yet. Add your first product above."));return;}
  const table=el("table",""),thead=el("thead",""),tr=el("tr","");["Product","Category","Tags","Price","Stock","Status","Action"].forEach(x=>tr.append(el("th","",x)));thead.append(tr);table.append(thead);const tbody=el("tbody","");
  for(const p of items){const row=el("tr","");row.append(el("td","",p.name),el("td","",p.categoryName||"—"),el("td","",(p.tags||[]).join(", ")||"—"),el("td","",new Intl.NumberFormat("en-KE",{style:"currency",currency:p.currency||"KES"}).format(p.priceMinor/100)),el("td","",p.trackInventory?String(p.stockQuantity??0):"Not tracked"),el("td","",p.status));const cell=el("td","");if(p.status==="draft"){const submit=el("button","btn light","Submit for review");submit.addEventListener("click",async()=>{submit.disabled=true;try{await api.request("/v1/merchant/products/"+encodeURIComponent(p.productId)+"/submit",{method:"POST",body:{}});notice("Product submitted for administrator review.");await renderProductRows(storefrontId);}catch(e){notice(e.message||"Could not submit product.");submit.disabled=false;}});cell.append(submit);}else cell.textContent="—";if(p.variantId){const delta=el("input","reason");delta.type="number";delta.placeholder="Stock +/-";const why=el("input","reason");why.placeholder="Adjustment reason";const adjust=el("button","btn light","Adjust stock");adjust.addEventListener("click",async()=>{const n=Number(delta.value);if(!Number.isInteger(n)||n===0||why.value.trim().length<12){notice("Enter a non-zero whole stock adjustment and a reason of at least 12 characters.");return;}adjust.disabled=true;try{await api.request("/v1/merchant/products/"+encodeURIComponent(p.productId)+"/stock",{method:"POST",body:{quantityDelta:n,reason:why.value.trim()}});notice("Inventory adjusted.");await renderProductRows(storefrontId);}catch(e){notice(e.message||"Stock adjustment failed.");adjust.disabled=false;}});cell.append(delta,why,adjust);}row.append(cell);tbody.append(row);}
  table.append(tbody);host.append(table);
 }catch(e){host.replaceChildren(el("p","muted",e.message||"Products could not be loaded."));}
}


async function loadOrders(){
 const section=$("orders");if(!section)return;
 section.replaceChildren();const head=el("div","heading"),title=el("div","");title.append(el("div","eyebrow","MERCHANT SALES"),el("h1","","Customer orders"),el("p","","Orders are loaded from the commerce database. Fulfilment actions are blocked until payment is confirmed."));head.append(title);section.append(head);
 const host=el("div","card");host.append(el("h2","","Recent orders"));const rows=el("div","tablewrap");rows.id="merchantOrderRows";host.append(rows);section.append(host);
 try{const result=await api.request("/v1/merchant/orders"),items=result.data?.items||[];liveOrders=items;renderOverview();rows.replaceChildren();
  if(!items.length){rows.append(el("p","muted","No customer orders have been placed yet."));return;}
  const table=el("table",""),thead=el("thead",""),tr=el("tr","");["Order","Items","Total","Payment","Fulfilment","Action"].forEach(x=>tr.append(el("th","",x)));thead.append(tr);table.append(thead);const tbody=el("tbody","");
  for(const order of items){const row=el("tr",""),itemsText=(order.items||[]).map(x=>x.productName+" × "+x.quantity).join(", ");row.append(el("td","",order.orderId),el("td","",itemsText),el("td","",new Intl.NumberFormat("en-KE",{style:"currency",currency:order.currency||"KES"}).format(order.totalMinor/100)),el("td","",order.paymentStatus),el("td","",order.fulfilmentStatus));
   const cell=el("td","");const details=el("button","btn light","Order details");details.type="button";details.addEventListener("click",()=>{const existing=Array.from(tbody.querySelectorAll("tr")).find(x=>x.dataset.orderDetails===order.orderId);if(existing){existing.remove();details.textContent="Order details";return;}const detailRow=el("tr","");detailRow.dataset.orderDetails=order.orderId;const detailCell=el("td","");detailCell.colSpan=6;const panel=el("div","card");panel.style.margin="8px 0";panel.append(el("h3","","Customer and delivery details"));const address=order.deliveryAddress||{};const detailRows=[["Customer",order.customerName||"Not recorded"],["Email",order.customerEmail||"Not recorded"],["Phone",order.customerPhone||"Not recorded"],["Delivery method",order.deliveryMethod==="collection"?"Customer collection":"Delivery"],["Address",[address.addressLine,address.locality,address.postalCode,address.countryCode].filter(Boolean).join(", ")||"Not recorded"],["Delivery instructions",order.deliveryInstructions||"None provided"],["Order placed",order.createdAt?new Date(order.createdAt).toLocaleString():"—"]];for(const [label,value] of detailRows){const line=el("p","muted");line.append(el("b","",label+": "),document.createTextNode(String(value)));panel.append(line);}panel.append(el("h3","","Order line items"));for(const item of order.items||[]){panel.append(el("p","muted",(item.productName||"Product")+(item.sku?" · SKU "+item.sku:"")+" · Qty "+item.quantity+" · Unit "+new Intl.NumberFormat("en-KE",{style:"currency",currency:item.currency||order.currency||"KES"}).format(Number(item.unitPriceMinor||0)/100)+" · Line "+new Intl.NumberFormat("en-KE",{style:"currency",currency:item.currency||order.currency||"KES"}).format(Number(item.lineTotalMinor||0)/100)));}panel.append(el("p","muted","Subtotal: "+new Intl.NumberFormat("en-KE",{style:"currency",currency:order.currency||"KES"}).format(order.subtotalMinor/100)+" · Tax: "+new Intl.NumberFormat("en-KE",{style:"currency",currency:order.currency||"KES"}).format(order.taxMinor/100)+" · Delivery: "+new Intl.NumberFormat("en-KE",{style:"currency",currency:order.currency||"KES"}).format(order.shippingMinor/100)));detailCell.append(panel);detailRow.append(detailCell);row.after(detailRow);details.textContent="Hide details";});cell.append(details);const next={new:"processing",processing:"ready",ready:"dispatched",dispatched:"completed"}[order.fulfilmentStatus];
   if(next&&order.paymentStatus==="paid"){const reason=el("input","reason");reason.placeholder="Reason for status change";const button=el("button","btn","Mark "+next);button.addEventListener("click",async()=>{if(reason.value.trim().length<12){notice("Enter a reason of at least 12 characters.");return;}button.disabled=true;try{await api.request("/v1/merchant/orders/"+encodeURIComponent(order.orderId)+"/fulfilment",{method:"PATCH",body:{fulfilmentStatus:next,reason:reason.value.trim()}});notice("Order fulfilment updated.");await loadOrders();}catch(e){notice(e.message||"Order update failed.");button.disabled=false;}});cell.append(reason,button);}
   else cell.textContent=order.paymentStatus==="paid"?"No further fulfilment action":"Awaiting verified payment";row.append(cell);tbody.append(row);
  }

  table.append(tbody);rows.append(table);
  const reviewCard=el("div","card");reviewCard.style.marginTop="18px";reviewCard.append(el("h2","","M-Pesa receipt verification"),el("p","muted","Confirm the receipt in your M-Pesa business statement before accepting. Only accepted receipts mark an order as paid."));
  const receiptHost=el("div","tablewrap");reviewCard.append(receiptHost);section.append(reviewCard);
  try{
   const receipts=await api.request("/v1/merchant/payment-submissions"),pending=receipts.data?.items||[];receiptHost.replaceChildren();
   if(!pending.length)receiptHost.append(el("p","muted","No M-Pesa receipts have been submitted."));
   else{
    const rt=el("table",""),rh=el("thead",""),rr=el("tr","");["Order","Receipt","Method","Amount","Status","Review"].forEach(x=>rr.append(el("th","",x)));rh.append(rr);rt.append(rh);const rb=el("tbody","");
    for(const receipt of pending){const row=el("tr","");row.append(el("td","",receipt.orderId),el("td","",receipt.providerReference),el("td","",receipt.method.toUpperCase()),el("td","",new Intl.NumberFormat("en-KE",{style:"currency",currency:receipt.currency||"KES"}).format(receipt.amountMinor/100)),el("td","",receipt.status));const action=el("td","");if(receipt.status==="pending"){const reason=el("input","reason");reason.placeholder="Verification reason (12+ chars)";for(const [status,label] of [["accepted","Confirm paid"],["rejected","Reject receipt"]]){const button=el("button","btn",label);button.style.margin="3px";button.addEventListener("click",async()=>{if(reason.value.trim().length<12){notice("Enter a review reason of at least 12 characters.");return;}button.disabled=true;try{await api.request("/v1/merchant/payment-submissions/"+encodeURIComponent(receipt.submissionId),{method:"PATCH",body:{status,reason:reason.value.trim()}});notice(status==="accepted"?"Receipt verified. Order is now marked paid.":"Receipt rejected.");await loadOrders();}catch(e){notice(e.message||"Receipt review failed.");button.disabled=false;}});action.append(button);}action.prepend(reason);}else action.textContent=receipt.reviewNote||"Reviewed";row.append(action);rb.append(row);}
    rt.append(rb);receiptHost.append(rt);
   }
  }catch(e){receiptHost.append(el("p","muted",e.message||"Payment receipt queue unavailable."));}

 }catch(e){rows.replaceChildren(el("p","muted",e.message||"Orders could not be loaded."));}
}


async function loadReviews(){
 const section=$("reviews");if(!section)return;section.replaceChildren();
 const head=el("div","heading"),title=el("div","");title.append(el("div","eyebrow","CUSTOMER FEEDBACK"),el("h1","","Product reviews"),el("p","","Review verified customer feedback, publish appropriate reviews and respond as the merchant."));head.append(title);section.append(head);
 const toolbar=el("div","toolbar"),filter=el("select","search");[["pending","Pending moderation"],["published","Published"],["rejected","Rejected"],["hidden","Hidden"],["all","All reviews"]].forEach(([v,l])=>{const o=el("option","",l);o.value=v;filter.append(o);});toolbar.append(filter);section.append(toolbar);
 const host=el("div","list");section.append(host);
 async function refresh(){
  host.replaceChildren(el("p","muted","Loading customer reviews…"));
  try{const result=await api.request("/v1/merchant/reviews?status="+encodeURIComponent(filter.value));const items=result.data?.items||[];host.replaceChildren();
   if(!items.length){host.append(el("div","card empty","No reviews in this moderation view."));return;}
   for(const review of items){const card=el("article","card");card.append(el("div","eyebrow",review.productName||"Product review"),el("h3","",review.title),el("div","pill", "★".repeat(review.rating)+" · "+review.status),el("p","",review.body),el("p","muted","Order "+review.orderId+" · "+new Date(review.createdAt).toLocaleString()));
    const response=el("textarea","search");response.style.width="100%";response.style.minHeight="70px";response.maxLength=2000;response.placeholder="Optional public response to the customer";response.value=review.merchantResponse||"";
    const actions=el("div","actions");
    for(const [status,label] of [["published","Publish"],["rejected","Reject"],["hidden","Hide"]]){const button=el("button","btn light",label);button.type="button";button.addEventListener("click",async()=>{button.disabled=true;try{await api.request("/v1/merchant/reviews",{method:"PATCH",body:{reviewId:review.reviewId,status,merchantResponse:response.value.trim()||null}});notice("Review updated: "+status+".");await refresh();}catch(e){notice(e.message||"Review moderation failed.");button.disabled=false;}});actions.append(button);}
    card.append(response,actions);host.append(card);
   }
  }catch(e){host.replaceChildren(el("p","muted",e.message||"Product reviews could not be loaded."));}
 }
 filter.addEventListener("change",refresh);await refresh();
}
document.querySelectorAll("[data-tab]").forEach(button=>button.addEventListener("click",()=>{document.querySelectorAll("[data-tab]").forEach(x=>x.classList.toggle("active",x===button));document.querySelectorAll(".section").forEach(section=>section.classList.toggle("active",section.id===button.dataset.tab));const crumb=$("crumbName");if(crumb)crumb.textContent=button.textContent.trim();}));
async function start(){const token=await window.barkalmoAuth?.getAccessToken?.();if(!token){location.replace("/account.html?mode=signin&returnTo=%2Fmerchant-workspace.html");return;}try{await loadPayments();await loadProducts();await loadOrders();await loadReviews();}catch(e){notice(e.message||"Merchant workspace data is unavailable.");}}
start();
