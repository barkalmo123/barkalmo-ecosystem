import { ADMIN_MODULES } from "./navigation.js";
import { ECOSYSTEM_ANALYTICS_CAPABILITIES } from "../analytics/analytics-access.js";
const KNOWN_CAPABILITIES=new Set([...ADMIN_MODULES.flatMap(item=>[item.permission,...(item.additionalPermissions??[])]),...Object.values(ECOSYSTEM_ANALYTICS_CAPABILITIES)]);
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const object=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
const text=value=>typeof value==="string"&&value.trim().length>0;
const ID=/^[A-Za-z0-9][A-Za-z0-9_-]{2,79}$/;
const ROLE_KEY=/^[a-z][a-z0-9-]{2,39}$/;
const uniqueCapabilities=value=>Array.isArray(value)&&value.length>0&&value.length<=KNOWN_CAPABILITIES.size&&value.every(x=>typeof x==="string"&&KNOWN_CAPABILITIES.has(x))&&new Set(value).size===value.length;
export function createRolePermissionService({repository,resolveAccess,resolveDepartmentScope,idFactory,clock=()=>new Date().toISOString()}={}){
 if(!repository||typeof repository.transaction!=="function")throw new TypeError("Transactional access repository is required.");
 if(typeof resolveAccess!=="function"||typeof resolveDepartmentScope!=="function"||typeof idFactory!=="function")throw new TypeError("Trusted access, department-scope and ID adapters are required.");
 async function context(actor){
  if(!actor||!text(actor.accountId))fail("AUTH_REQUIRED","Verified account identity is required.");
  const access=await resolveAccess({accountId:actor.accountId});
  if(!access||!Array.isArray(access.capabilities)||!access.capabilities.includes("admin:permissions:manage"))fail("FORBIDDEN","You do not have permission to manage access.");
  const scope=await resolveDepartmentScope({accountId:actor.accountId});
  if(!scope||typeof scope.allDepartments!=="boolean"||!Array.isArray(scope.departmentIds))fail("ACCESS_UNAVAILABLE","Department scope is unavailable.");
  return {accountId:actor.accountId,scope};
 }
 function validateScope(scope,departmentId,actorScope){
  if(scope==="global"){if(!actorScope.allDepartments)fail("FORBIDDEN","Only globally authorized administrators can create global roles.");if(departmentId!==null)fail("INVALID_ROLE","Global roles cannot be restricted to one department.");return;}
  if(scope!=="department"||!text(departmentId))fail("INVALID_ROLE","Department roles require a department.");
  if(!actorScope.allDepartments&&!actorScope.departmentIds.includes(departmentId))fail("FORBIDDEN","The department is outside your assigned scope.");
 }
 function validateRoleInput(input,{partial=false}={}){
  if(!object(input))fail("INVALID_ROLE","Role details must be an object.");
  const allowed=["key","name","description","scope","departmentId","capabilities"];
  if(Object.keys(input).some(k=>!allowed.includes(k)))fail("INVALID_ROLE","Role contains unsupported fields.");
  if(!partial&&(!text(input.key)||!ROLE_KEY.test(input.key)))fail("INVALID_ROLE","Role key is invalid.");
  if(input.name!==undefined&&(!text(input.name)||input.name.trim().length>80))fail("INVALID_ROLE","Role name is invalid.");
  if(input.description!==undefined&&(typeof input.description!=="string"||input.description.length>500))fail("INVALID_ROLE","Role description is invalid.");
  if(input.scope!==undefined&&!["global","department"].includes(input.scope))fail("INVALID_ROLE","Role scope is invalid.");
  if(input.departmentId!==undefined&&input.departmentId!==null&&!ID.test(input.departmentId))fail("INVALID_ROLE","Department ID is invalid.");
  if(input.capabilities!==undefined&&!uniqueCapabilities(input.capabilities))fail("INVALID_CAPABILITIES","Capabilities are unsupported or duplicated.");
 }
 async function audit(tx,event){if(typeof tx.appendAudit!=="function")fail("AUDIT_UNAVAILABLE","Access audit storage is required.");await tx.appendAudit({...event,occurredAt:clock()});}
 return Object.freeze({
  async listRoles({actor}={}){
   const ctx=await context(actor);
   return repository.transaction(async tx=>(await tx.listRoles()).filter(role=>role.scope==="global"||ctx.scope.allDepartments||ctx.scope.departmentIds.includes(role.departmentId)).map(({id,key,name,description,scope,departmentId,capabilities,version,system})=>({id,key,name,description,scope,departmentId,capabilities,version,system:Boolean(system)})));
  },
  async createRole({actor,role,reason}={}){
   const ctx=await context(actor);validateRoleInput(role);if(!text(role.name))fail("INVALID_ROLE","Role name is required.");if(!uniqueCapabilities(role.capabilities))fail("INVALID_CAPABILITIES","A non-empty set of supported capabilities is required.");if(!text(reason)||reason.length>500)fail("INVALID_REASON","A reason is required.");validateScope(role.scope,role.departmentId??null,ctx.scope);
   return repository.transaction(async tx=>{if(typeof tx.canGrantCapabilities!=="function"||!await tx.canGrantCapabilities({actorId:ctx.accountId,capabilities:role.capabilities,departmentId:role.departmentId??null}))fail("FORBIDDEN","You cannot grant one or more capabilities.");if(await tx.findRoleByKey(role.key))fail("ROLE_KEY_EXISTS","Role key already exists.");const created={id:idFactory(),key:role.key,name:role.name.trim(),description:role.description??"",scope:role.scope,departmentId:role.departmentId??null,capabilities:[...role.capabilities],version:1,system:false,createdBy:ctx.accountId,createdAt:clock()};await tx.insertRole(created);await audit(tx,{actorId:ctx.accountId,action:"access.role.created",targetId:created.id,reason,after:created});return created;});
  },
  async updateRole({actor,roleId,changes,expectedVersion,reason}={}){
   const ctx=await context(actor);if(!ID.test(roleId)||!Number.isSafeInteger(expectedVersion)||!text(reason)||reason.length>500)fail("INVALID_CHANGE","Role ID, version and reason are required.");validateRoleInput(changes,{partial:true});if(!Object.keys(changes).length)fail("INVALID_CHANGE","At least one role field must change.");
   return repository.transaction(async tx=>{const current=await tx.getRole(roleId);if(!current)fail("ROLE_NOT_FOUND","Role not found.");if(current.system)fail("SYSTEM_ROLE_IMMUTABLE","System roles cannot be edited.");if(current.scope==="global"&&!ctx.scope.allDepartments)fail("FORBIDDEN","Global roles are outside your department authority.");if(current.scope==="department"&&!ctx.scope.allDepartments&&!ctx.scope.departmentIds.includes(current.departmentId))fail("FORBIDDEN","Role is outside your department scope.");if(current.version!==expectedVersion)fail("STALE_ROLE","Role changed; refresh before editing.");const next={...current,...changes,name:changes.name?.trim()??current.name,description:changes.description??current.description,capabilities:changes.capabilities?[...changes.capabilities]:current.capabilities,version:current.version+1,updatedBy:ctx.accountId,updatedAt:clock()};if(changes.scope!==undefined||changes.departmentId!==undefined)validateScope(next.scope,next.departmentId??null,ctx.scope);if(typeof tx.canGrantCapabilities!=="function"||!await tx.canGrantCapabilities({actorId:ctx.accountId,capabilities:next.capabilities,departmentId:next.departmentId??null}))fail("FORBIDDEN","You cannot grant one or more capabilities.");if(typeof tx.assertRoleChangeAllowed!=="function")fail("ACCESS_UNAVAILABLE","Role-change safety policy is unavailable.");await tx.assertRoleChangeAllowed({actorId:ctx.accountId,before:current,after:next});await tx.updateRole(next,{expectedVersion});await audit(tx,{actorId:ctx.accountId,action:"access.role.updated",targetId:roleId,reason,before:current,after:next});return next;});
  },
  async assignRole({actor,targetAccountId,roleId,departmentId=null,reason}={}){
   const ctx=await context(actor);if(!ID.test(targetAccountId)||!ID.test(roleId)||targetAccountId===ctx.accountId||!text(reason)||reason.length>500)fail("INVALID_ASSIGNMENT","A different target account, role and reason are required.");
   return repository.transaction(async tx=>{const role=await tx.getRole(roleId);if(!role)fail("ROLE_NOT_FOUND","Role not found.");if(role.scope==="global"&&!ctx.scope.allDepartments)fail("FORBIDDEN","Global roles are outside your department authority.");if(role.scope==="department"){if(!role.departmentId||departmentId!==role.departmentId)fail("INVALID_ASSIGNMENT","Assignment department must match the role department.");if(!ctx.scope.allDepartments&&!ctx.scope.departmentIds.includes(role.departmentId))fail("FORBIDDEN","Role is outside your department scope.");}else if(departmentId!==null)fail("INVALID_ASSIGNMENT","Global roles do not take a department assignment.");if(typeof tx.accountExists!=="function"||!await tx.accountExists(targetAccountId))fail("ACCOUNT_NOT_FOUND","Target account not found.");if(typeof tx.canGrantCapabilities!=="function"||!await tx.canGrantCapabilities({actorId:ctx.accountId,capabilities:role.capabilities,departmentId:role.departmentId??null}))fail("FORBIDDEN","You cannot grant one or more capabilities.");const assignment={id:idFactory(),accountId:targetAccountId,roleId,departmentId,assignedBy:ctx.accountId,assignedAt:clock(),active:true};await tx.insertAssignment(assignment);await audit(tx,{actorId:ctx.accountId,action:"access.role.assigned",targetId:assignment.id,reason,after:assignment});return assignment;});
  },
  async revokeAssignment({actor,assignmentId,reason}={}){
   const ctx=await context(actor);if(!ID.test(assignmentId)||!text(reason)||reason.length>500)fail("INVALID_ASSIGNMENT","Assignment ID and reason are required.");
   return repository.transaction(async tx=>{const current=await tx.getAssignment(assignmentId);if(!current||!current.active)fail("ASSIGNMENT_NOT_FOUND","Active assignment not found.");if(current.departmentId&&!ctx.scope.allDepartments&&!ctx.scope.departmentIds.includes(current.departmentId))fail("FORBIDDEN","Assignment is outside your department scope.");if(!current.departmentId&&!ctx.scope.allDepartments)fail("FORBIDDEN","Global assignments are outside your department authority.");if(typeof tx.assertAssignmentRevocationAllowed!=="function")fail("ACCESS_UNAVAILABLE","Assignment-revocation safety policy is unavailable.");await tx.assertAssignmentRevocationAllowed({actorId:ctx.accountId,assignment:current});const result=await tx.revokeAssignment({assignmentId,revokedBy:ctx.accountId,revokedAt:clock(),reason});await audit(tx,{actorId:ctx.accountId,action:"access.role.revoked",targetId:assignmentId,reason,before:current,after:result});return result;});
  },
  async listAssignments({actor,targetAccountId=null,departmentId=null}={}){
   const ctx=await context(actor);if(targetAccountId!==null&&!ID.test(targetAccountId))fail("INVALID_QUERY","Account ID is invalid.");if(departmentId!==null&&(!ID.test(departmentId)||!ctx.scope.allDepartments&&!ctx.scope.departmentIds.includes(departmentId)))fail("FORBIDDEN","Department is outside your scope.");
   return repository.transaction(async tx=>tx.listAssignments({targetAccountId,departmentId:ctx.scope.allDepartments?departmentId:departmentId??undefined,allowedDepartmentIds:ctx.scope.allDepartments?null:ctx.scope.departmentIds}));
  }
 });
}
