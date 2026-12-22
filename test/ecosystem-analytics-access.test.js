import test from "node:test";
import assert from "node:assert/strict";
import {evaluateEcosystemAnalyticsAccess as authorize} from "../src/analytics/analytics-access.js";
const actor=(capabilities=[],scope={moduleIds:["business-commerce"],departmentIds:["commerce"]},extra={})=>({accountId:"staff-1",isSuperAdmin:false,capabilities,scope,...extra});
test("ordinary employee has no analytics access by default",()=>{assert.throws(()=>authorize({actor:actor(),action:"read"}),e=>e.code==="FORBIDDEN");});
test("analytics team access is capability-assigned, not granted by department membership",()=>{assert.throws(()=>authorize({actor:actor([],{moduleIds:["business-commerce"],departmentIds:["analytics"]}),action:"read"}),e=>e.code==="FORBIDDEN");});
test("assigned analyst can read only assigned modules and departments",()=>{const a=actor(["analytics:ecosystem:read"]);assert.equal(authorize({actor:a,action:"read",moduleId:"business-commerce",departmentId:"commerce"}).allowed,true);assert.throws(()=>authorize({actor:a,action:"read",moduleId:"academy"}),e=>e.code==="MODULE_SCOPE_DENIED");});
test("upload and review are separate assigned rights",()=>{const a=actor(["analytics:ecosystem:read","analytics:analysis:upload"]);assert.equal(authorize({actor:a,action:"upload"}).allowed,true);assert.throws(()=>authorize({actor:a,action:"review"}),e=>e.code==="FORBIDDEN");});
test("superadmin has full cross-ecosystem access",()=>{const a=actor([],{moduleIds:[],departmentIds:[]},{isSuperAdmin:true});assert.equal(authorize({actor:a,action:"manage_access",moduleId:"academy",departmentId:"learning"}).superAdmin,true);});
test("missing trusted scope fails closed",()=>{assert.throws(()=>authorize({actor:{accountId:"staff-1",isSuperAdmin:false,capabilities:["analytics:ecosystem:read"]},action:"read"}),e=>e.code==="ACCESS_CONTEXT_UNAVAILABLE");});

test("trusted all-department scope permits assigned module access across departments",()=>{const a=actor(["analytics:ecosystem:read"],{moduleIds:["business-commerce"],departmentIds:["*"]});assert.equal(authorize({actor:a,action:"read",moduleId:"business-commerce",departmentId:"finance"}).allowed,true);});
