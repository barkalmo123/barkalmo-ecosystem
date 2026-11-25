import { validateRegistry } from "../config/service-registry.js";
const STATUSES=new Set(["planned","in-progress","available","maintenance","retired"]);
export function buildProductAdminRows(registry,flags={}) {
 const errors=validateRegistry(registry);
 if(errors.length) throw new Error("Invalid service registry: "+errors.join(" "));
 return registry.services.map(service=>Object.freeze({
  id:service.id,name:service.name,category:service.category??"uncategorized",
  status:service.status,featureFlag:service.featureFlag??null,
  flagEnabled:service.featureFlag?flags[service.featureFlag]===true:true,
  requiresAuthentication:service.requiresAuthentication===true,
  integrationMode:service.integrationMode??"unspecified",
  operationallyEnabled:service.status==="available"&&(!service.featureFlag||flags[service.featureFlag]===true),
  pricingState:"not-configured",
  note:service.status==="retired"?"Retired from the catalogue":service.status==="maintenance"?"Temporarily unavailable":service.status==="available"?"Registry says available; verify integrations before public activation":"Not marked available in the service registry"
 }));
}
export function filterProductRows(rows,{query="",category="all",status="all",activation="all"}={}) {
 const q=String(query).trim().toLowerCase();
 return rows.filter(row=>(category==="all"||row.category===category)&&(status==="all"||row.status===status)&&(activation==="all"||(activation==="enabled"&&row.operationallyEnabled)||(activation==="disabled"&&!row.operationallyEnabled))&&(!q||[row.id,row.name,row.category,row.integrationMode,row.featureFlag].join(" ").toLowerCase().includes(q)));
}
export function validateProductChange({currentStatus,nextStatus,actorCanManage=false,actorId,targetProductId,reason=""}={}) {
 if(!actorCanManage) return {allowed:false,code:"FORBIDDEN"};
 if(!actorId||!targetProductId||!STATUSES.has(nextStatus)) return {allowed:false,code:"INVALID_REQUEST"};
 if(currentStatus==="retired"&&nextStatus!=="retired") return {allowed:false,code:"RETIRED_REACTIVATION_REQUIRES_REVIEW"};
 if(currentStatus===nextStatus) return {allowed:false,code:"NO_CHANGE"};
 if(typeof reason!=="string"||reason.trim().length<12) return {allowed:false,code:"CHANGE_REASON_REQUIRED"};
 return {allowed:true,code:"CHANGE_PROPOSAL_REQUIRED",requiresApproval:true,auditRequired:true,expectedCurrentStatus:currentStatus};
}
export const PRODUCT_STATUS_OPTIONS=Object.freeze(["planned","in-progress","available","maintenance","retired"]);
