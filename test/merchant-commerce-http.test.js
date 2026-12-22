import test from "node:test";
import assert from "node:assert/strict";
import {createMerchantCommerceDispatch} from "../src/commerce/merchant-commerce-http.js";

const route={id:"merchant-commerce-api",productId:"business-eshops"};
const request=(method,pathname,body,identity={subject:"merchant-account"})=>({method,pathname,body:body===undefined?null:new TextEncoder().encode(JSON.stringify(body)),identity,requestId:"request-123456"});

test("merchant storefront list is scoped to the verified account",async()=>{
 let sql,values;const pool={query:async(q,v)=>{sql=q;values=v;return {rows:[]};}};
 const dispatch=createMerchantCommerceDispatch({pool});
 const response=await dispatch(route,request("GET","/v1/merchant/stores"));
 assert.equal(response.status,200);assert.equal(values[0],"merchant-account");
 assert.match(sql,/owner_account_id=\$1/);assert.match(sql,/merchant_memberships/);
});

test("merchant can create a draft storefront only under an active owned or managed tenant",async()=>{
 let sql,values;const pool={query:async(q,v)=>{sql=q;values=v;return {rows:[{storefrontId:"store-123",tenantId:"tenant-123",slug:"my-shop",name:"My Shop",status:"draft"}]};}};
 const dispatch=createMerchantCommerceDispatch({pool,idFactory:()=>"store-123"});
 const response=await dispatch(route,request("POST","/v1/merchant/stores",{tenantId:"tenant-123",name:"My Shop",slug:"My-Shop"}));
 assert.equal(response.status,201);assert.equal(values[1],"tenant-123");assert.equal(values[5],"merchant-account");
 assert.match(sql,/t.status='active'/);assert.match(sql,/merchant_memberships/);
});

test("merchant cannot create a storefront outside their approved tenant scope",async()=>{
 const pool={query:async()=>({rows:[]})};const dispatch=createMerchantCommerceDispatch({pool});
 const response=await dispatch(route,request("POST","/v1/merchant/stores",{tenantId:"other-tenant",name:"Other Shop",slug:"other-shop"}));
 assert.equal(response.status,403);assert.equal((await response.json()).error.code,"MERCHANT_ACCESS_DENIED");
});

test("merchant saves a live storefront design with an audited transaction",async()=>{
 const statements=[];
 const client={query:async(sql)=>{statements.push(sql);if(sql.includes("select s.storefront_id"))return {rows:[{storefront_id:"store-123",tenant_id:"tenant-123",name:"Old Shop",theme_id:"lilac",content:{},seo:{},status:"draft"}]};if(sql.includes("update commerce.storefronts set name="))return {rows:[{storefrontId:"store-123",slug:"my-shop",name:"My Shop",subdomain:"my-shop",themeId:"warm",content:{headline:"Everyday goods",intro:"Products for every home",cta:"Shop now"},seo:{title:"My Shop",description:"Shop everyday goods"},status:"draft",updatedAt:"now"}]};return {rows:[]};},release(){}};
 const dispatch=createMerchantCommerceDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
 const response=await dispatch(route,request("PATCH","/v1/merchant/stores/store-123/design",{name:"My Shop",headline:"Everyday goods",intro:"Products for every home",cta:"Shop now",themeId:"warm",seoTitle:"My Shop",seoDescription:"Shop everyday goods",reason:"Refresh storefront identity"}));
 const result=await response.json();
 assert.equal(response.status,200);assert.equal(result.data.storefront.themeId,"warm");
 assert.ok(statements.some(x=>x.includes("insert into commerce.merchant_audit_events")));assert.ok(statements.includes("commit"));
});
test("merchant storefront design rejects unsafe themes and unknown fields",async()=>{
 const client={query:async(sql)=>sql.includes("select s.storefront_id")?{rows:[{storefront_id:"store-123",tenant_id:"tenant-123",name:"Old Shop",theme_id:"lilac",content:{},seo:{},status:"draft"}]}:{rows:[]},release(){}};
 const dispatch=createMerchantCommerceDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
 const response=await dispatch(route,request("PATCH","/v1/merchant/stores/store-123/design",{themeId:"<script>",reason:"Change theme selection"}));
 const result=await response.json();
 assert.equal(response.status,400);assert.equal(result.error.code,"INVALID_THEME");
});

