const ACTIONS=Object.freeze(["read","analyze","export","upload","review","manage_access"]);
const CAPABILITIES=Object.freeze({
 read:"analytics:ecosystem:read",analyze:"analytics:ecosystem:analyze",
 export:"analytics:reports:export",upload:"analytics:analysis:upload",
 review:"analytics:analysis:review",manage_access:"analytics:access:manage"
});
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const validScope=scope=>scope&&Array.isArray(scope.moduleIds)&&Array.isArray(scope.departmentIds);
export function evaluateEcosystemAnalyticsAccess({actor,action,moduleId=null,departmentId=null}={}){
 if(!actor||typeof actor.accountId!=="string"||!actor.accountId.trim())fail("AUTH_REQUIRED","Verified account identity is required.");
 if(!ACTIONS.includes(action))fail("INVALID_ACTION","Unsupported analytics action.");
 if(typeof actor.isSuperAdmin!=="boolean"||!Array.isArray(actor.capabilities)||!validScope(actor.scope))fail("ACCESS_CONTEXT_UNAVAILABLE","Trusted analytics permissions and scope are required.");
 const granted=new Set(actor.capabilities.filter(x=>typeof x==="string"));
 const allowed=actor.isSuperAdmin||granted.has(CAPABILITIES[action]);
 if(!allowed)fail("FORBIDDEN","This analytics action has not been assigned to this account.");
 if(!actor.isSuperAdmin){
  if(moduleId&& !actor.scope.moduleIds.includes(moduleId))fail("MODULE_SCOPE_DENIED","This module is outside the assigned analytics scope.");
  if(departmentId&&!actor.scope.departmentIds.includes("*")&&!actor.scope.departmentIds.includes(departmentId))fail("DEPARTMENT_SCOPE_DENIED","This department is outside the assigned analytics scope.");
 }
 return Object.freeze({allowed:true,action,superAdmin:actor.isSuperAdmin,scope:actor.isSuperAdmin?{allModules:true,allDepartments:true}:{moduleIds:Object.freeze([...actor.scope.moduleIds]),departmentIds:Object.freeze([...actor.scope.departmentIds])}});
}
export const ECOSYSTEM_ANALYTICS_CAPABILITIES=CAPABILITIES;
export const ECOSYSTEM_ANALYTICS_ACTIONS=ACTIONS;
