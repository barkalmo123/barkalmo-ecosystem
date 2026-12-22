import {ECOSYSTEM_ANALYTICS_CAPABILITIES} from "./analytics-access.js";
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const uniqueStrings=value=>Array.isArray(value)&&value.every(item=>typeof item==="string"&&item.trim().length>0)&&new Set(value).size===value.length;
export function createTrustedAnalyticsActorResolver({resolveAccess,resolveDepartmentScope,resolveModuleScope}={}){
 if(typeof resolveAccess!=="function"||typeof resolveDepartmentScope!=="function"||typeof resolveModuleScope!=="function")throw new TypeError("Trusted account, department and module scope resolvers are required.");
 return async function resolveAnalyticsActor({accountId}={}){
  if(typeof accountId!=="string"||!accountId.trim())fail("AUTH_REQUIRED","Verified account identity is required.");
  const [access,departmentScope,moduleScope]=await Promise.all([
   resolveAccess({accountId}),
   resolveDepartmentScope({accountId}),
   resolveModuleScope({accountId})
  ]);
  if(!access||!Array.isArray(access.capabilities)||!Array.isArray(access.roles))fail("ACCESS_CONTEXT_UNAVAILABLE","Trusted account capabilities are unavailable.");
  if(!departmentScope||!Array.isArray(departmentScope.departmentIds)||typeof departmentScope.allDepartments!=="boolean")fail("ACCESS_CONTEXT_UNAVAILABLE","Trusted department scope is unavailable.");
  if(!moduleScope||!Array.isArray(moduleScope.moduleIds))fail("ACCESS_CONTEXT_UNAVAILABLE","Trusted module scope is unavailable.");
  if(!uniqueStrings(access.capabilities)||!uniqueStrings(departmentScope.departmentIds)||!uniqueStrings(moduleScope.moduleIds))fail("ACCESS_CONTEXT_UNAVAILABLE","Trusted access data is malformed.");
  const roleKeys=new Set(access.roles.filter(role=>role&&typeof role.key==="string").map(role=>role.key));
  const capabilities=access.capabilities.filter(value=>Object.values(ECOSYSTEM_ANALYTICS_CAPABILITIES).includes(value));
  return Object.freeze({
   accountId,
   isSuperAdmin:roleKeys.has("super-admin")&&access.capabilities.includes("admin:dashboard:read"),
   capabilities:Object.freeze(capabilities),
   scope:Object.freeze({moduleIds:Object.freeze([...moduleScope.moduleIds]),departmentIds:Object.freeze(departmentScope.allDepartments?["*"]:[...departmentScope.departmentIds])})
  });
 };
}