test("merchant product creation assigns a tenant-owned category, search tags and opening stock",async()=>{
 const statements=[];let seq=0;
 const client={query:async(sql)=>{statements.push(sql);if(sql.includes("select s.tenant_id"))return {rows:[{tenant_id:"tenant-123",default_currency:"KES"}]};if(sql.includes("insert into commerce.product_categories"))return {rows:[{category_id:"category-1"}]};if(sql.includes("insert into commerce.products"))return {rows:[{productId:"product-1",tenantId:"tenant-123",storefrontId:"store-123",name:"Wireless headphones",slug:"wireless-headphones",description:"Bluetooth audio",currency:"KES",priceMinor:250000,imageUrl:null,categoryId:"category-1",status:"draft"}]};if(sql.includes("insert into commerce.product_tags"))return {rows:[{tag_id:"tag-1"}]};return {rows:[]};},release(){}};
 const dispatch=createMerchantCommerceDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client},idFactory:()=>("id-"+(++seq))});
 const response=await dispatch(route,request("POST","/v1/merchant/stores/store-123/products",{name:"Wireless headphones",slug:"wireless-headphones",description:"Bluetooth audio",priceMinor:250000,stockQuantity:12,categoryName:"Electronics",tags:["Bluetooth","audio"]}));
 const result=await response.json();
 assert.equal(response.status,201);assert.equal(result.data.product.categoryName,"Electronics");assert.deepEqual(result.data.product.tags,["bluetooth","audio"]);
 assert.ok(statements.some(x=>x.includes("insert into commerce.product_categories")));assert.ok(statements.some(x=>x.includes("insert into commerce.product_tag_assignments")));assert.ok(statements.some(x=>x.includes("insert into commerce.inventory_movements")));assert.ok(statements.includes("commit"));
});


