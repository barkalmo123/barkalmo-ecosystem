const send=(s,d)=>new Response(JSON.stringify(d),{status:s,headers:{"content-type":"application/json","cache-control":"no-store"}});
async function read(req){if(!(req.body instanceof Uint8Array)||req.body.length>16000)throw Object.assign(new Error("Invalid body"),{code:"INVALID_ASSIGNMENT"});try{return JSON.parse(new TextDecoder().decode(req.body));}catch{throw Object.assign(new Error("Invalid JSON"),{code:"INVALID_ASSIGNMENT"});}}
function exact(b,keys){if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).some(k=>!keys.includes(k)))throw Object.assign(new Error("Unsupported fields"),{code:"INVALID_ASSIGNMENT"});}
const codes={SCOPE_UNAVAILABLE:503,AUTH_REQUIRED:401,FORBIDDEN:403,INVALID_REASON:400,INVALID_ROLE:400,INVALID_CAPABILITIES:400,INVALID_MODULE_SCOPE:400,INVALID_ASSIGNMENT:400,INVALID_QUERY:400,ROLE_NOT_FOUND:404,ASSIGNMENT_NOT_FOUND:404,ACCOUNT_NOT_FOUND:404,ALREADY_EXISTS:409,STALE_ROLE_VERSION:409,SYSTEM_ROLE_PROTECTED:403,SELF_ASSIGNMENT_BLOCKED:403,SELF_REVOCATION_BLOCKED:403,LAST_SUPER_ADMIN:409};
export function createRolePermissionsDispatch({service}={}){if(!service)throw new TypeError("Service required");return async(route,req)=>{
 if(route?.id!=="admin-role-permissions")return send(404,{error:{code:"ROUTE_NOT_FOUND"}});
 const actor={accountId:req.identity?.subject};if(!actor.accountId)return send(401,{error:{code:"AUTHENTICATION_REQUIRED"}});
 try{const p=req.pathname,m=req.method;
 if(m==="GET"&&p==="/v1/admin/access/roles")return send(200,{data:await service.listRoles({actor})});
 if(m==="POST"&&p==="/v1/admin/access/roles"){const b=await read(req);exact(b,["role","reason"]);return send(201,{data:await service.createRole({actor,role:b.role,reason:b.reason})});}
 const roleParts=p.split("/");const roleId=roleParts.length===6?roleParts[5]:null;
 if(m==="PATCH"&&p.startsWith("/v1/admin/access/roles/")&&roleId)return send(200,{data:await (async()=>{const b=await read(req);exact(b,["role","reason","version"]);return service.updateRole({actor,roleId,version:b.version,role:b.role,reason:b.reason});})()});
 if(m==="GET"&&p==="/v1/admin/access/assignments"){const q=new URLSearchParams(req.search||"");for(const k of q.keys())if(k!=="accountId"||q.getAll(k).length!==1)throw Object.assign(new Error("Invalid query"),{code:"INVALID_QUERY"});return send(200,{data:await service.listAssignments({actor,accountId:q.get("accountId")||null})});}
 if(m==="POST"&&p==="/v1/admin/access/assignments"){const b=await read(req);exact(b,["targetAccountId","roleId","departmentId","reason"]);return send(201,{data:await service.assignRole({actor,targetAccountId:b.targetAccountId,roleId:b.roleId,departmentId:b.departmentId??null,reason:b.reason})});}
 const assignmentParts=p.split("/");const assignmentId=assignmentParts.length===6?assignmentParts[5]:null;
 if(m==="DELETE"&&p.startsWith("/v1/admin/access/assignments/")&&assignmentId){const b=await read(req);exact(b,["reason"]);return send(200,{data:await service.revokeAssignment({actor,assignmentId,reason:b.reason})});}
 return send(404,{error:{code:"ROUTE_NOT_FOUND"}});
 }catch(e){const s=codes[e?.code]||500;return send(s,{error:{code:s===500?"ROLE_OPERATION_FAILED":e.code,message:s===500?"Role operation failed":e.message,requestId:req.requestId}});}
};}
