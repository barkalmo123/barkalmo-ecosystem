import test from "node:test";
import assert from "node:assert/strict";
import {buildProductAdminRows,filterProductRows,validateProductChange} from "../src/admin/products-model.js";
const registry={schemaVersion:"1.0.0",services:[
{id:"academy",name:"Academy",status:"planned",featureFlag:"SERVICE_ACADEMY",integrationMode:"link",requiresAuthentication:true,category:"education"},
{id:"builder",name:"Website Builder",status:"available",featureFlag:"SERVICE_BUILDER",integrationMode:"server-api",requiresAuthentication:true,category:"technology"},
{id:"old-service",name:"Old Service",status:"retired",featureFlag:"SERVICE_OLD",integrationMode:"manual",requiresAuthentication:false,category:"business"}
]};
test("operational activation requires available status and enabled feature flag",()=>{
 const rows=buildProductAdminRows(registry,{SERVICE_ACADEMY:true,SERVICE_BUILDER:false,SERVICE_OLD:true});
 assert.equal(rows[0].operationallyEnabled,false);assert.equal(rows[1].operationallyEnabled,false);assert.equal(rows[2].operationallyEnabled,false);
 assert.equal(buildProductAdminRows(registry,{SERVICE_BUILDER:true})[1].operationallyEnabled,true);
});
test("filters apply query, category, status and activation",()=>{
 const rows=buildProductAdminRows(registry,{SERVICE_BUILDER:true});
 assert.equal(filterProductRows(rows,{category:"technology",activation:"enabled"}).length,1);
 assert.equal(filterProductRows(rows,{query:"old-service",status:"retired"}).length,1);
});
test("unauthorized or malformed product changes are rejected",()=>{
 assert.equal(validateProductChange({currentStatus:"planned",nextStatus:"available",actorCanManage:false,actorId:"a",targetProductId:"x",reason:"Enable after approval"}).code,"FORBIDDEN");
 assert.equal(validateProductChange({currentStatus:"planned",nextStatus:"nonsense",actorCanManage:true,actorId:"a",targetProductId:"x",reason:"Enable after approval"}).code,"INVALID_REQUEST");
});
test("retired products require a separate reactivation review",()=>{
 assert.equal(validateProductChange({currentStatus:"retired",nextStatus:"available",actorCanManage:true,actorId:"a",targetProductId:"x",reason:"Restore product after review"}).code,"RETIRED_REACTIVATION_REQUIRES_REVIEW");
});
test("valid changes are proposals with expected version and audit requirement",()=>{
 assert.deepEqual(validateProductChange({currentStatus:"planned",nextStatus:"available",actorCanManage:true,actorId:"admin",targetProductId:"academy",reason:"Integration acceptance has been approved"}),{allowed:true,code:"CHANGE_PROPOSAL_REQUIRED",requiresApproval:true,auditRequired:true,expectedCurrentStatus:"planned"});
});
