import test from "node:test";
import assert from "node:assert/strict";
import {createCommerceDispatcher} from "../src/commerce/commerce-dispatch.js";
import {ecosystemRoutes,validateEcosystemRoutes,ecosystemDispatcherMap} from "../src/gateway/ecosystem-routes.js";

test("public product review endpoint is registered without requiring authentication",()=>{
 const route=ecosystemRoutes.find(r=>r.id==="public-product-reviews-api");
 assert.ok(route);
 assert.equal(route.authenticationRequired,false);
 assert.equal(ecosystemDispatcherMap["public-product-reviews-api"],"commerce");
 assert.deepEqual(validateEcosystemRoutes(),[]);
});

test("public product reviews expose published reviews and aggregate rating only",async()=>{
 const calls=[];
 const pool={query:async(sql,values)=>{calls.push({sql,values});if(sql.includes("select p.product_id"))return {rows:[{productId:"product-1",tenantId:"tenant-1"}]};if(sql.includes("count(*)::int"))return {rows:[{reviewCount:2,averageRating:4.5,fiveStar:1,fourStar:1,threeStar:0,twoStar:0,oneStar:0}]};return {rows:[{reviewId:"review-1",rating:5}]};},connect:()=>({})};
 const dispatch=createCommerceDispatcher({pool});
 const response=await dispatch({id:"public-product-reviews-api",productId:"business-eshops"},{method:"GET",pathname:"/v1/marketplace/product-reviews",search:"?tenantId=tenant-1&productId=product-1",requestId:"review-public-123"});
 assert.equal(response.status,200);
 const payload=await response.json();
 assert.equal(payload.data.summary.averageRating,4.5);
 assert.equal(payload.data.reviews.length,1);
 assert.equal(calls.length,3);
 assert.ok(calls[1].sql.includes("status='published'"));
 assert.ok(calls[2].sql.includes("status='published'"));
});

test("public product review endpoint rejects missing product identifiers",async()=>{
 const pool={query:async()=>({rows:[]}),connect:()=>({})};
 const dispatch=createCommerceDispatcher({pool});
 const response=await dispatch({id:"public-product-reviews-api",productId:"business-eshops"},{method:"GET",pathname:"/v1/marketplace/product-reviews",search:"",requestId:"review-public-124"});
 assert.equal(response.status,400);
});
