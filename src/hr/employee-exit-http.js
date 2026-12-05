const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:H});
const obj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
async function body(request){if(!(request.body instanceof Uint8Array))return null;try{const x=JSON.parse(new TextDecoder().decode(request.body));return obj(x)?x:null;}catch{return null;}}
const errors={AUTH_REQUIRED:[401,"AUTHENTICATION_REQUIRED"],FORBIDDEN:[403,"FORBIDDEN"],INVALID_VERSION:[400,"INVALID_VERSION"],INVALID_EXIT_REQUEST:[400,"INVALID_EXIT_REQUEST"],INVALID_DATE:[400,"INVALID_DATE"],PAST_EFFECTIVE_DATE:[400,"PAST_EFFECTIVE_DATE"],NOTICE_PERIOD_NOT_MET:[409,"NOTICE_PERIOD_NOT_MET"],EMPLOYEE_NOT_ACTIVE:[409,"EMPLOYEE_NOT_ACTIVE"],EXIT_NOT_PLANNED:[409,"EXIT_NOT_PLANNED"],EXIT_NOT_APPROVED:[409,"EXIT_NOT_APPROVED"],EXIT_NOT_DUE:[409,"EXIT_NOT_DUE"],CLEARANCE_INCOMPLETE:[409,"CLEARANCE_INCOMPLETE"],FINAL_PAYROLL_REVIEW_REQUIRED:[409,"FINAL_PAYROLL_REVIEW_REQUIRED"],INVALID_CLEARANCE:[400,"INVALID_CLEARANCE"],INVALID_FINAL_PAYROLL_REVIEW:[400,"INVALID_FINAL_PAYROLL_REVIEW"],CLEARANCE_ITEM_NOT_FOUND:[404,"CLEARANCE_ITEM_NOT_FOUND"],INVALID_LIMIT:[400,"INVALID_LIMIT"],REVOCATION_NOT_RETRYABLE:[409,"REVOCATION_NOT_RETRYABLE"],ROOT_ADMIN_HANDOFF_REQUIRED:[409,"ROOT_ADMIN_HANDOFF_REQUIRED"],IDENTITY_REVOCATION_UNAVAILABLE:[503,"IDENTITY_REVOCATION_UNAVAILABLE"],PRODUCT_ACCESS_REVOCATION_UNAVAILABLE:[503,"PRODUCT_ACCESS_REVOCATION_UNAVAILABLE"],CAREERS_UNAVAILABLE:[503,"CAREERS_UNAVAILABLE"],REPLACEMENT_NOT_APPROVED:[409,"REPLACEMENT_NOT_APPROVED"],STALE_EMPLOYEE_VERSION:[409,"STALE_EMPLOYEE_VERSION"]};
const bad=request=>reply(400,{error:{code:"INVALID_BODY",requestId:request.requestId}});
export function createEmployeeExitDispatch({exitService}={}){
 if(!exitService)throw new TypeError("Employee exit service is required.");
 return async function dispatch(route,request){
  const actor={accountId:request.identity?.subject};if(typeof actor.accountId!=="string"||!actor.accountId)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  if(route.productId!=="hr")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  try{
   const path=request.pathname;
   if(route.id==="hr-exit-directory"&&request.method==="GET"&&path==="/v1/hr/employee-exits/cases"){
    const params=new URLSearchParams(request.search??"");
    for(const key of params.keys())if(key!=="limit"||params.getAll(key).length!==1)return reply(400,{error:{code:"INVALID_QUERY",requestId:request.requestId}});
    const limit=params.has("limit")?Number(params.get("limit")):50;
    if(!Number.isSafeInteger(limit)||limit<1||limit>100)return reply(400,{error:{code:"INVALID_LIMIT",requestId:request.requestId}});
    return reply(200,{data:{cases:await exitService.listExitCases({actor,limit})}});
   }
   if(route.id==="hr-exit-request"&&request.method==="POST"&&path==="/v1/hr/employee-exits/requests"){
    const b=await body(request);if(!b||Object.keys(b).some(k=>!["employeeId","type","requestedEffectiveAt","noticePeriodDays","reason","replacementRequired","expectedVersion"].includes(k)))return bad(request);
    const data=await exitService.requestExit({actor,...b});return data?reply(201,{data}):reply(404,{error:{code:"EMPLOYEE_NOT_FOUND",requestId:request.requestId}});
   }
   if(route.id==="hr-exit-decision"&&request.method==="POST"&&path==="/v1/hr/employee-exits/decisions"){
    const b=await body(request);if(!b||Object.keys(b).some(k=>!["exitCaseId","decision","reason","expectedVersion"].includes(k)))return bad(request);
    const data=await exitService.approveExit({actor,...b});return data?reply(200,{data}):reply(404,{error:{code:"EXIT_CASE_NOT_FOUND",requestId:request.requestId}});
   }
   if(route.id==="hr-exit-clearance"&&request.method==="PATCH"&&path==="/v1/hr/employee-exits/clearances"){
    const b=await body(request);if(!b||Object.keys(b).some(k=>!["exitCaseId","itemKey","status","reason","evidenceReference","expectedVersion"].includes(k)))return bad(request);
    const data=await exitService.updateClearance({actor,...b});return data?reply(200,{data}):reply(404,{error:{code:"EXIT_CASE_NOT_FOUND",requestId:request.requestId}});
   }
   if(route.id==="hr-exit-final-payroll-review"&&request.method==="POST"&&path==="/v1/hr/employee-exits/final-payroll-reviews"){
    const b=await body(request);if(!b||Object.keys(b).some(k=>!["exitCaseId","status","reason","reference","expectedVersion"].includes(k)))return bad(request);
    const data=await exitService.recordFinalPayrollReview({actor,...b});return data?reply(200,{data}):reply(404,{error:{code:"EXIT_CASE_NOT_FOUND",requestId:request.requestId}});
   }
   if(route.id==="hr-exit-process"&&request.method==="POST"&&path==="/v1/hr/employee-exits/process"){
    const b=await body(request);if(!b||Object.keys(b).some(k=>!["exitCaseId","expectedVersion"].includes(k)))return bad(request);
    const data=await exitService.processEffectiveExit({actor,...b});return data?reply(200,{data}):reply(404,{error:{code:"EXIT_CASE_NOT_FOUND",requestId:request.requestId}});
   }
   if(route.id==="hr-exit-revoke-retry"&&request.method==="POST"&&path==="/v1/hr/employee-exits/revocation-retries"){
    const b=await body(request);if(!b||Object.keys(b).some(k=>!["exitCaseId","expectedVersion"].includes(k)))return bad(request);
    const data=await exitService.retryAccessRevocation({actor,...b});return data?reply(200,{data}):reply(404,{error:{code:"EXIT_CASE_NOT_FOUND",requestId:request.requestId}});
   }
   if(route.id==="hr-exit-replacement-draft"&&request.method==="POST"&&path==="/v1/hr/employee-exits/replacement-requisitions"){
    const b=await body(request);if(!b||Object.keys(b).some(k=>!["exitCaseId","reason"].includes(k)))return bad(request);
    const data=await exitService.requestReplacementRequisition({actor,...b});return data?reply(201,{data}):reply(404,{error:{code:"EXIT_CASE_NOT_FOUND",requestId:request.requestId}});
   }
   return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  }catch(e){const [status,code]=errors[e?.code]??[500,"EMPLOYEE_EXIT_FAILED"];return reply(status,{error:{code,message:status===500?"The employee exit operation is temporarily unavailable.":e.message,requestId:request.requestId}});}
 };
}
