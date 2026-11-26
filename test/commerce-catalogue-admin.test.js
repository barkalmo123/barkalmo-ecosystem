import test from "node:test";
import assert from "node:assert/strict";
import {createCommerceCatalogueAdminDispatch} from "../src/commerce/commerce-catalogue-admin-http.js";
const route={id:"commerce-admin-catalogue",productId:"admin"};
test("moderation queue returns separate review-only storefront and product collections",async()=>{
 const pool={query:async sql=>({rows:sql.includes("from commerce.storefronts s")?[{id:"store-123",status:"review"}]:[{id:"product-123",status:"review"}]}),connect:async()=>({query:async()=>({rows:[]}),release(){}})};
 const dispatch=createCommerceCatalogueAdminDispatch({pool});
 const response=await dispatch(route,{method:"GET",pathname:"/v1/admin/commerce/review-queue",identity:{subject:"admin-1"},requestId:"request-123456"});
 assert.equal(response.status,200);const body=await response.json();assert.equal(body.data.storefronts[0].status,"review");assert.equal(body.data.products[0].status,"review");
});
test("publishing a storefront requires review state and writes audit in the same transaction",async()=>{
 const calls=[];const client={query:async(sql,values)=>{calls.push(String(sql).trim());if(String(sql).includes("select s.storefront_id"))return {rows:[{id:"store-123",status:"review",name:"My Shop",slug:"my-shop",tenantId:"tenant-123"}]};if(String(sql).startsWith("update commerce.storefronts"))return {rows:[{id:"store-123",status:"published",name:"My Shop",slug:"my-shop",tenantId:"tenant-123"}]};return {rows:[]};},release(){}};
 const pool={connect:async()=>client};const dispatch=createCommerceCatalogueAdminDispatch({pool,idFactory:()=>"audit-123"});
 const response=await dispatch(route,{method:"POST",pathname:"/v1/admin/commerce/storefronts/store-123/publish",identity:{subject:"admin-1"},body:new TextEncoder().encode(JSON.stringify({reason:"Merchant documents and storefront details reviewed."})),requestId:"request-123456"});
 assert.equal(response.status,200);assert.ok(calls.includes("begin"));assert.ok(calls.some(x=>x.startsWith("insert into commerce.catalogue_moderation_audit")));assert.ok(calls.includes("commit"));
});
