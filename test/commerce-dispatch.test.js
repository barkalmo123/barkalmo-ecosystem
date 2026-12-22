import test from "node:test";
import assert from "node:assert/strict";
import {createCommerceDispatcher} from "../src/commerce/commerce-dispatch.js";
import {createCommercePaymentAdminDispatch} from "../src/commerce/commerce-payment-admin-http.js";
import {ecosystemRoutes,ecosystemDispatcherMap,validateEcosystemRoutes} from "../src/gateway/ecosystem-routes.js";

test("commerce routes are registered with fixed dispatcher ownership",()=>{
 assert.deepEqual(validateEcosystemRoutes(),[]);
 for(const id of ["marketplace-storefront-list","marketplace-product-list","checkout-order-create","checkout-order-read","commerce-payment-module-settings"])assert.ok(ecosystemDispatcherMap[id]);
 const publicRoute=ecosystemRoutes.find(x=>x.id==="marketplace-storefront-list");
 assert.equal(publicRoute.authenticationRequired,false);
});

test("marketplace storefront list reads only published storefront data",async()=>{
 let captured;
 const pool={query:async(sql,values)=>{if(sql.includes("select s.storefront_id")){captured={sql,values};return {rows:[{storefrontId:"store-123",slug:"sample-shop",name:"Sample Shop",productCount:2}]};}return {rows:[{name:"Electronics"}]};},connect:()=>({})};
 const dispatch=createCommerceDispatcher({pool});
 const response=await dispatch({id:"marketplace-storefront-list",productId:"business-eshops"},{method:"GET",pathname:"/v1/marketplace/storefronts",search:"?q=sample",requestId:"request-123456"});
 assert.equal(response.status,200);
 assert.match(captured.sql,/s.status='published'/);
 assert.match(captured.sql,/t.status='active'/);assert.match(captured.sql,/t\.marketplace_terms_accepted_at is not null/);assert.match(captured.sql,/t\.marketplace_terms_version='2026-11-27-v1'/);assert.match(captured.sql,/case when t\.publish_business_address then t\.business_address else null end/);assert.match(captured.sql,/case when t\.publish_contact_email then t\.contact_email else null end/);assert.match(captured.sql,/case when t\.publish_contact_phone then t\.contact_phone else null end/);assert.match(captured.sql,/case when t\.publish_website then t\.website_url else null end/);
 assert.equal(captured.values[0],"sample");
 assert.equal((await response.json()).data.items[0].slug,"sample-shop");
});

test("storefront detail uses the same published marketplace endpoint",async()=>{
 let count=0,queries=[];
 const pool={query:async(sql)=>{queries.push(sql);count++;return count===1?{rows:[{storefrontId:"store-123",slug:"sample-shop",name:"Sample Shop",merchantName:"Acme Traders",legalBusinessName:"Acme Traders Limited",countryCode:"KE",currency:"KES",businessDescription:"Family-owned retailer",businessCity:"Nairobi",businessAddress:"Westlands",businessEmail:"hello@acme.example",businessPhone:"+254700000000",businessWebsite:"https://acme.example",businessLogoUrl:"https://cdn.example/logo.png"}]}:{rows:[{productId:"product-123",name:"Sample Product",priceMinor:120000}]};},connect:()=>({})};
 const dispatch=createCommerceDispatcher({pool});
 const response=await dispatch({id:"marketplace-storefront-list",productId:"business-eshops"},{method:"GET",pathname:"/v1/marketplace/storefronts/sample-shop",search:"",requestId:"request-123456"});
 assert.equal(response.status,200);const body=await response.json();
 assert.equal(body.data.storefront.slug,"sample-shop");assert.equal(body.data.products.length,1);assert.equal(body.data.storefront.merchantName,"Acme Traders");assert.equal(body.data.storefront.businessEmail,"hello@acme.example");assert.equal(body.data.storefront.businessLogoUrl,"https://cdn.example/logo.png");assert.match(queries[0],/marketplace_terms_accepted_at is not null/);
});

test("payment administration reads the three persisted modules without exposing provider secrets",async()=>{
 const rows=["payment_collection","automatic_payouts","business_profiles"].map(module_id=>({module_id,display_name:module_id,enabled:false,currency:"KES",service_amount_minor:null,minimum_amount_minor:null,maximum_amount_minor:null,platform_fee_bps:0,provider_methods:[],provider_status:"not-configured",provider_reference:null,provider_verified_at:null,admin_approval_required:true,automatic_release_enabled:false,version:1,updated_at:"2026-11-26T00:00:00Z"}));
 const pool={query:async()=>({rows}),connect:()=>({})};
 const dispatch=createCommercePaymentAdminDispatch({pool});
 const response=await dispatch({id:"commerce-payment-module-settings",productId:"admin"},{method:"GET",pathname:"/v1/admin/payments/modules",identity:{subject:"admin-1"},requestId:"request-123456"});
 assert.equal(response.status,200);const body=await response.json();
 assert.deepEqual(body.data.items.map(x=>x.moduleId),["payment_collection","automatic_payouts","business_profiles"]);
 assert.equal("providerSecret" in body.data.items[0],false);
});


