import {createHash} from "node:crypto";
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const text=v=>typeof v==="string"&&v.trim().length>0;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ROLE_KEY=/^[a-z][a-z0-9-]{2,39}$/;
const DEPT=/^[A-Za-z0-9][A-Za-z0-9._:-]{1,99}$/;
const hash=v=>createHash("sha256").update(v).digest("hex");
const RESERVED=new Set(["super-admin"]);
const ANALYTICS_CAPABILITIES=new Set(["analytics:ecosystem:read","analytics:ecosystem:analyze","analytics:reports:export","analytics:analysis:upload","analytics:analysis:review","analytics:access:manage"]);
const MODULE_ID=/^[a-z0-9][a-z0-9-]{1,79}$/;
function reason(v){if(!text(v)||v.trim().length<8||v.trim().length>500)fail("INVALID_REASON","Provide a meaningful reason between 8 and 500 characters.");return hash(v.trim());}
function roleInput(value,actorCaps,scope){
 if(!value||typeof value!=="object"||Array.isArray(value))fail("INVALID_ROLE","Role details are required.");
 const key=value.key,name=value.name,description=value.description??"",roleScope=value.scope,departmentId=value.departmentId??null,caps=value.capabilities,moduleIds=value.moduleIds??[];
 if(!text(key)||!ROLE_KEY.test(key)||RESERVED.has(key)||!text(name)||name.trim().length>80||typeof description!=="string"||description.length>500)fail("INVALID_ROLE","Role key, name or description is invalid.");
 if(!["global","department"].includes(roleScope))fail("INVALID_ROLE","Role scope must be global or department.");
 if(roleScope==="global"&&!actorCaps.includes("admin:permissions:global"))fail("FORBIDDEN","Only a global access administrator can create global roles.");
 if(roleScope==="department"&&(!text(departmentId)||!DEPT.test(departmentId)))fail("INVALID_ROLE","A valid department ID is required.");
 if(roleScope==="department"&&!scope.allDepartments&&!scope.departmentIds.includes(departmentId))fail("FORBIDDEN","You cannot manage roles outside your department scope.");
 if(roleScope==="global"&&departmentId!==null)fail("INVALID_ROLE","Global roles cannot have a department ID.");
 if(!Array.isArray(caps)||caps.length===0||caps.length>100||caps.some(x=>typeof x!=="string")||new Set(caps).size!==caps.length)fail("INVALID_CAPABILITIES","Select one or more unique capabilities.");
 if(!Array.isArray(moduleIds)||moduleIds.some(x=>typeof x!=="string"||!MODULE_ID.test(x))||new Set(moduleIds).size!==moduleIds.length)fail("INVALID_MODULE_SCOPE","Analytics module scope is invalid.");
 if(caps.some(x=>ANALYTICS_CAPABILITIES.has(x))&&moduleIds.length===0)fail("INVALID_MODULE_SCOPE","Analytics roles must be assigned at least one module.");
 if(caps.includes("admin:permissions:supermanage")||caps.includes("admin:permissions:global"))fail("FORBIDDEN","Root and global access-control capabilities cannot be delegated.");
 if(caps.includes("finance:disbursements:authorize")&&(roleScope!=="global"||!actorCaps.includes("admin:permissions:supermanage")))fail("FORBIDDEN","Final company payment authorization can only be delegated by a root administrator to a global role.");
 if(caps.includes("admin:permissions:manage")&&!actorCaps.includes("admin:permissions:supermanage"))fail("FORBIDDEN","Only the root administrator can delegate role-management authority.");
 if(!actorCaps.includes("admin:permissions:supermanage")&&caps.some(x=>!actorCaps.includes(x)))fail("FORBIDDEN","You cannot grant capabilities that you do not hold.");
 return {key,name:name.trim(),description:description.trim(),scope:roleScope,departmentId:roleScope==="department"?departmentId:null,capabilities:caps,moduleIds};
}
export function createRolePermissionsService({repository,resolveAccess,resolveDepartmentScope,resolveModuleScope,verifyTargetAccount}={}){
 if(!repository||typeof repository.transaction!=="function"||typeof repository.listRoles!=="function"||typeof repository.listAssignments!=="function"||typeof repository.getCapabilities!=="function"||typeof resolveAccess!=="function"||typeof resolveDepartmentScope!=="function"||typeof resolveModuleScope!=="function"||typeof verifyTargetAccount!=="function")throw new TypeError("Role repository and trusted access/account resolvers are required.");
 async function context(actor){
  if(!actor||!UUID.test(actor.accountId||""))fail("AUTH_REQUIRED","A verified account identity is required.");
  const [access,scope,moduleScope]=await Promise.all([resolveAccess({accountId:actor.accountId}),resolveDepartmentScope({accountId:actor.accountId}),resolveModuleScope({accountId:actor.accountId})]);
  if(!access||!Array.isArray(access.capabilities)||!access.capabilities.includes("admin:permissions:manage"))fail("FORBIDDEN","Role-management permission is required.");
  if(!scope||typeof scope.allDepartments!=="boolean"||!Array.isArray(scope.departmentIds)||!moduleScope||!Array.isArray(moduleScope.moduleIds))fail("SCOPE_UNAVAILABLE","Trusted department or analytics module scope is unavailable.");
  return {actorId:actor.accountId,capabilities:access.capabilities,scope,moduleScope};
 }
 async function validateCatalog(caps,moduleIds=[]){
  const rows=await repository.getCapabilities(caps),byKey=new Map(rows.map(x=>[x.capability_key,x]));
  if(caps.some(c=>!byKey.has(c)||byKey.get(c).assignable!==true))fail("INVALID_CAPABILITIES","One or more capabilities are unknown or reserved.");
  if(moduleIds.length){if(typeof repository.getAnalyticsModules!=="function")fail("SCOPE_UNAVAILABLE","Analytics module catalogue is unavailable.");const modules=await repository.getAnalyticsModules(moduleIds);if(modules.length!==moduleIds.length)fail("INVALID_MODULE_SCOPE","One or more analytics modules are not active in the central catalogue.");}
 }
 function assertRoleScope(role,ctx){
  if(role.scope==="global"&&!ctx.capabilities.includes("admin:permissions:global"))fail("FORBIDDEN","Global role access is outside your authority.");
  if(role.scope==="department"&&!ctx.scope.allDepartments&&!ctx.scope.departmentIds.includes(role.departmentId))fail("FORBIDDEN","This role is outside your department scope.");
  if(role.capabilities?.includes("finance:disbursements:authorize")&&(role.scope!=="global"||!ctx.capabilities.includes("admin:permissions:supermanage")))fail("FORBIDDEN","Final company payment authorization is restricted to global roles managed by a root administrator.");
  if(role.capabilities?.includes("admin:permissions:manage")&&!ctx.capabilities.includes("admin:permissions:supermanage"))fail("FORBIDDEN","Only the root administrator can assign role-management authority.");
  if(!ctx.capabilities.includes("admin:permissions:supermanage")&&role.capabilities?.some(c=>!ctx.capabilities.includes(c)))fail("FORBIDDEN","You cannot grant capabilities that you do not hold.");
 }
 return Object.freeze({
  async listRoles({actor}={}){
   const ctx=await context(actor);
   return {roles:await repository.listRoles({allDepartments:ctx.scope.allDepartments,departmentIds:ctx.scope.departmentIds})};
  },
  async createRole({actor,role,reason:why}={}){
   const ctx=await context(actor),reasonHash=reason(why),input=roleInput(role,ctx.capabilities,ctx.scope);
   if(!ctx.capabilities.includes("admin:permissions:supermanage")&&input.moduleIds.some(id=>!ctx.moduleScope.moduleIds.includes(id)))fail("FORBIDDEN","You cannot grant analytics access to modules outside your own assigned scope.");
   await validateCatalog(input.capabilities,input.moduleIds);
   return repository.transaction(async tx=>{
    const created=await tx.createRole({role:{...input,createdBy:ctx.actorId}});
    await tx.appendAudit({actorId:ctx.actorId,targetId:created.id,departmentId:input.departmentId,action:"access.role.created",reasonHash,metadata:{roleId:created.id,roleKey:created.key,scope:created.scope,capabilityCount:created.capabilities.length,moduleIds:[...created.moduleIds]}});
    return created;
   });
  },
  async updateRole({actor,roleId,version,role,reason:why}={}){
   const ctx=await context(actor),reasonHash=reason(why);
   if(!UUID.test(roleId||"")||!Number.isInteger(version)||version<1)fail("INVALID_ROLE","Role ID and current version are required.");
   return repository.transaction(async tx=>{
    const existing=await tx.getRole({roleId});if(!existing)fail("ROLE_NOT_FOUND","Role was not found.");
    if(existing.systemManaged)fail("SYSTEM_ROLE_PROTECTED","System-managed roles cannot be edited.");
    assertRoleScope(existing,ctx);
    const input=roleInput({...role,key:existing.key,scope:existing.scope,departmentId:existing.departmentId,moduleIds:role.moduleIds??existing.moduleIds??[]},ctx.capabilities,ctx.scope);
    if(!ctx.capabilities.includes("admin:permissions:supermanage")&&input.moduleIds.some(id=>!ctx.moduleScope.moduleIds.includes(id)))fail("FORBIDDEN","You cannot grant analytics access to modules outside your own assigned scope.");
    await validateCatalog(input.capabilities,input.moduleIds);
    const updated=await tx.updateRole({roleId,version,role:input,updatedBy:ctx.actorId});
    await tx.appendAudit({actorId:ctx.actorId,targetId:roleId,departmentId:existing.departmentId,action:"access.role.updated",reasonHash,metadata:{roleId,roleKey:existing.key,version:updated.version,capabilityCount:updated.capabilities.length,moduleIds:{before:[...(existing.moduleIds||[])],after:[...updated.moduleIds]}}});
    return updated;
   });
  },
  async listAssignments({actor,accountId=null}={}){
   const ctx=await context(actor);
   if(accountId!==null&&!UUID.test(accountId))fail("INVALID_QUERY","Account filter must be a valid account ID.");
   return {assignments:await repository.listAssignments({accountId,allDepartments:ctx.scope.allDepartments,departmentIds:ctx.scope.departmentIds})};
  },
  async assignRole({actor,targetAccountId,roleId,departmentId=null,reason:why}={}){
   const ctx=await context(actor),reasonHash=reason(why);
   if(!UUID.test(targetAccountId||"")||!UUID.test(roleId||""))fail("INVALID_ASSIGNMENT","Target account and role IDs must be valid.");
   if(targetAccountId===ctx.actorId)fail("SELF_ASSIGNMENT_BLOCKED","You cannot assign a role to yourself.");
   if(!await verifyTargetAccount(targetAccountId))fail("ACCOUNT_NOT_FOUND","Target account does not exist in the identity provider.");
   return repository.transaction(async tx=>{
    const role=await tx.getRole({roleId});if(!role)fail("ROLE_NOT_FOUND","Role was not found.");
    assertRoleScope(role,ctx);
    if(role.scope==="global"&&departmentId!==null)fail("INVALID_ASSIGNMENT","Global roles cannot be assigned to a department.");
    if(role.scope==="department"&&departmentId!==role.departmentId)fail("INVALID_ASSIGNMENT","The assignment department must match the role's department.");
    const assignment=await tx.assignRole({targetAccountId,roleId,departmentId:role.departmentId,assignedBy:ctx.actorId,reasonHash});
    await tx.appendAudit({actorId:ctx.actorId,targetId:targetAccountId,departmentId:role.departmentId,action:"access.role.assigned",reasonHash,metadata:{roleId,roleKey:role.key,scope:role.scope}});
    return assignment;
   });
  },
  async revokeAssignment({actor,assignmentId,reason:why}={}){
   const ctx=await context(actor),reasonHash=reason(why);
   if(!UUID.test(assignmentId||""))fail("INVALID_ASSIGNMENT","Assignment ID is invalid.");
   return repository.transaction(async tx=>{
    const assignment=await tx.getAssignment({assignmentId});if(!assignment)fail("ASSIGNMENT_NOT_FOUND","Active assignment was not found.");
    if(assignment.account_id===ctx.actorId)fail("SELF_REVOCATION_BLOCKED","You cannot revoke your own access.");
    assertRoleScope({scope:assignment.scope,departmentId:assignment.department_id,capabilities:assignment.capabilities},ctx);
    if(assignment.capabilities.includes("admin:permissions:supermanage")&&await tx.countActiveSuperAdmins()<=1)fail("LAST_SUPER_ADMIN","The last active root administrator cannot be removed.");
    const revoked=await tx.revokeAssignment({assignmentId,revokedBy:ctx.actorId,reasonHash});
    if(!revoked)fail("ASSIGNMENT_NOT_FOUND","Active assignment was not found.");
    await tx.appendAudit({actorId:ctx.actorId,targetId:assignment.account_id,departmentId:assignment.department_id,action:"access.role.revoked",reasonHash,metadata:{roleId:assignment.role_id,roleKey:assignment.role_key}});
    return {id:assignmentId,revoked:true};
   });
  }
 });
}
