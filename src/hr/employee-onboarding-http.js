const HEADERS=Object.freeze({"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:HEADERS});
const object=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
async function readBody(bytes){if(!(bytes instanceof Uint8Array)||!bytes.length)return null;try{const value=JSON.parse(new TextDecoder().decode(bytes));return object(value)?value:null;}catch{return null;}}
const errors={AUTH_REQUIRED:[401,"AUTHENTICATION_REQUIRED"],FORBIDDEN:[403,"FORBIDDEN"],ONBOARDING_NOT_FOUND:[404,"ONBOARDING_NOT_FOUND"],INVALID_HANDOFF:[400,"INVALID_HANDOFF"],ACCEPTED_OFFER_REQUIRED:[409,"ACCEPTED_OFFER_REQUIRED"],CAREERS_VERIFICATION_UNAVAILABLE:[503,"CAREERS_VERIFICATION_UNAVAILABLE"],DEPARTMENT_NOT_ACTIVE:[409,"DEPARTMENT_NOT_ACTIVE"],INVALID_EMPLOYMENT_DETAILS:[400,"INVALID_EMPLOYMENT_DETAILS"],INVALID_START_DATE:[400,"INVALID_START_DATE"],DEPARTMENT_MISMATCH:[409,"DEPARTMENT_MISMATCH"],INVALID_MANAGER:[409,"INVALID_MANAGER"],ONBOARDING_NOT_APPROVABLE:[409,"ONBOARDING_NOT_APPROVABLE"],EMPLOYEE_ALREADY_CREATED:[409,"EMPLOYEE_ALREADY_CREATED"],ONBOARDING_VERSION_CONFLICT:[409,"ONBOARDING_VERSION_CONFLICT"],ONBOARDING_NOT_ACTIVE:[409,"ONBOARDING_NOT_ACTIVE"],INVALID_TASK:[400,"INVALID_TASK"],INVALID_TASK_COMPLETION:[400,"INVALID_TASK_COMPLETION"],TASK_NOT_FOUND:[404,"TASK_NOT_FOUND"],INVALID_DOCUMENT:[400,"INVALID_DOCUMENT"],INVALID_DOCUMENT_UPLOAD:[400,"INVALID_DOCUMENT_UPLOAD"],DOCUMENT_NOT_FOUND:[404,"DOCUMENT_NOT_FOUND"],DOCUMENT_NOT_SECURE:[409,"DOCUMENT_NOT_SECURE"],DOCUMENT_STORAGE_NOT_CONFIGURED:[503,"DOCUMENT_STORAGE_NOT_CONFIGURED"],DOCUMENT_STORAGE_UNAVAILABLE:[503,"DOCUMENT_STORAGE_UNAVAILABLE"],DOCUMENT_SCAN_UNAVAILABLE:[503,"DOCUMENT_SCAN_UNAVAILABLE"],DOCUMENT_MALWARE_DETECTED:[422,"DOCUMENT_MALWARE_DETECTED"],DOCUMENT_TYPE_NOT_ALLOWED:[400,"DOCUMENT_TYPE_NOT_ALLOWED"],DOCUMENT_TOO_LARGE:[413,"DOCUMENT_TOO_LARGE"],DOCUMENT_CONTENT_INVALID:[400,"DOCUMENT_CONTENT_INVALID"],HR_DOCUMENT_CONFIG_INVALID:[503,"HR_DOCUMENT_CONFIG_INVALID"],INVALID_ASSET:[400,"INVALID_ASSET"],INVALID_ASSET_RETURN:[400,"INVALID_ASSET_RETURN"],ASSET_ALLOCATION_NOT_FOUND:[404,"ASSET_ALLOCATION_NOT_FOUND"],INVALID_ACTIVATION_REQUEST:[400,"INVALID_ACTIVATION_REQUEST"],ONBOARDING_INCOMPLETE:[409,"ONBOARDING_INCOMPLETE"],IDENTITY_VERIFICATION_REQUIRED:[409,"IDENTITY_VERIFICATION_REQUIRED"],IDENTITY_INVITATION_FAILED:[503,"IDENTITY_INVITATION_FAILED"],INVALID_LIMIT:[400,"INVALID_LIMIT"],INVALID_HANDOFF_ROUTING:[400,"INVALID_HANDOFF_ROUTING"],HANDOFF_NOT_ROUTABLE:[409,"HANDOFF_NOT_ROUTABLE"]};
const fail=(error,requestId)=>{const [status,code]=errors[error?.code]??[500,"HR_ONBOARDING_FAILED"];return reply(status,{error:{code,message:status===500?"The HR onboarding operation is temporarily unavailable.":error.message,requestId}});};

/** HTTP boundary for HR onboarding; actor identity always comes from the verified gateway. */
export function createEmployeeOnboardingDispatch({onboardingService}={}){
 if(!onboardingService)throw new TypeError("Employee onboarding service is required.");
 return async function dispatch(route,request){
  const accountId=request.identity?.subject;
  if(typeof accountId!=="string"||!accountId)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  if(route.productId!=="hr")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  const actor={accountId},path=request.pathname,method=request.method;
  try{
   if(route.id==="hr-onboarding-departments"&&method==="GET"&&path==="/v1/hr/onboarding/departments"){
    return reply(200,{data:{departments:await onboardingService.listActiveDepartments({actor})}});
   }
   if(route.id==="hr-onboarding-receive-hire"&&method==="PATCH"){
    const id=path.match(/^\/v1\/hr\/onboarding\/handoffs\/([0-9a-f-]{36})\/route$/)?.[1];
    if(!id)return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
    const b=await readBody(request.body);if(!b||Object.keys(b).some(k=>!["departmentId","positionId","reason"].includes(k)))return reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
    return reply(200,{data:{handoff:await onboardingService.routeAcceptedHireHandoff({actor,handoffId:id,...b})}});
   }
   if(route.id==="hr-onboarding-receive-hire"&&method==="GET"&&path==="/v1/hr/onboarding/handoffs"){
    return reply(200,{data:{handoffs:await onboardingService.listAcceptedHireHandoffs({actor})}});
   }
   if(route.id==="hr-onboarding-receive-hire"&&method==="POST"&&path==="/v1/hr/onboarding/handoffs"){
    const b=await readBody(request.body);if(!b||Object.keys(b).some(k=>!["handoffId","reason"].includes(k)))return reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
    return reply(201,{data:{onboarding:await onboardingService.receiveAcceptedHire({actor,...b})}});
   }
   if(route.id==="hr-onboarding-approve-create-employee"&&method==="POST"&&path==="/v1/hr/onboarding/approvals"){
    const b=await readBody(request.body);if(!b||Object.keys(b).some(k=>!["onboardingId","employment","reason","expectedVersion"].includes(k))||!object(b.employment))return reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
    return reply(201,{data:await onboardingService.approveAndCreateEmployee({actor,...b})});
   }
   if(route.id==="hr-onboarding-tasks"&&method==="PATCH"){
    const match=path.match(/^\/v1\/hr\/onboarding\/tasks\/([A-Za-z0-9_-]{1,100})\/([a-z_]{2,60})$/);
    if(!match)return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
    const b=await readBody(request.body);if(!b||!["assign","complete"].includes(b.action))return reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
    if(b.action==="assign"){
     if(Object.keys(b).some(k=>!["action","ownerAccountId","dueAt","expectedVersion","reason"].includes(k)))return reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
     return reply(200,{data:{task:await onboardingService.assignTask({actor,onboardingId:match[1],taskKey:match[2],ownerAccountId:b.ownerAccountId,dueAt:b.dueAt,expectedVersion:b.expectedVersion,reason:b.reason})}});
    }
    if(Object.keys(b).some(k=>!["action","status","evidenceReference","expectedVersion","reason"].includes(k)))return reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
    return reply(200,{data:{task:await onboardingService.completeTask({actor,onboardingId:match[1],taskKey:match[2],status:b.status,evidenceReference:b.evidenceReference,expectedVersion:b.expectedVersion,reason:b.reason})}});
   }
   if(route.id==="hr-onboarding-documents"&&method==="POST"&&path.startsWith("/v1/hr/onboarding/documents/")&&path.endsWith("/upload")){
    const id=path.split("/")[5];
    if(!/^[A-Za-z0-9_-]{1,100}$/.test(id||""))return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
    const b=await readBody(request.body);if(!b||Object.keys(b).some(k=>!["filename","contentType","sizeBytes","reason"].includes(k)))return reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
    return reply(201,{data:{upload:await onboardingService.createEmploymentDocumentUpload({actor,onboardingId:id,...b})}});
   }
   if(route.id==="hr-onboarding-documents"&&method==="GET"&&path.startsWith("/v1/hr/onboarding/documents/")){
    const id=path.split("/")[5];
    if(!/^[A-Za-z0-9_-]{1,100}$/.test(id||""))return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
    return reply(200,{data:{documents:await onboardingService.listEmploymentDocuments({actor,onboardingId:id})}});
   }
   if(route.id==="hr-onboarding-documents"&&method==="POST"&&path.startsWith("/v1/hr/onboarding/documents/")&&path.endsWith("/download")){
    const parts=path.split("/"),id=parts[5],documentId=parts[6];
    if(!/^[A-Za-z0-9_-]{1,100}$/.test(id||"")||!documentId||!/^[A-Za-z0-9_-]{1,100}$/.test(documentId))return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
    const b=await readBody(request.body);if(!b||Object.keys(b).some(k=>k!=="reason"))return reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
    return reply(200,{data:{download:await onboardingService.createEmploymentDocumentDownload({actor,onboardingId:id,documentId,reason:b.reason})}});
   }
   if(route.id==="hr-onboarding-documents"&&method==="POST"){
    const id=path.match(/^\/v1\/hr\/onboarding\/documents\/([A-Za-z0-9_-]{1,100})$/)?.[1];
    if(!id)return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
    const b=await readBody(request.body);if(!b||Object.keys(b).some(k=>!["document","reason"].includes(k))||!object(b.document))return reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
    return reply(201,{data:{document:await onboardingService.addEmploymentDocument({actor,onboardingId:id,...b})}});
   }
   if(route.id==="hr-onboarding-equipment"&&method==="POST"){
    const id=path.match(/^\/v1\/hr\/onboarding\/equipment\/([A-Za-z0-9_-]{1,100})$/)?.[1];
    if(!id)return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
    const b=await readBody(request.body);if(!b||Object.keys(b).some(k=>!["asset","reason"].includes(k))||!object(b.asset))return reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
    return reply(201,{data:{allocation:await onboardingService.allocateEquipment({actor,onboardingId:id,...b})}});
   }
   if(route.id==="hr-onboarding-equipment"&&method==="PATCH"){
    const match=path.match(/^\/v1\/hr\/onboarding\/equipment\/([A-Za-z0-9_-]{1,100})\/([A-Za-z0-9_-]{1,100})\/return$/);
    if(!match)return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
    const b=await readBody(request.body);if(!b||Object.keys(b).some(k=>!["condition","reason"].includes(k)))return reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
    return reply(200,{data:{allocation:await onboardingService.returnEquipment({actor,onboardingId:match[1],allocationId:match[2],...b})}});
   }
   if(route.id==="hr-onboarding-account-activation"&&method==="POST"){
    const id=path.match(/^\/v1\/hr\/onboarding\/account-activations\/([A-Za-z0-9_-]{1,100})$/)?.[1];
    if(!id)return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
    const b=await readBody(request.body);if(!b||Object.keys(b).some(k=>k!=="reason"))return reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
    return reply(200,{data:{onboarding:await onboardingService.requestAccountActivation({actor,onboardingId:id,reason:b.reason})}});
   }
   if(route.id==="hr-onboarding-directory"&&method==="GET"){
    const id=path.match(/^\/v1\/hr\/onboarding\/cases\/([A-Za-z0-9_-]{1,100})$/)?.[1];
    if(id)return reply(200,{data:{onboarding:await onboardingService.getOnboarding({actor,onboardingId:id})}});
    if(path!=="/v1/hr/onboarding/cases")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
    const params=new URLSearchParams(request.search??"");for(const key of params.keys())if(key!=="limit"||params.getAll(key).length!==1)return reply(400,{error:{code:"INVALID_QUERY",requestId:request.requestId}});
    const limit=params.has("limit")?Number(params.get("limit")):50;if(!Number.isSafeInteger(limit)||limit<1||limit>100)return reply(400,{error:{code:"INVALID_LIMIT",requestId:request.requestId}});
    return reply(200,{data:{onboarding:await onboardingService.listOnboarding({actor,limit})}});
   }
   return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  }catch(error){return fail(error,request.requestId);}
 };
}
