import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

const [html, styles, script] = await Promise.all([
  readFile(new URL("../storefront.html", import.meta.url), "utf8"),
  readFile(new URL("../src/commerce/storefront.css", import.meta.url), "utf8"),
  readFile(new URL("../src/commerce/public-storefront.js", import.meta.url), "utf8")
]);

test("unified merchant storefront exposes advanced responsive shopping controls", () => {
  for (const id of ["search", "productSearch", "sort", "stockFilter", "categoryFilters", "products", "openCart", "drawer", "checkout", "productDialog", "detailReviews", "businessInfo"]) {
    assert.match(html, new RegExp('id="' + id + '"'), "missing storefront control: " + id);
  }
  assert.match(styles, /@media\(max-width:650px\)/);
  assert.match(styles, /prefers-reduced-motion:reduce/);
  assert.match(html, /aria-modal="true"/);
});

test("storefront loads only the published merchant catalogue through the commerce API", () => {
  assert.match(script, /\/v1\/marketplace\/storefronts\//);
  assert.match(script, /data\.data\?\.storefront/);
  assert.match(script, /data\.data\?\.products/);
  assert.match(script, /\/v1\/marketplace\/product-reviews/);
});

test("product discovery supports categories, availability and price sorting", () => {
  assert.match(script, /function renderCategories\(/);
  assert.match(script, /function renderProducts\(/);
  assert.match(script, /activeCategory/);
  assert.match(script, /price-low/);
  assert.match(script, /price-high/);
  assert.match(script, /stockFilter/);
});

test("basket persists per shop and enforces known stock limits before checkout", () => {
  assert.match(script, /barkalmo\.cart\./);
  assert.match(script, /available\(p\)/);
  assert.match(script, /function addToCart\(/);
  assert.match(script, /barkalmo\.checkout\.cart/);
  assert.match(script, /customer-checkout\.html\?store=/);
});

test("wishlist remains authenticated and customer-owned", () => {
  assert.match(script, /\/v1\/customer\/wishlist/);
  assert.match(script, /getAccessToken/);
  assert.match(script, /returnTo=/);
});

test("external merchant images and websites are protocol-validated", () => {
  assert.match(script, /\["https:","http:"\]/);
  assert.match(script, /u\.protocol==="https:"/);
});

test("merchant store builder provides customer-style discovery preview without changing catalogue ownership", async () => {
  const builder = await readFile(new URL("../store-builder.html", import.meta.url), "utf8");
  const builderScript = await readFile(new URL("../src/commerce/store-builder-live.js", import.meta.url), "utf8");
  for (const id of ["previewSearch", "previewCategory", "previewSort", "previewStock", "previewCategoryChips", "previewResultCount", "previewBag"]) {
    assert.match(builder, new RegExp('id="' + id + '"'), "missing builder preview control: " + id);
  }
  assert.match(builderScript, /function renderProducts\(/);
  assert.match(builderScript, /availableQuantity\?\?p\.stockQuantity/);
  assert.match(builderScript, /Preview only: basket interaction is not an order/);
  assert.match(builderScript, /items\[p\.productId\]/, "preview basket quantities must be tracked per product");
  assert.match(builderScript, /Object\.values\(items\)\.reduce/);
  assert.match(builderScript, /\/v1\/merchant\/stores/);
  assert.match(builderScript, /\/design/);
  assert.match(builderScript, /changeReason/);
  assert.match(builder, /id="changeReason"/);
  assert.equal((builder.match(/id="changeReason"/g) || []).length, 1, "design reason control must have a unique ID");
});


test("merchant branding controls are persisted and rendered on the published shop",async()=>{
 const [builder,builderScript,publicScript,api]=await Promise.all([
  readFile(new URL("../store-builder.html",import.meta.url),"utf8"),
  readFile(new URL("../src/commerce/store-builder-live.js",import.meta.url),"utf8"),
  readFile(new URL("../src/commerce/public-storefront.js",import.meta.url),"utf8"),
  readFile(new URL("../src/commerce/merchant-commerce-http.js",import.meta.url),"utf8")
 ]);
 for(const id of ["storeLogoUrl","heroImageUrl","announcement"])assert.match(builder,new RegExp('id="'+id+'"'));
 assert.match(builderScript,/storeLogoUrl:.*heroImageUrl:.*announcement:/s);
 assert.match(api,/content\.storeLogoUrl/);assert.match(api,/content\.heroImageUrl/);assert.match(api,/content\.announcement/);
 assert.match(publicScript,/renderStoreBranding/);assert.match(publicScript,/storeAnnouncement/);
});


test("Business Commerce entry routes merchants using server-verified access",async()=>{
 const [html,script]=await Promise.all([
  readFile(new URL("../digital/business-commerce/index.html",import.meta.url),"utf8"),
  readFile(new URL("../src/commerce/business-commerce-entry.js",import.meta.url),"utf8")
 ]);
 for(const id of ["accountLink","customerWorkspace","merchantWorkspace","merchantApply","workspaceStatus"])assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(html,/business-commerce-entry\.js/);
 assert.match(script,/getAccessToken/);assert.match(script,/\/v1\/merchant\/stores/);
 assert.match(script,/merchantWorkspace.*hidden=true/s);assert.match(script,/merchantWorkspace.*hidden=false/s);
 assert.match(script,/account\.html\?mode=signin/);assert.match(html,/merchant-onboarding\.html/);
});


test("customer marketplace and merchant workspace share server-verified Business Commerce navigation",async()=>{
 const [market,workspace,nav]=await Promise.all([
  readFile(new URL("../business-eshops.html",import.meta.url),"utf8"),
  readFile(new URL("../merchant-workspace.html",import.meta.url),"utf8"),
  readFile(new URL("../src/commerce/business-commerce-nav.js",import.meta.url),"utf8")
 ]);
 assert.match(market,/business-commerce-nav\.js/);
 assert.match(workspace,/business-commerce-nav\.js/);
 for(const href of ["/digital/business-commerce/","/business-eshops.html","/customer-orders.html","/merchant-workspace.html","/merchant-onboarding.html"])assert.ok(nav.includes(href),"missing shared navigation destination: "+href);
 assert.match(nav,/\/v1\/merchant\/stores/);
 assert.match(nav,/getAccessToken/);
 assert.match(nav,/merchant\.hidden=false/);
 assert.match(nav,/merchant\.hidden=true/);
 assert.match(nav,/data-merchant-link/);
});


test("customer checkout basket respects available stock, including active reservations",async()=>{
 const checkout=await readFile(new URL("../customer-checkout.html",import.meta.url),"utf8");
 assert.match(checkout,/function availableStock\(p\)/);
 assert.match(checkout,/p\.availableQuantity\?\?p\.stockQuantity\?\?p\.stockOnHand/);
 assert.match(checkout,/function canAdd\(p\)/);
 assert.match(checkout,/plus\.disabled=!canAdd\(p\)/);
 assert.match(checkout,/Math\.min\(item\.quantity,stock===null\?99:stock\)/);
 assert.match(checkout,/Only .*unit\(s\) are currently available/);
 assert.match(checkout,/\/v1\/checkout\/orders/);
});


test("merchant order actions and customer tracking share the supported fulfilment lifecycle labels",async()=>{
 const [merchant,checkout]=await Promise.all([
  readFile(new URL("../src/commerce/merchant-workspace-live.js",import.meta.url),"utf8"),
  readFile(new URL("../customer-checkout.html",import.meta.url),"utf8")
 ]);
 for(const status of ["new","processing","ready","dispatched","completed","cancelled","returned"]){
  assert.ok(merchant.includes(status+':"')||merchant.includes(status+': "'),"merchant label missing "+status);
  assert.ok(checkout.includes(status+':"')||checkout.includes(status+': "'),"customer label missing "+status);
 }
 for(const action of ["Start processing","Mark ready","Mark dispatched","Complete order"])assert.ok(merchant.includes(action));
 assert.match(checkout,/\["Dispatched",\["dispatched","completed"\]\.includes\(fulfilment\)/);
 assert.match(checkout,/paymentLabel\(order\.paymentStatus\)/);
});


test("customer order history displays readable payment, fulfilment and event labels with notifications",async()=>{
 const page=await readFile(new URL("../customer-orders.html",import.meta.url),"utf8");
 assert.match(page,/const paymentLabel=/);assert.match(page,/const fulfilmentLabel=/);assert.match(page,/function eventLabel\(/);
 for(const label of ["Awaiting payment","Payment verification pending","Order received","Ready for collection","Dispatched","Completed","Partially refunded","Refunded"])assert.ok(page.includes(label),"missing customer-facing label: "+label);
 assert.match(page,/\/v1\/customer\/notifications/);assert.match(page,/\/v1\/customer\/notifications\/read-all/);assert.match(page,/\/v1\/customer\/orders/);assert.match(page,/\/events/);
 assert.match(page,/Mark read/);assert.match(page,/View order/);assert.match(page,/unreadCount/);
});


test("merchant order history presents readable payment and transition labels while preserving transactional customer notifications",async()=>{
 const [merchant,api]=await Promise.all([
  readFile(new URL("../src/commerce/merchant-workspace-live.js",import.meta.url),"utf8"),
  readFile(new URL("../src/commerce/merchant-commerce-http.js",import.meta.url),"utf8")
 ]);
 assert.match(merchant,/function paymentLabel\(/);
 assert.match(merchant,/function merchantEventLabel\(/);
 assert.match(merchant,/paymentLabel\(order\.paymentStatus\)/);
 assert.match(merchant,/merchantEventLabel\(event\)/);
 assert.match(api,/begin/);
 assert.match(api,/commerce:fulfilment:/);
 assert.match(api,/commerce\.notification_outbox/);
 assert.match(api,/commerce\.customer_notifications/);
 assert.match(api,/on conflict\(event_key\) do nothing/);
 assert.match(api,/order-fulfilment-updated/);
 assert.match(api,/merchant_memberships/);
});


test("merchant return transitions enqueue outbox and in-app notifications with a shared idempotency key",async()=>{
 const api=await readFile(new URL("../src/commerce/merchant-commerce-http.js",import.meta.url),"utf8");
 assert.match(api,/const returnEventKey=/);
 assert.match(api,/commerce\.notification_outbox[\s\S]*return_updated/);
 assert.match(api,/commerce\.customer_notifications[\s\S]*return_updated/);
 assert.match(api,/returnEventKey/);
 assert.match(api,/on conflict\(event_key\) do nothing/);
});

test("merchant refund records notify customers and enqueue a delivery event transactionally",async()=>{
 const api=await readFile(new URL("../src/commerce/merchant-commerce-http.js",import.meta.url),"utf8");
 assert.match(api,/const refundEventKey="commerce:refund:"/);
 assert.match(api,/commerce\.notification_outbox[\s\S]*refund_recorded/);
 assert.match(api,/commerce\.customer_notifications[\s\S]*refund_recorded/);
 assert.match(api,/refundEventKey/);
 assert.match(api,/External refund recorded\. Barkalmo has not initiated a payment-provider refund\./);
});


test("first-party module packaging safely handles a route already emitted at its destination",async()=>{
 const packaging=await readFile(new URL("../scripts/package-first-party-modules.js",import.meta.url),"utf8");
 assert.match(packaging,/resolve\(sourcePath\) !== resolve\(destination\)/);
 assert.match(packaging,/resolve\(sourceDirectory\) !== resolve\(destination\)/);
});


test("customer refund history is order-owner scoped and shown separately from merchant refund tools",async()=>{
 const [api,page]=await Promise.all([
  readFile(new URL("../src/commerce/commerce-dispatch.js",import.meta.url),"utf8"),
  readFile(new URL("../customer-orders.html",import.meta.url),"utf8")
 ]);
 assert.match(api,/customerRefunds/);
 assert.match(api,/o\.customer_account_id=\$2/);
 assert.match(api,/r\.refund_amount_minor as "refundAmountMinor"/);
 assert.match(page,/\/v1\/customer\/orders\/.*\/refunds/);
 assert.match(page,/Refund history/);
 assert.match(page,/does not independently confirm payment-provider settlement/);
 assert.match(page,/Return: .*returnLabel/);
});


test("merchant workspace uses the ecosystem API on both supported preview hosts and builder avoids the suspended preview",async()=>{
 const [workspace,builderHtml,builderScript,publicScript]=await Promise.all([
  readFile(new URL("../src/commerce/merchant-workspace-live.js",import.meta.url),"utf8"),
  readFile(new URL("../store-builder.html",import.meta.url),"utf8"),
  readFile(new URL("../src/commerce/store-builder-live.js",import.meta.url),"utf8"),
  readFile(new URL("../src/commerce/public-storefront.js",import.meta.url),"utf8")
 ]);
 assert.match(workspace,/barkalmo-ecosystem-preview\.onrender\.com/);
 assert.match(workspace,/barkalmo-business-commerce-preview\.onrender\.com/);
 assert.match(workspace,/https:\/\/barkalmo-ecosystem-api\.onrender\.com/);
 assert.match(publicScript,/barkalmo-business-commerce-preview\.onrender\.com/);
 assert.doesNotMatch(builderHtml,/id="previewOnRender"/);
 assert.doesNotMatch(builderScript,/barkalmo-ecosystem-preview\.onrender\.com/);
 assert.match(builderHtml,/id="openPublicStore"/);
 assert.match(builderScript,/open\.href=store\.publicUrl/);
});