test("customer notifications are listed only for the signed-in account",async()=>{
 const queries=[];
 const pool={query:async(sql,values)=>{queries.push({sql,values});return queries.length===1?{rows:[{notificationId:"00000000-0000-4000-8000-000000000001",title:"Payment confirmed"}]}:{rows:[{count:1}]};},connect:()=>({})};
 const dispatch=createCommerceDispatcher({pool});
 const response=await dispatch({id:"customer-commerce-api",productId:"business-eshops"},{method:"GET",pathname:"/v1/customer/notifications",search:"",identity:{subject:"customer-42"},requestId:"request-123456"});
 assert.equal(response.status,200);
 const result=await response.json();
 assert.equal(result.data.items.length,1);
 assert.equal(result.data.unreadCount,1);
 assert.deepEqual(queries[0].values,["customer-42"]);
 assert.match(queries[0].sql,/where n.account_id=\$1/);
 assert.deepEqual(queries[1].values,["customer-42"]);
});

test("customer can mark read only a notification belonging to their account",async()=>{
 let sql,values;
 const pool={query:async(q,v)=>{sql=q;values=v;return {rows:[{notificationId:"00000000-0000-4000-8000-000000000001",readAt:"2026-11-27T12:00:00Z"}]};},connect:()=>({})};
 const dispatch=createCommerceDispatcher({pool});
 const response=await dispatch({id:"customer-commerce-api",productId:"business-eshops"},{method:"POST",pathname:"/v1/customer/notifications/00000000-0000-4000-8000-000000000001/read",search:"",identity:{subject:"customer-42"},requestId:"request-123456"});
 assert.equal(response.status,200);
 assert.deepEqual(values,["00000000-0000-4000-8000-000000000001","customer-42"]);
 assert.match(sql,/where notification_id=\$1 and account_id=\$2/);
});

test("customer return request is restricted to owned completed paid orders and purchased quantities",async()=>{
 const calls=[];
 const client={query:async(sql,values)=>{calls.push({sql,values});if(sql.startsWith("select order_id,tenant_id,payment_status"))return {rows:[{order_id:"order-1",tenant_id:"tenant-1",payment_status:"paid",fulfilment_status:"completed"}]};if(sql.startsWith("select order_item_id,quantity"))return {rows:[{order_item_id:"item-1",quantity:2}]};if(sql.startsWith("select coalesce(sum(requested_quantity)"))return {rows:[{quantity:1}]};if(sql.startsWith("insert into commerce.return_requests"))return {rows:[{returnId:"return-1",orderId:"order-1",orderItemId:"item-1",requestedQuantity:1,status:"requested"}]};return {rows:[],rowCount:1};},release(){}};
 const pool={query:async()=>({rows:[]}),connect:async()=>client};
 const dispatch=createCommerceDispatcher({pool});
 const response=await dispatch({id:"customer-commerce-api",productId:"business-eshops"},{method:"POST",pathname:"/v1/customer/orders/order-1/returns",search:"",identity:{subject:"customer-42"},body:new TextEncoder().encode(JSON.stringify({orderItemId:"item-1",quantity:1,reasonCode:"defective"})),requestId:"request-123456"});
 assert.equal(response.status,201);
 const result=await response.json();assert.equal(result.data.returnRequest.returnId,"return-1");
 assert.deepEqual(calls[1].values,["order-1","customer-42"]);
 assert.deepEqual(calls[2].values,["item-1","order-1","tenant-1"]);
 assert.match(calls[3].sql,/status not in \('rejected','closed'\)/);
});


test("customer refund history is restricted to the signed-in order owner",async()=>{
 let sql,values;
 const pool={query:async(q,v)=>{sql=q;values=v;return {rows:[{refundId:"refund-1",refundAmountMinor:2500,currency:"KES",reason:"Item returned",refundedAt:"2026-12-20T10:00:00Z",recordedAt:"2026-12-20T10:05:00Z"}]};},connect:()=>({})};
 const dispatch=createCommerceDispatcher({pool});
 const response=await dispatch({id:"customer-commerce-api",productId:"business-eshops"},{method:"GET",pathname:"/v1/customer/orders/order-1/refunds",search:"",identity:{subject:"customer-42"},requestId:"request-123456"});
 assert.equal(response.status,200);
 const result=await response.json();
 assert.equal(result.data.items[0].refundId,"refund-1");
 assert.deepEqual(values,["order-1","customer-42"]);
 assert.match(sql,/where r\.order_id=\$1/);
 assert.match(sql,/o\.customer_account_id=\$2/);
 assert.match(sql,/o\.tenant_id=r\.tenant_id/);
});