test("merchant order list is restricted to owned or actively managed tenant orders",async()=>{
 let sql,values;
 const pool={query:async(q,v)=>{sql=q;values=v;return {rows:[{orderId:"order-1",paymentStatus:"paid",fulfilmentStatus:"new",customerName:"Customer One",customerEmail:"customer@example.test",customerPhone:"+254700000000",deliveryMethod:"delivery",deliveryAddress:{countryCode:"KE",locality:"Nairobi",addressLine:"Westlands"},deliveryInstructions:"Call on arrival",items:[]}]};}};
 const dispatch=createMerchantCommerceDispatch({pool});
 const response=await dispatch(route,request("GET","/v1/merchant/orders"));
 const result=await response.json();
 assert.equal(response.status,200);
 assert.deepEqual(values,["merchant-account"]);
 assert.equal(result.data.items[0].orderId,"order-1");
 assert.equal(result.data.items[0].deliveryAddress.locality,"Nairobi");
 assert.equal(result.data.items[0].deliveryInstructions,"Call on arrival");
 assert.match(sql,/delivery_address_snapshot/);
 assert.match(sql,/commerce\.customers/);
 assert.match(sql,/c\.email/);
 assert.match(sql,/exists\s*\(select 1 from commerce\.merchant_tenants/);
 assert.match(sql,/owner_account_id=\$1/);
 assert.match(sql,/merchant_memberships/);
 assert.match(sql,/m\.status='active'/);
});


test("merchant cannot move an unpaid order into fulfilment",async()=>{
 const statements=[];
 const client={query:async(sql)=>{statements.push(sql);if(sql.includes("select o.order_id,o.tenant_id,o.payment_status,o.fulfilment_status"))return {rows:[{order_id:"order-1",tenant_id:"tenant-1",payment_status:"pending",fulfilment_status:"new"}]};return {rows:[]};},release(){}};
 const dispatch=createMerchantCommerceDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
 const response=await dispatch({id:"merchant-commerce-api",productId:"business-eshops"},request("PATCH","/v1/merchant/orders/order-1/fulfilment",{fulfilmentStatus:"processing",reason:"Begin order preparation after payment check"}));
 const out=await response.json();
 assert.equal(response.status,409);assert.equal(out.error.code,"PAYMENT_NOT_CONFIRMED");
 assert.ok(statements.includes("rollback"));
 assert.ok(!statements.some(x=>x.includes("update commerce.orders set fulfilment_status")));
});

test("merchant fulfilment transition is tenant-scoped, payment-gated and audited",async()=>{
 const statements=[];
 const client={query:async(sql)=>{statements.push(sql);if(sql.includes("select o.order_id,o.tenant_id,o.payment_status,o.fulfilment_status"))return {rows:[{order_id:"order-1",tenant_id:"tenant-1",payment_status:"paid",fulfilment_status:"new"}]};if(sql.includes("returning order_id as"))return {rows:[{orderId:"order-1",paymentStatus:"paid",fulfilmentStatus:"processing"}]};return {rows:[]};},release(){}};
 const dispatch=createMerchantCommerceDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
 const response=await dispatch({id:"merchant-commerce-api",productId:"business-eshops"},request("PATCH","/v1/merchant/orders/order-1/fulfilment",{fulfilmentStatus:"processing",reason:"Payment verified; prepare this order"}));
 const out=await response.json();
 assert.equal(response.status,200);assert.equal(out.data.order.fulfilmentStatus,"processing");
 const lookup=statements.find(x=>x.includes("select o.order_id,o.tenant_id,o.payment_status,o.fulfilment_status"));
 assert.match(lookup,/owner_account_id=\$2/);assert.match(lookup,/merchant_memberships/);
 assert.ok(statements.includes("commit"));
});


test("merchant agreement summary exposes the fixed 2 percent rate and commission history",async()=>{
 const calls=[];const pool={query:async(sql,values)=>{calls.push({sql,values});if(sql.includes("from commerce.merchant_tenants t left join lateral"))return {rows:[{tenantId:"tenant-123",termsVersion:null,acceptedAt:null,commissionRateBps:200,commissionAccruedMinor:0,commissionableSalesMinor:0,commissionedOrders:0,currency:"KES"}]};if(sql.includes("from commerce.order_commissions"))return {rows:[]};return {rows:[]};}};
 const dispatch=createMerchantCommerceDispatch({pool});
 const response=await dispatch(route,request("GET","/v1/merchant/marketplace-agreement"));
 const result=await response.json();
 assert.equal(response.status,200);assert.equal(result.data.terms.commissionPercent,2);assert.equal(result.data.terms.commissionRateBps,200);assert.equal(result.data.items[0].tenantId,"tenant-123");
 assert.ok(calls.some(x=>x.sql.includes("commerce.order_commissions")));
});

test("only an explicit owner acceptance records the current marketplace agreement",async()=>{
 const calls=[];const pool={query:async(sql,values)=>{calls.push({sql,values});if(sql.includes("update commerce.merchant_tenants t set marketplace_terms_version"))return {rows:[{tenantId:"tenant-123",termsVersion:"2026-11-27-v1",acceptedAt:"2026-11-27T00:00:00Z",commissionRateBps:200}]};return {rows:[]};}};
 const dispatch=createMerchantCommerceDispatch({pool});
 const response=await dispatch(route,request("POST","/v1/merchant/marketplace-agreement",{tenantId:"tenant-123",accepted:true,termsVersion:"2026-11-27-v1"}));
 const result=await response.json();
 assert.equal(response.status,200);assert.equal(result.data.agreement.commissionRateBps,200);
 assert.ok(calls.some(x=>x.sql.includes("marketplace-commission-agreement-accepted")));
});

test("marketplace agreement cannot be accepted without an explicit checkbox confirmation",async()=>{
 const pool={query:async()=>({rows:[]})};const dispatch=createMerchantCommerceDispatch({pool});
 const response=await dispatch(route,request("POST","/v1/merchant/marketplace-agreement",{tenantId:"tenant-123",accepted:false,termsVersion:"2026-11-27-v1"}));
 assert.equal(response.status,400);assert.equal((await response.json()).error.code,"AGREEMENT_ACCEPTANCE_REQUIRED");
});

test("storefront cannot be submitted for public review before accepting the current commission agreement",async()=>{
 let captured;const pool={query:async(sql,values)=>{captured={sql,values};return {rows:[]};}};
 const dispatch=createMerchantCommerceDispatch({pool});
 const response=await dispatch(route,request("POST","/v1/merchant/stores/store-123/submit"));
 assert.equal(response.status,409);assert.match(captured.sql,/marketplace_terms_accepted_at is not null/);assert.match(captured.sql,/marketplace_terms_version='2026-11-27-v1'/);
});


test("merchant records an externally completed partial refund and reverses commission proportionally",async()=>{
 const statements=[];
 const client={query:async(sql,values)=>{statements.push({sql,values});
  if(sql.includes("select o.order_id,o.tenant_id,o.currency,o.total_minor"))return {rows:[{order_id:"order-1",tenant_id:"tenant-1",currency:"KES",total_minor:11800,payment_status:"paid",subtotal_minor:10000,discount_minor:0,commission_id:"commission-1",eligible_sales_minor:10000,commission_minor:200,reversed_minor:0}]};
  if(sql.includes("select coalesce(sum(refund_amount_minor)"))return {rows:[{refunded:0,commissionable:0}]};
  if(sql.includes("insert into commerce.order_refunds"))return {rows:[{refundId:"refund-1",providerReference:"RFD123",refundAmountMinor:5900,commissionableRefundMinor:5000,currency:"KES",refundedAt:"2026-11-27T10:00:00Z"}]};
  return {rows:[]};
 },release(){}};
 const dispatch=createMerchantCommerceDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client},idFactory:()=>"test-id"});
 const response=await dispatch(route,request("POST","/v1/merchant/orders/order-1/refunds",{providerReference:"RFD123",refundAmountMinor:5900,commissionableRefundMinor:5000,reason:"Customer returned half of the merchandise order"}));
 const result=await response.json();
 assert.equal(response.status,201);assert.equal(result.data.paymentStatus,"partially-refunded");
 assert.equal(result.data.commissionReversedMinor,100);
 assert.ok(statements.some(x=>x.sql.includes("update commerce.order_commissions set reversed_minor")));
 assert.ok(statements.some(x=>x.sql.includes("update commerce.orders set payment_status=$3")));
 assert.ok(statements.some(x=>x.sql.includes("external-order-refund-recorded")));
 assert.ok(statements.some(x=>x.sql==="commit"));
});

