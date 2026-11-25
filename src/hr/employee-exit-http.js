const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:H});
const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const errors={AUTH_REQUIRED:[401,"AUTHENTICATION_REQUIRED"],FORBIDDEN:[403,"FORBIDDEN"],INVALID_VERSION:[400,"INVALID_VERSION"],INVALID_EXIT_REQUEST:[400,"INVALID_EXIT_REQUEST"],INVALID_DATE:[400,"INVALID_DATE"],PAST_EFFECTIVE_DATE:[400,"PAST_EFFECTIVE_DATE"],NOTICE_PERIOD_NOT_MET:[409,"NOTICE_PERIOD_NOT_MET"],EMPLOYEE_NOT_ACTIVE:[409,"EMPLOYEE_NOT_ACTIVE"],EXIT_NOT_PLANNED:[409,"EXIT_NOT_PLANNED"],EXIT_NOT_APPROVED:[409,"EXIT_NOT_APPROVED"],EXIT_NOT_DUE:[409,"EXIT_NOT_DUE"],CLEARANCE_INCOMPLETE:[409,"CLEARANCE_INCOMPLETE"],FINAL_PAYROLL_REVIEW_REQUIRED:[409,"FINAL_PAYROLL_REVIEW_REQUIRED"],INVALID_CLEARANCE:[400,"INVALID_CLEARANCE"],INVALID_FINAL_PAYROLL_REVIEW:[400,"INVALID_FINAL_PAYROLL_REVIEW"],CLEARANCE_ITEM_NOT_FOUND:[404,"CLEARANCE_ITEM_NOT_FOUND"],REVOCATION_NOT_RETRYABLE:[409,"REVOCATION_NOT_RETRYABLE"],IDENTITY_REVOCATION_UNAVAILABLE:[503,"IDENTITY_REVOCATION_UNAVAILABLE"],CAREERS_UNAVAILABLE:[503,"CAREERS_UNAVAILABLE"],REPLACEMENT_NOT_APPROVED:[409,"REPLACEMENT_NOT_APPROVED"]};
async function body(request){if(!(request.body instanceof Uint8Array))return null;try{const x=JSON.parse(new TextDecoder().decode(request.body));return obj(x)?x:null;}catch{return null;}}
export function createEmployeeExitDispatch({exitService}={}){
 if(!exitService)throw new TypeError("Employee exit service is required.");
 return async function dispatch(route,request){
  const actor={accountId:request.identity?.subject};if(typeof actor.accountId!=="string"||!actor.accountId)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  if(route.productId!=="hr")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  try{
   const id=request.pathname.match(/^\/v1\/hr\/employee-exits\/([A-Za-z0-9_-]{1,100})/);
   if(route.id==="hr-exit-request"&&request.method==="POST"&&request.pathname==="/v1/hr/employee-exits"){
    const b=await body(request);if(!b||Object.keys(b).some(k=>!["employeeId","type","requestedEffectiveAt","noticePeriodDays","reason","replacementRequired","expectedVersion"].includes(k)))return reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
    const data=await exitService.requestExit({actor,...b});return data?reply(201,{data}):reply(404,{error:{code:"EMPLOYEE_NOT_FOUND",requestId:request.requestId}});
   }
   if(id&&route.id==="hr-exit-decision"&&request.method==="POST"&&new RegExp("^/v1/hr/employee-exits/[A-Za-z0-9_-]{1,100}/decision$").test(request.pathname)){
    const b=await body(request);if(!b||Object.keys(b).some(k=>!["decision","reason","expectedVersion"].includes(k)))return reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
    const data=await exitService.approveExit({actor,exitCaseId:id[1],...b});return data?reply(200,{data}):reply(404,{error:{code:"EXIT_CASE_NOT_FOUND",requestId:request.requestId}});
   }
   if(id&&route.id==="hr-exit-clearance"&&request.method==="PATCH"&&new RegExp("^/v1/hr/employee-exits/[A-Za-z0-9_-]{1,100}/clearance$").test(request.pathname)){
    const b=await body(request);if(!b||Object.keys(b).some(k=>!["itemKey","status","reason","evidenceReference","expectedVersion"].includes(k)))return reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
    const data=await exitService.updateClearance({actor,exitCaseId:id[1],...b});return data?reply(200,{data}):reply(404,{error:{code:"EXIT_CASE_NOT_FOUND",requestId:request.requestId}});
   }
   if(id&&route.id==="hr-exit-final-payroll-review"&&request.method==="POST"&&new RegExp("^/v1/hr/employee-exits/[A-Za-z0-9_-]{1,100}/final-payroll-review$").test(request.pathname)){
    const b=await body(request);if(!b||Object.keys(b).some(k=>!["status","reason","reference","expectedVersion"].includes(k)))return reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
    const data=await exitService.recordFinalPayrollReview({actor,exitCaseId:id[1],...b});return data?reply(200,{data}):reply(404,{error:{code:"EXIT_CASE_NOT_FOUND",requestId:request.requestId}});
   }
   if(id&&route.id==="hr-exit-process"&&request.method==="POST"&&new RegExp("^/v1/hr/employee-exits/[A-Za-z0-9_-]{1,100}/process$").test(request.pathname)){
    const b=await body(request);if(!b||Object.keys(b).some(k=>k!=="expectedVersion"))return reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
    const data=await exitService.processEffectiveExit({actor,exitCaseId:id[1],...b});return data?reply(200,{data}):reply(404,{error:{code:"EXIT_CASE_NOT_FOUND",requestId:request.requestId}});
   }
   if(id&&route.id==="hr-exit-revoke-retry"&&request.method==="POST"&&new RegExp("^/v1/hr/employee-exits/[A-Za-z0-9_-]{1,100}/retry-revocation$").test(request.pathname)){
    const b=await body(request);if(!b||Object.keys(b).some(k=>k!=="expectedVersion"))return reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
    const data=await exitService.retryAccessRevocation({actor,exitCaseId:id[1],...b});return data?reply(200,{data}):reply(404,{error:{code:"EXIT_CASE_NOT_FOUND",requestId:request.requestId}});
   }
   if(id&&route.id==="hr-exit-replacement-draft"&&request.method==="POST"&&new RegExp("^/v1/hr/employee-exits/[A-Za-z0-9_-]{1,100}/replacement-requisition$").test(request.pathname)){
    const b=await body(request);if(!b||Object.keys(b).some(k=>k!=="reason"))return reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
    const data=await exitService.requestReplacementRequisition({actor,exitCaseId:id[1],...b});return data?reply(201,{data}):reply(404,{error:{code:"EXIT_CASE_NOT_FOUND",requestId:request.requestId}});
   }
   return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  }catch(e){const [status,code]=errors[e?.code]??[500,"EMPLOYEE_EXIT_FAILED"];return reply(status,{error:{code,message:status===500?"The employee exit operation is temporarily unavailable.":e.message,requestId:request.requestId}});}
 };
}
