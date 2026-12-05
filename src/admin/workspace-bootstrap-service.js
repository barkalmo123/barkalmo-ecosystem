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
  const granted=new Set(access.capabilities.filter(value=>typeof value==="string"));
  const roleKeys=new Set(Array.isArray(access.roles)?access.roles.filter(role=>role&&typeof role.key==="string").map(role=>role.key):[]);
  const isSuperAdmin=roleKeys.has("super-admin")&&granted.has("admin:dashboard:read");
  const navigation=buildAdminNavigation(access.capabilities,ADMIN_MODULES,{includeControlCentre:isSuperAdmin});
  if(!navigation.length)fail("FORBIDDEN","No administrator workspaces have been assigned to this account.");
  // Superadmins receive a complete directory for oversight. This is display
  // metadata only; inaccessible entries are not added to navigation or grants.
  const administratorDirectory=roleKeys.has("super-admin")?ADMIN_MODULES.map(({id,label,group,permission,additionalPermissions=[],href,status,sensitive})=>({
   id,label,group,href,status,sensitive:Boolean(sensitive),
   accessible:granted.has(permission)
  })): [];
  return Object.freeze({navigation,administratorDirectory:Object.freeze(administratorDirectory),scope:{allDepartments:scope.allDepartments,departmentCount:scope.allDepartments?null:scope.departmentIds.length}});
 }});
}
