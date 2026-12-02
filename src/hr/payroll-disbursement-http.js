const H=Object.freeze({"content-type":"application/json; charset=utf-8","cache-control":"no-store"});
const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers:H});
const txt=v=>typeof v==="string"&&v.trim().length>0;
export function createPayrollDisbursementDispatch({bridge}={}){
 if(!bridge?.requestApprovedPayroll)throw new TypeError("Payroll disbursement bridge required.");
 return async(route,req)=>{
  if(route.id!=="hr-payroll-disbursement-request"||req.method!=="POST"||req.pathname!=="/v1/hr/payroll/disbursements")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:req.requestId}});
  const accountId=req.identity?.subject;if(!txt(accountId))return reply(401,{error:{code:"AUTH_REQUIRED",requestId:req.requestId}});
  try{
   let body;try{body=JSON.parse(new TextDecoder().decode(req.body));}catch{return reply(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});}
   if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).some(k=>!["payrollId","reason","idempotencyKey"].includes(k))||!txt(body.payrollId)||!txt(body.reason)||!txt(body.idempotencyKey))return reply(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});
   const data=await bridge.requestApprovedPayroll({actor:{accountId},...body});
   return reply(201,{data});
  }catch(e){const status=({AUTH_REQUIRED:401,FORBIDDEN:403,INVALID_PAYROLL_DISBURSEMENT:400,PAYROLL_NOT_APPROVED:409,PAYROLL_ENTRY_INVALID:409,PAYROLL_BENEFICIARY_NOT_VERIFIED:409,SOURCE_NOT_APPROVED:409,DISBURSEMENT_CONFLICT:409})[e?.code]??500;return reply(status,{error:{code:e?.code??"PAYROLL_DISBURSEMENT_FAILED",message:status===500?"Payroll payment request failed.":e.message,requestId:req.requestId}});}
 };
}
