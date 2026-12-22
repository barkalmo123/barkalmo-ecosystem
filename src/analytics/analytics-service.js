import {buildAnalyticsReport} from "./analytics-contract.js";
import {buildAnalyticsExport} from "./analytics-export.js";
import {evaluateEcosystemAnalyticsAccess} from "./analytics-access.js";
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const copyFilters=filters=>({from:filters.from??undefined,to:filters.to??undefined,period:filters.period??"day",moduleIds:filters.moduleIds??undefined,query:filters.query??undefined,dimensions:filters.dimensions??undefined});
export function createEcosystemAnalyticsService({resolveActor,loadFacts,clock=()=>new Date().toISOString()}={}){
 if(typeof resolveActor!=="function"||typeof loadFacts!=="function")throw new TypeError("Trusted actor resolver and authorized fact loader are required.");
 async function context(accountId,action,filters={}){
  const actor=await resolveActor({accountId});
  const requested=filters.moduleIds??actor.scope.moduleIds;
  if(!actor.isSuperAdmin&&requested.some(id=>!actor.scope.moduleIds.includes(id)))fail("MODULE_SCOPE_DENIED","Requested modules exceed the assigned analytics scope.");
  const access=evaluateEcosystemAnalyticsAccess({actor,action});
  return {actor,access,moduleIds:actor.isSuperAdmin?requested:requested.filter(id=>actor.scope.moduleIds.includes(id))};
 }
 return Object.freeze({
  async getReport({accountId,filters={},projectionPeriods=3}={}){
   const ctx=await context(accountId,"read",filters);
   const facts=await loadFacts({moduleIds:ctx.moduleIds,departmentIds:ctx.actor.isSuperAdmin?null:ctx.actor.scope.departmentIds});
   if(!Array.isArray(facts))fail("SOURCE_UNAVAILABLE","Analytics source adapter returned invalid data.");
   const allowed=facts.filter(f=>ctx.actor.isSuperAdmin||(ctx.actor.scope.moduleIds.includes(f.moduleId)&&ctx.actor.scope.departmentIds.includes(f.dimensions?.department_id)));
   const report=buildAnalyticsReport({facts:allowed,filters:{...copyFilters(filters),moduleIds:ctx.moduleIds},projectionPeriods});
   return Object.freeze({...report,generatedAt:clock(),accessScope:{moduleCount:ctx.moduleIds.length,departmentCount:ctx.actor.isSuperAdmin?null:ctx.actor.scope.departmentIds.length}});
  },
  async exportReport({accountId,filters={},format="csv"}={}){
   const ctx=await context(accountId,"export",filters);
   const facts=await loadFacts({moduleIds:ctx.moduleIds,departmentIds:ctx.actor.isSuperAdmin?null:ctx.actor.scope.departmentIds});
   if(!Array.isArray(facts))fail("SOURCE_UNAVAILABLE","Analytics source adapter returned invalid data.");
   const allowed=facts.filter(f=>ctx.actor.isSuperAdmin||(ctx.actor.scope.moduleIds.includes(f.moduleId)&&ctx.actor.scope.departmentIds.includes(f.dimensions?.department_id)));
   const report=buildAnalyticsReport({facts:allowed,filters:{...copyFilters(filters),moduleIds:ctx.moduleIds}});
   return buildAnalyticsExport(report,{format});
  }
 });
}
