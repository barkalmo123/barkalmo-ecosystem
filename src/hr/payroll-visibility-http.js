const HEADERS=Object.freeze({"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:HEADERS});
const fail=(error,requestId)=>{const known={AUTH_REQUIRED:[401,"AUTHENTICATION_REQUIRED"],FORBIDDEN:[403,"FORBIDDEN"],INVALID_QUERY:[400,"INVALID_QUERY"]};const [status,code]=known[error?.code]??[500,"PAYROLL_READ_FAILED"];return reply(status,{error:{code,message:status===500?"Payroll data is temporarily unavailable.":error.message,requestId}});};
/** Read-only gateway adapter. Identity subject is supplied by verified gateway middleware. */
export function createPayrollVisibilityDispatch({payrollVisibilityService}={}){
 if(!payrollVisibilityService)throw new TypeError("Payroll visibility service is required.");
 return async function dispatch(route,request){
  const accountId=request.identity?.subject;
  if(typeof accountId!=="string"||!accountId)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  const expectedPath=route.id==="payroll-team-payment-status"?"/v1/hr/payroll/payment-status":route.id==="payroll-compensation-amounts"?"/v1/hr/payroll/compensation":null;
  if(route.productId!=="hr"||!expectedPath||request.pathname!==expectedPath||request.method!=="GET")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  const params=new URLSearchParams(request.search??"");
  for(const key of params.keys())if(!["payPeriod","departmentId","limit"].includes(key)||params.getAll(key).length!==1)return reply(400,{error:{code:"INVALID_QUERY",requestId:request.requestId}});
  const payPeriod=params.get("payPeriod"),departmentId=params.get("departmentId")||null,rawLimit=params.get("limit");
  const limit=rawLimit===null?100:Number(rawLimit);
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(payPeriod??"")||!Number.isSafeInteger(limit)||limit<1||limit>500)return reply(400,{error:{code:"INVALID_QUERY",message:"Supply payPeriod as YYYY-MM and limit from 1 to 500.",requestId:request.requestId}});
  try{
   if(route.id==="payroll-team-payment-status")return reply(200,{data:{rows:await payrollVisibilityService.teamPaymentStatus({actor:{accountId},payPeriod,departmentId,limit})}});
   if(route.id==="payroll-compensation-amounts")return reply(200,{data:{rows:await payrollVisibilityService.compensationAmounts({actor:{accountId},payPeriod,departmentId,limit})}});
   return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  }catch(error){return fail(error,request.requestId);}
 };
}