test("merchant refund recording rejects amounts above the paid order total",async()=>{
 const statements=[];
 const client={query:async(sql)=>{statements.push(sql);
  if(sql.includes("select o.order_id,o.tenant_id,o.currency,o.total_minor"))return {rows:[{order_id:"order-1",tenant_id:"tenant-1",currency:"KES",total_minor:10000,payment_status:"paid",eligible_sales_minor:9000,commission_minor:180,reversed_minor:0}]};
  if(sql.includes("select coalesce(sum(refund_amount_minor)"))return {rows:[{refunded:9000,commissionable:8000}]};
  return {rows:[]};
 },release(){}};
 const dispatch=createMerchantCommerceDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
 const response=await dispatch(route,request("POST","/v1/merchant/orders/order-1/refunds",{providerReference:"RFD124",refundAmountMinor:2000,commissionableRefundMinor:1000,reason:"Customer refund exceeds remaining paid balance"}));
 const result=await response.json();
 assert.equal(response.status,409);assert.equal(result.error.code,"REFUND_EXCEEDS_ORDER_TOTAL");
 assert.ok(statements.includes("rollback"));
 assert.ok(!statements.some(x=>x.includes("insert into commerce.order_refunds")));
});

test("merchant refund recording requires an external provider reference and reason",async()=>{
 const dispatch=createMerchantCommerceDispatch({pool:{query:async()=>({rows:[]})}});
 const response=await dispatch(route,request("POST","/v1/merchant/orders/order-1/refunds",{refundAmountMinor:500,commissionableRefundMinor:400,reason:"Refunded"}));
 const result=await response.json();
 assert.equal(response.status,400);assert.equal(result.error.code,"INVALID_INPUT");
});


test("merchant payment review returns a clear conflict when the stock reservation has expired",async()=>{
 const statements=[];
 const client={query:async(sql)=>{statements.push(sql);
  if(sql.includes("select s.payment_submission_id,s.tenant_id,s.order_id"))return {rows:[{payment_submission_id:"submission-1",tenant_id:"tenant-1",order_id:"order-1",provider_reference:"QWE123",amount_minor:1000,currency:"KES",status:"pending",payment_status:"pending",total_minor:1000}]};
  if(sql.includes("update commerce.orders set payment_status='paid'"))throw Object.assign(new Error("ACTIVE_RESERVATION_NOT_FOUND"),{code:"P0002"});
  return {rows:[]};
 },release(){}};
 const dispatch=createMerchantCommerceDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
 const response=await dispatch(route,request("PATCH","/v1/merchant/payment-submissions/submission-1",{status:"accepted",reason:"Receipt checked against order total"}));
 const result=await response.json();
 assert.equal(response.status,409);
 assert.equal(result.error.code,"INVENTORY_RESERVATION_CONFLICT");
 assert.match(result.error.message,/stock reservation has expired or been released/);
 assert.ok(statements.includes("rollback"));
 assert.ok(!statements.includes("commit"));
});


