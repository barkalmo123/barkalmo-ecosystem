import { ADMIN_MODULES, buildAdminNavigation } from "./navigation.js";

const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const isObject=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
const CAPABILITY_PATTERN=/^[a-z][a-z0-9-]*(?::[a-z][a-z0-9-]*){1,5}$/;
const KNOWN_CAPABILITIES=Object.freeze([...new Set(ADMIN_MODULES.flatMap(item=>[item.permission,...(item.additionalPermissions??[])]))]);

/**
 * Builds navigation from authoritative access grants. resolveAccess must query
 * the identity/authorization store using the verified account ID; never pass
 * client-supplied roles or permissions into this service.
 */
export function createAdminWorkspaceService({resolveAccess}={}){
 if(typeof resolveAccess!=="function")throw new TypeError("Trusted resolveAccess adapter is required.");
 return Object.freeze({
  async getBootstrap({actor}={}){
   if(!actor||typeof actor.accountId!=="string"||!actor.accountId.trim())fail("AUTH_REQUIRED","Verified account identity is required.");
   const access=await resolveAccess({accountId:actor.accountId});
   if(!isObject(access)||!Array.isArray(access.capabilities))fail("ACCESS_UNAVAILABLE","Authoritative access grants are unavailable.");
   const capabilities=[...new Set(access.capabilities.filter(value=>typeof value==="string"&&CAPABILITY_PATTERN.test(value)&&KNOWN_CAPABILITIES.includes(value)))];
   const roles=Array.isArray(access.roles)?access.roles:[];
   const isSuperAdmin=roles.some(role=>role?.key==="super-admin")&&capabilities.includes("admin:dashboard:read");
   const navigation=buildAdminNavigation(capabilities,ADMIN_MODULES,{includeControlCentre:isSuperAdmin});
   return Object.freeze({
    navigation:Object.freeze(navigation),
    accessVersion:typeof access.version==="string"?access.version:null,
    generatedAt:new Date().toISOString()
   });
  }
 });
}
