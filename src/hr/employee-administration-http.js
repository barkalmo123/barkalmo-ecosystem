const HEADERS=Object.freeze({"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:HEADERS});
const fail=(error,requestId)=>{
 const known={AUTH_REQUIRED:[401,"AUTHENTICATION_REQUIRED"],FORBIDDEN:[403,"FORBIDDEN"],INVALID_BODY:[400,"INVALID_BODY"],INVALID_VERSION:[400,"INVALID_VERSION"],INVALID_EMPLOYEE:[400,"INVALID_EMPLOYEE"],DEPARTMENT_NOT_FOUND:[404,"DEPARTMENT_NOT_FOUND"],DEPARTMENT_NOT_ACTIVE:[409,"DEPARTMENT_NOT_ACTIVE"],INVALID_DEPARTMENT_TRANSFER:[400,"INVALID_DEPARTMENT_TRANSFER"],SAME_DEPARTMENT:[409,"SAME_DEPARTMENT"],INVALID_LIMIT:[400,"INVALID_LIMIT"],INVALID_CHANGE:[400,"INVALID_CHANGE"],INVALID_TRANSITION:[409,"INVALID_TRANSITION"],INVALID_DATE:[400,"INVALID_DATE"],INVALID_PAYROLL:[400,"INVALID_PAYROLL"],INVALID_PAYROLL_ENTRY:[400,"INVALID_PAYROLL_ENTRY"],AUDIT_REASON_REQUIRED:[400,"AUDIT_REASON_REQUIRED"],DIRECTORY_SCOPE_UNAVAILABLE:[503,"DIRECTORY_SCOPE_UNAVAILABLE"]};
 const [status,code]=known[error?.code]??[500,"HR_OPERATION_FAILED"];
 return reply(status,{error:{code,message:status===500?"The HR operation is temporarily unavailable.":error.message,requestId}});
};
const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
async function readJson(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength===0)throw Object.assign(new Error("A JSON body is required."),{code:"INVALID_BODY"});
 let value;try{value=JSON.parse(new TextDecoder().decode(bytes));}catch{throw Object.assign(new Error("Request body must be valid JSON."),{code:"INVALID_BODY"});}
 if(!object(value))throw Object.assign(new Error("JSON body must be an object."),{code:"INVALID_BODY"});
 return value;
}
const bad=(code,message,requestId)=>reply(400,{error:{code,message,requestId}});
/** Dispatch receives only the identity established by the gateway; roles and departments are resolved inside injected services. */
export function createHrAdministrationDispatch({employeeOperations,payrollVisibilityService}={}){
 if(!employeeOperations)throw new TypeError("Employee operations service is required.");
 return async function dispatch(route,request){
  const accountId=request.identity?.subject;
  if(typeof accountId!=="string"||!accountId)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  if(route.productId!=="hr")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  const actor={accountId},path=request.pathname,method=request.method;
  try{
   if(route.id==="hr-employee-directory"&&method==="GET"&&path==="/v1/hr/employees"){
    const p=new URLSearchParams(request.search??"");for(const k of p.keys())if(!["limit","departmentId"].includes(k)||p.getAll(k).length!==1)return bad("INVALID_QUERY","Only limit and departmentId are accepted.",request.requestId);
    const raw=p.get("limit"),limit=raw===null?50:Number(raw),departmentId=p.get("departmentId")||null;
    if(!Number.isSafeInteger(limit)||limit<1||limit>100)return bad("INVALID_LIMIT","Limit must be 1 to 100.",request.requestId);
    return reply(200,{data:{employees:await employeeOperations.directory({actor,limit,departmentId})}});
   }
   if(route.id==="hr-employee-create"&&method==="POST"&&path==="/v1/hr/employees"){
    const body=await readJson(request.body);if(Object.keys(body).some(k=>!["employee","reason"].includes(k))||!object(body.employee))return bad("INVALID_BODY","Supply employee and reason only.",request.requestId);
    const employee=await employeeOperations.addEmployee({actor,employee:body.employee,reason:body.reason});
    return reply(201,{data:{employee}});
   }
   const transfer=path.match(/^\/v1\/hr\/employees\/([A-Za-z0-9_-]{1,100})\/department-transfer$/);
   if(route.id==="hr-employee-department-transfer"&&method==="POST"&&transfer){
    const body=await readJson(request.body);if(Object.keys(body).some(k=>!["departmentId","reason","expectedVersion"].includes(k)))return bad("INVALID_BODY","Supply departmentId, reason and expectedVersion only.",request.requestId);
    if(!Number.isSafeInteger(body.expectedVersion)||body.expectedVersion<1)return bad("INVALID_VERSION","expectedVersion must be a positive integer.",request.requestId);
    const employee=await employeeOperations.transferDepartment({actor,employeeId:transfer[1],...body});
    return employee?reply(200,{data:{employee}}):reply(404,{error:{code:"EMPLOYEE_NOT_FOUND",requestId:request.requestId}});
   }
   const lifecycle=path.match(/^\/v1\/hr\/employees\/([A-Za-z0-9_-]{1,100})\/lifecycle$/);
   if(route.id==="hr-employee-lifecycle"&&method==="PATCH"&&lifecycle){
    const body=await readJson(request.body);if(Object.keys(body).some(k=>!["status","effectiveAt","reason","expectedVersion"].includes(k)))return bad("INVALID_BODY","Unsupported lifecycle fields.",request.requestId);
    if(!Number.isSafeInteger(body.expectedVersion)||body.expectedVersion<1)return bad("INVALID_VERSION","expectedVersion must be a positive integer.",request.requestId);
    const employee=await employeeOperations.changeEmploymentStatus({actor,employeeId:lifecycle[1],...body});
    return employee?reply(200,{data:{employee}}):reply(404,{error:{code:"EMPLOYEE_NOT_FOUND",requestId:request.requestId}});
   }
   if(route.id==="hr-payroll-draft-create"&&method==="POST"&&path==="/v1/hr/payroll/drafts"){
    const body=await readJson(request.body);if(Object.keys(body).some(k=>!["payPeriod","entries","reason"].includes(k)))return bad("INVALID_BODY","Unsupported payroll draft fields.",request.requestId);
    const payroll=await employeeOperations.createPayrollDraft({actor,...body});return reply(201,{data:{payroll}});
   }
   const submit=path.match(/^\/v1\/hr\/payroll\/([A-Za-z0-9_-]{1,100})\/submit$/);
   if(route.id==="hr-payroll-submit"&&method==="POST"&&submit){
    const body=await readJson(request.body);if(Object.keys(body).some(k=>k!=="reason"))return bad("INVALID_BODY","Only an audit reason is accepted.",request.requestId);
    const payroll=await employeeOperations.submitPayrollForApproval({actor,payrollId:submit[1],reason:body.reason});
    return payroll?reply(200,{data:{payroll}}):reply(404,{error:{code:"PAYROLL_NOT_FOUND",requestId:request.requestId}});
   }
   return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  }catch(error){return fail(error,request.requestId);}
 };
}
