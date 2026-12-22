import {buildAnalyticsReport,normalizeAnalyticsFilters} from "./analytics-contract.js";
import {buildAnalyticsExport} from "./analytics-export.js";
import {evaluateEcosystemAnalyticsAccess} from "./analytics-access.js";
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const scopedFilters=(filters,moduleIds)=>({...filters,...(moduleIds===null?{}:{moduleIds})});
export function createEcosystemAnalyticsService({resolveActor,loadFacts,clock=()=>new Date().toISOString()}={}){
 if(typeof resolveActor!=="function"||typeof loadFacts!=="function")throw new TypeError("Trusted actor resolver and authorized fact loader are required.");
 async function context(accountId,action,filters={}){
  const actor=await resolveActor({accountId});
  const requested=filters.moduleIds??(actor.isSuperAdmin?null:actor.scope.moduleIds);
  if(!actor.isSuperAdmin&&(!Array.isArray(actor.scope.moduleIds)||actor.scope.moduleIds.length===0))fail("MODULE_SCOPE_DENIED","At least one module must be explicitly assigned for analytics access.");
  if(!actor.isSuperAdmin&&(!Array.isArray(actor.scope.departmentIds)||actor.scope.departmentIds.length===0))fail("DEPARTMENT_SCOPE_DENIED","A trusted department assignment is required for analytics access.");
  if(!actor.isSuperAdmin&&requested.some(id=>!actor.scope.moduleIds.includes(id)))fail("MODULE_SCOPE_DENIED","Requested modules exceed the assigned analytics scope.");
  evaluateEcosystemAnalyticsAccess({actor,action});
  return {actor,moduleIds:requested};
 }
 async function factsFor(ctx,filters={}){
  const normalized=normalizeAnalyticsFilters(filters);
  const facts=await loadFacts({moduleIds:ctx.moduleIds,departmentIds:ctx.actor.isSuperAdmin?null:ctx.actor.scope.departmentIds,from:normalized.from,to:normalized.to});
  if(!Array.isArray(facts))fail("SOURCE_UNAVAILABLE","Analytics source adapter returned invalid data.");
  return {facts:facts.filter(f=>ctx.actor.isSuperAdmin||(ctx.actor.scope.moduleIds.includes(f.moduleId)&&(ctx.actor.scope.departmentIds.includes("*")||(typeof f.dimensions?.department_id==="string"&&ctx.actor.scope.departmentIds.includes(f.dimensions.department_id))))),coverage:Array.isArray(facts.coverage)?facts.coverage:[]};
 }
 return Object.freeze({
  async getReport({accountId,filters={},projectionPeriods=3}={}){
   const ctx=await context(accountId,"read",filters),loaded=await factsFor(ctx,filters);
   const report=buildAnalyticsReport({facts:loaded.facts,filters:scopedFilters(filters,ctx.moduleIds),projectionPeriods});
   return Object.freeze({...report,generatedAt:clock(),coverage:loaded.coverage,accessScope:{moduleCount:ctx.moduleIds?.length??null,moduleIds:ctx.actor.isSuperAdmin?null:[...ctx.actor.scope.moduleIds],departmentCount:ctx.actor.isSuperAdmin?null:ctx.actor.scope.departmentIds.length}});
  },
  async exportReport({accountId,filters={},format="csv"}={}){
   const ctx=await context(accountId,"export",filters),loaded=await factsFor(ctx,filters);
   const report=buildAnalyticsReport({facts:loaded.facts,filters:scopedFilters(filters,ctx.moduleIds)});
   return buildAnalyticsExport({...report,coverage:loaded.coverage},{format});
  }
 });
}
