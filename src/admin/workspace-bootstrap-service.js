import {buildAdminNavigation} from "./navigation.js";
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
export function createWorkspaceBootstrapService({resolveAccess,resolveDepartmentScope}={}){
 if(typeof resolveAccess!=="function"||typeof resolveDepartmentScope!=="function")throw new TypeError("Trusted access resolvers are required.");
 return Object.freeze({async getBootstrap({actor}={}){
  if(!actor||typeof actor.accountId!=="string")fail("AUTH_REQUIRED","Verified account identity is required.");
  const [access,scope]=await Promise.all([resolveAccess({accountId:actor.accountId}),resolveDepartmentScope({accountId:actor.accountId})]);
  if(!access||!Array.isArray(access.capabilities)||!access.capabilities.includes("admin:dashboard:read"))fail("FORBIDDEN","Administrator workspace access is not permitted.");
  if(!scope||typeof scope.allDepartments!=="boolean"||!Array.isArray(scope.departmentIds))fail("SCOPE_UNAVAILABLE","Trusted department scope is unavailable.");
  return Object.freeze({navigation:buildAdminNavigation(access.capabilities),scope:{allDepartments:scope.allDepartments,departmentCount:scope.allDepartments?null:scope.departmentIds.length}});
 }});
}
