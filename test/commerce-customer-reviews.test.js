import test from "node:test";
import assert from "node:assert/strict";
import {createCommerceDispatcher} from "../src/commerce/commerce-dispatch.js";
import {ecosystemRoutes,validateEcosystemRoutes,ecosystemDispatcherMap} from "../src/gateway/ecosystem-routes.js";
import {matchGatewayRoute} from "../src/gateway/route-policy.js";

const request=(method,pathname,{identity={subject:"account-123"},body=null,search=""}={})=>({method,pathname,search,identity,body:body===null?null:new TextEncoder().encode(JSON.stringify(body)),requestId:"customer-test-123"});

test("customer and merchant review routes are registered and unambiguous",()=>{
 assert.deepEqual(validateEcosystemRoutes(),[]);
 assert.equal(ecosystemDispatcherMap["customer-commerce-api"],"commerce");
 assert.equal(ecosystemDispatcherMap["merchant-product-reviews-api"],"commerce");
 assert.equal(ecosystemRoutes.find(r=>r.id==="customer-commerce-api").authenticationRequired,true);
 assert.equal(matchGatewayRoute(ecosystemRoutes,"/v1/merchant/reviews","GET").id,"merchant-product-reviews-api");
});

test("wishlist reads are scoped to the authenticated account",async()=>{
 let captured;
 const pool={query:async(sql,values)=>{captured={sql,values};return {rows:[]};},connect:()=>({})};
 const dispatch=createCommerceDispatcher({pool});
 const response=await dispatch({id:"customer-commerce-api",productId:"business-eshops"},request("GET","/v1/customer/wishlist"));
 assert.equal(response.status,200);
 assert.equal(captured.values[0],"account-123");
 assert.match(captured.sql,/w\.account_id=\$1/);
});

test("wishlist additions only insert currently published products",async()=>{
 let captured;
 const pool={query:async(sql,values)=>{captured={sql,values};return {rows:[{wishlistItemId:"wish-1",productId:"product-1"}]};},connect:()=>({})};
 const dispatch=createCommerceDispatcher({pool});
 const response=await dispatch({id:"customer-commerce-api",productId:"business-eshops"},request("POST","/v1/customer/wishlist",{body:{tenantId:"tenant-1",productId:"product-1"}}));
 assert.equal(response.status,201);
 assert.equal(captured.values[1],"account-123");
 assert.match(captured.sql,/p\.status='published'/);
 assert.match(captured.sql,/on conflict\(account_id,tenant_id,product_id\)/);
});

test("review submissions derive customer identity from the session and defer purchase validation to the database trigger",async()=>{
 let captured;
 const pool={query:async(sql,values)=>{captured={sql,values};return {rows:[{reviewId:"review-1",status:"pending"}]};},connect:()=>({})};
 const dispatch=createCommerceDispatcher({pool});
 const response=await dispatch({id:"customer-commerce-api",productId:"business-eshops"},request("POST","/v1/customer/reviews",{body:{tenantId:"tenant-1",productId:"product-1",orderId:"order-1",rating:5,title:"Excellent",body:"The product arrived in excellent condition."}}));
 assert.equal(response.status,201);
 assert.equal(captured.values[3],"account-123");
 assert.match(captured.sql,/insert into commerce\.product_reviews/);
 assert.equal(captured.values[5],5);
});

test("merchant moderation is constrained to tenants owned by the authenticated account",async()=>{
 let captured;
 const pool={query:async(sql,values)=>{captured={sql,values};return {rows:[{reviewId:"review-1",status:"published"}]};},connect:()=>({})};
 const dispatch=createCommerceDispatcher({pool});
 const response=await dispatch({id:"merchant-product-reviews-api",productId:"business-eshops"},request("PATCH","/v1/merchant/reviews",{body:{reviewId:"review-1",status:"published",merchantResponse:"Thank you."}}));
 assert.equal(response.status,200);
 assert.equal(captured.values[0],"account-123");
 assert.match(captured.sql,/t\.owner_account_id=\$1/);
});

test("customer notification inbox returns only the authenticated account's items and unread count",async()=>{
 const calls=[];
 const pool={query:async(sql,values)=>{calls.push({sql,values});return sql.includes("count(*)")?{rows:[{count:2}]}:{rows:[{notificationId:"00000000-0000-4000-8000-000000000001",title:"Payment confirmed",orderId:"order-1"}]};},connect:()=>({})};
 const dispatch=createCommerceDispatcher({pool});
 const response=await dispatch({id:"customer-commerce-api",productId:"business-eshops"},request("GET","/v1/customer/notifications"));
 assert.equal(response.status,200);const body=await response.json();
 assert.equal(body.data.unreadCount,2);assert.equal(body.data.items[0].title,"Payment confirmed");
 assert.equal(calls.length,2);assert.ok(calls.every(x=>x.values[0]==="account-123"));
 assert.match(calls[0].sql,/n\.account_id=\$1/);
});

test("customer can mark only their own notification as read",async()=>{
 let captured;
 const pool={query:async(sql,values)=>{captured={sql,values};return{rows:[{notificationId:values[0],readAt:"2026-11-27T00:00:00Z"}],rowCount:1};},connect:()=>({})};
 const dispatch=createCommerceDispatcher({pool});
 const id="00000000-0000-4000-8000-000000000001";
 const response=await dispatch({id:"customer-commerce-api",productId:"business-eshops"},request("POST",`/v1/customer/notifications/${id}/read`));
 assert.equal(response.status,200);assert.equal(captured.values[0],id);assert.equal(captured.values[1],"account-123");
 assert.match(captured.sql,/notification_id=\$1 and account_id=\$2/);
});

test("customer can mark all their own notifications as read",async()=>{
 let captured;
 const pool={query:async(sql,values)=>{captured={sql,values};return{rows:[{notification_id:"n1"}],rowCount:1};},connect:()=>({})};
 const dispatch=createCommerceDispatcher({pool});
 const response=await dispatch({id:"customer-commerce-api",productId:"business-eshops"},request("POST","/v1/customer/notifications/read-all"));
 assert.equal(response.status,200);assert.equal(captured.values[0],"account-123");
 assert.match(captured.sql,/account_id=\$1 and read_at is null/);
});
