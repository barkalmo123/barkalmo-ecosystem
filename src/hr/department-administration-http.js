const HEADERS=Object.freeze({"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:HEADERS});
const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const bad=(code,message,requestId)=>reply(400,{error:{code,message,requestId}});
const known={AUTH_REQUIRED:[401,"AUTHENTICATION_REQUIRED"],FORBIDDEN:[403,"FORBIDDEN"],INVALID_DEPARTMENT:[400,"INVALID_DEPARTMENT"],INVALID_DEPARTMENT_CODE:[400,"INVALID_DEPARTMENT_CODE"],DEPARTMENT_CODE_EXISTS:[409,"DEPARTMENT_CODE_EXISTS"],AUDIT_REASON_REQUIRED:[400,"AUDIT_REASON_REQUIRED"],INVALID_DEPARTMENT_UPDATE:[400,"INVALID_DEPARTMENT_UPDATE"],INVALID_DEPARTMENT_ARCHIVE:[400,"INVALID_DEPARTMENT_ARCHIVE"],DEPARTMENT_NOT_ACTIVE:[409,"DEPARTMENT_NOT_ACTIVE"]};
const failure=(e,id)=>{const [status,code]=known[e?.code]??[500,"DEPARTMENT_OPERATION_FAILED"];return reply(status,{error:{code,message:status===500?"Department service is temporarily unavailable.":e.message,requestId:id}});};
async function body(bytes){if(!(bytes instanceof Uint8Array)||!bytes.length)throw Object.assign(new Error("JSON body required."),{code:"INVALID_BODY"});let v;try{v=JSON.parse(new TextDecoder().decode(bytes));}catch{throw Object.assign(new Error("Malformed JSON."),{code:"INVALID_BODY"});}if(!object(v))throw Object.assign(new Error("JSON object required."),{code:"INVALID_BODY"});return v;}
export function createDepartmentDispatch({departmentOperations}={}){if(!departmentOperations)throw new TypeError("Department operations service is required.");return async function dispatch(route,request){
 const accountId=request.identity?.subject;if(typeof accountId!=="string"||!accountId)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
 if(route.productId!=="hr")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
 const actor={accountId},path=request.pathname,method=request.method;
 try{
  if(route.id==="hr-departments-list"&&method==="GET"&&path==="/v1/hr/departments"){const p=new URLSearchParams(request.search??"");for(const k of p.keys())if(k!=="includeArchived"||p.getAll(k).length!==1||!["true","false"].includes(p.get(k)))return bad("INVALID_QUERY","Only includeArchived=true|false is supported.",request.requestId);const rows=await departmentOperations.list({actor,includeArchived:p.get("includeArchived")==="true"});return reply(200,{data:{departments:rows}});}
  if(route.id==="hr-departments-create"&&method==="POST"&&path==="/v1/hr/departments"){const b=await body(request.body);if(Object.keys(b).some(k=>!["department","reason"].includes(k)))return bad("INVALID_BODY","Unsupported department fields.",request.requestId);return reply(201,{data:{department:await departmentOperations.create({actor,...b})}});}
  const update=path.match(/^\/v1\/hr\/departments\/([A-Za-z0-9_-]{1,100})$/);
  if(route.id==="hr-departments-update"&&method==="PATCH"&&update){const b=await body(request.body);if(Object.keys(b).some(k=>!["patch","reason","expectedVersion"].includes(k)))return bad("INVALID_BODY","Unsupported update fields.",request.requestId);const department=await departmentOperations.update({actor,departmentId:update[1],...b});return department?reply(200,{data:{department}}):reply(404,{error:{code:"DEPARTMENT_NOT_FOUND",requestId:request.requestId}});}
  const archive=path.match(/^\/v1\/hr\/departments\/([A-Za-z0-9_-]{1,100})\/archive$/);
  if(route.id==="hr-departments-archive"&&method==="DELETE"&&archive){const b=await body(request.body);if(Object.keys(b).some(k=>!["reason","expectedVersion"].includes(k)))return bad("INVALID_BODY","Unsupported archive fields.",request.requestId);const department=await departmentOperations.archive({actor,departmentId:archive[1],...b});return department?reply(200,{data:{department}}):reply(404,{error:{code:"DEPARTMENT_NOT_FOUND",requestId:request.requestId}});}
  return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
 }catch(e){return failure(e,request.requestId);}
};}