test("merchant must record a full refund before cancelling a paid order",async()=>{
 const statements=[];
 const client={query:async(sql)=>{statements.push(sql);if(sql.includes("select o.order_id,o.tenant_id,o.payment_status,o.fulfilment_status"))return {rows:[{order_id:"order-paid",tenant_id:"tenant-1",payment_status:"paid",fulfilment_status:"new"}]};return {rows:[]};},release(){}};
 const dispatch=createMerchantCommerceDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
 const response=await dispatch({id:"merchant-commerce-api",productId:"business-eshops"},request("PATCH","/v1/merchant/orders/order-paid/fulfilment",{fulfilmentStatus:"cancelled",reason:"Customer requested cancellation"}));
 const out=await response.json();
 assert.equal(response.status,409);
 assert.equal(out.error.code,"REFUND_REQUIRED_BEFORE_CANCELLATION");
 assert.ok(!statements.some(sql=>sql.includes("update commerce.orders set fulfilment_status")));
 assert.ok(statements.includes("rollback"));
});


test("merchant product inventory response separates on-hand, reserved and available stock",async()=>{
 const statements=[];let call=0;
 const pool={query:async(sql,values)=>{statements.push(sql);call++;return call===1?{rows:[]}:{rows:[{productId:"product-1",stockQuantity:7,availableQuantity:7,stockOnHand:10,reservedQuantity:3,trackInventory:true}]};}};
 const dispatch=createMerchantCommerceDispatch({pool});
 const response=await dispatch(route,request("GET","/v1/merchant/stores/store-1/products"));
 const result=await response.json();
 assert.equal(response.status,200);
 assert.equal(result.data.items[0].stockOnHand,10);
 assert.equal(result.data.items[0].reservedQuantity,3);
 assert.equal(result.data.items[0].availableQuantity,7);
 assert.match(statements[1],/quantity_on_hand,0\)\+coalesce/);
 assert.match(statements[1],/inventory_reservation_lines/);
 assert.match(statements[1],/expires_at>now\(\)/);
});


test("merchant fulfilment change requires a meaningful audit reason",async()=>{
 const statements=[];
 const client={query:async(sql)=>{statements.push(sql);return {rows:[]};},release(){}};
 const dispatch=createMerchantCommerceDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
 const response=await dispatch(route,request("PATCH","/v1/merchant/orders/order-1/fulfilment",{fulfilmentStatus:"processing",reason:"ok"}));
 const out=await response.json();
 assert.equal(response.status,400);
 assert.equal(out.error.code,"CHANGE_REASON_REQUIRED");
 assert.ok(!statements.includes("begin"));
});


test("merchant can save storefront logo, hero image and announcement as audited content",async()=>{
 const statements=[];
 const content={headline:"Everyday goods",intro:"Quality goods for homes",cta:"Shop now",storeLogoUrl:"https://cdn.example.test/logo.png",heroImageUrl:"https://cdn.example.test/hero.webp",announcement:"Free delivery over KES 3,000"};
 const client={query:async(sql,values)=>{statements.push({sql,values});if(sql.includes("select s.storefront_id"))return {rows:[{storefront_id:"store-123",tenant_id:"tenant-123",name:"Old Shop",theme_id:"lilac",content:{},seo:{},status:"draft"}]};if(sql.includes("update commerce.storefronts set name="))return {rows:[{storefrontId:"store-123",slug:"my-shop",name:"My Shop",themeId:"warm",content:JSON.parse(values[3]),seo:{},status:"draft"}]};return {rows:[]};},release(){}};
 const dispatch=createMerchantCommerceDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
 const response=await dispatch(route,request("PATCH","/v1/merchant/stores/store-123/design",{name:"My Shop",themeId:"warm",...content,reason:"Refresh visual identity and promotional message"}));
 const result=await response.json();
 assert.equal(response.status,200);
 assert.equal(result.data.storefront.content.storeLogoUrl,content.storeLogoUrl);
 assert.equal(result.data.storefront.content.heroImageUrl,content.heroImageUrl);
 assert.equal(result.data.storefront.content.announcement,content.announcement);
 assert.ok(statements.some(x=>x.sql.includes("storefront-design-updated")));
});

test("merchant storefront branding rejects non-HTTPS image URLs",async()=>{
 const client={query:async(sql)=>sql.includes("select s.storefront_id")?{rows:[{storefront_id:"store-123",tenant_id:"tenant-123",name:"Old Shop",theme_id:"lilac",content:{},seo:{},status:"draft"}]}:{rows:[]},release(){}};
 const dispatch=createMerchantCommerceDispatch({pool:{query:async()=>({rows:[]}),connect:async()=>client}});
 const response=await dispatch(route,request("PATCH","/v1/merchant/stores/store-123/design",{heroImageUrl:"javascript:alert(1)",reason:"Add promotional image safely"}));
 assert.equal(response.status,400);
 assert.equal((await response.json()).error.code,"INVALID_BRAND_IMAGE_URL");
});
