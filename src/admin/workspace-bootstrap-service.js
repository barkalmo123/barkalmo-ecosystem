import {ADMIN_MODULES,buildAdminNavigation} from "./navigation.js";
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const ADMIN_CAPABILITIES=new Set(ADMIN_MODULES.flatMap(module=>[module.permission,...(module.additionalPermissions??[])]));
export function createWorkspaceBootstrapService({resolveAccess,resolveDepartmentScope}={}){
 if(typeof resolveAccess!=="function"||typeof resolveDepartmentScope!=="function")throw new TypeError("Trusted access resolvers are required.");
 return Object.freeze({async getBootstrap({actor}={}){
  if(!actor||typeof actor.accountId!=="string"||!actor.accountId.trim())fail("AUTH_REQUIRED","Verified account identity is required.");
  const [access,scope]=await Promise.all([resolveAccess({accountId:actor.accountId}),resolveDepartmentScope({accountId:actor.accountId})]);
  if(!access||!Array.isArray(access.capabilities)||!access.capabilities.some(capability=>ADMIN_CAPABILITIES.has(capability)))fail("FORBIDDEN","Administrator workspace access is not permitted.");
  if(!scope||typeof scope.allDepartments!=="boolean"||!Array.isArray(scope.departmentIds))fail("SCOPE_UNAVAILABLE","Trusted department scope is unavailable.");
  const navigation=buildAdminNavigation(access.capabilities);
  if(!navigation.length)fail("FORBIDDEN","No administrator workspaces have been assigned to this account.");
  return Object.freeze({navigation,scope:{allDepartments:scope.allDepartments,departmentCount:scope.allDepartments?null:scope.departmentIds.length}});
 }});
}
