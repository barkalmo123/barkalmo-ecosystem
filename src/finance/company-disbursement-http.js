const H=Object.freeze({"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});
const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers:H});
const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const text=v=>typeof v==="string"&&v.trim().length>0;
async function body(bytes){if(!(bytes instanceof Uint8Array)||!bytes.length)throw Object.assign(Error("JSON body required"),{code:"INVALID_BODY"});let x;try{x=JSON.parse(new TextDecoder().decode(bytes));}catch{throw Object.assign(Error("Malformed JSON"),{code:"INVALID_BODY"});}if(!object(x))throw Object.assign(Error("Object body required"),{code:"INVALID_BODY"});return x;}
const errors={AUTH_REQUIRED:401,FORBIDDEN:403,INVALID_BODY:400,INVALID_DISBURSEMENT_REQUEST:400,SOURCE_NOT_APPROVED:409,INVALID_QUERY:400,INVALID_DISBURSEMENT_DECISION:400,DISBURSEMENT_CONFLICT:409,SEGREGATION_OF_DUTIES:403,PROVIDER_REFERENCE_CONFLICT:409,PROVIDER_RESPONSE_INVALID:502,BENEFICIARY_TOKEN_ENCRYPTION_UNAVAILABLE:503,BENEFICIARY_TOKEN_DECRYPTION_FAILED:503};
export function createCompanyDisbursementDispatch({service}={}){
 if(!service)throw new TypeError("Company disbursement service is required.");
 return async(route,req)=>{
  if(route.productId!=="finance")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:req.requestId}});
  const subject=req.identity?.subject;if(!text(subject))return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:req.requestId}});
  const actor={accountId:subject},path=req.pathname,method=req.method;
  try{
   if(route.id==="company-disbursements-list"&&method==="GET"&&path==="/v1/finance/disbursements"){
    const q=new URLSearchParams(req.search??"");for(const k of q.keys())if(!["status","limit"].includes(k)||q.getAll(k).length!==1)return reply(400,{error:{code:"INVALID_QUERY",requestId:req.requestId}});
    const limit=q.has("limit")?Number(q.get("limit")):100;if(!Number.isSafeInteger(limit)||limit<1||limit>200)return reply(400,{error:{code:"INVALID_QUERY",requestId:req.requestId}});
    return reply(200,{data:{disbursements:await service.list({actor,status:q.get("status")||null,limit})}});
   }
   if(route.id==="company-disbursements-request"&&method==="POST"&&path==="/v1/finance/disbursements"){
    const b=await body(req.body);if(Object.keys(b).some(k=>!["sourceType","sourceId","reason","idempotencyKey"].includes(k))||!text(b.sourceType)||!text(b.sourceId)||!text(b.reason)||!text(b.idempotencyKey))return reply(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});
    return reply(201,{data:await service.request({actor,...b})});
   }
   const m=path.match(/^\/v1\/finance\/disbursements\/([A-Za-z0-9_-]{1,100})\/decision$/);
   if(route.id==="company-disbursements-decision"&&method==="POST"&&m){
    const b=await body(req.body);if(Object.keys(b).some(k=>!["expectedVersion","decision","reason"].includes(k))||!Number.isSafeInteger(b.expectedVersion)||!["approve","reject"].includes(b.decision)||!text(b.reason))return reply(400,{error:{code:"INVALID_BODY",requestId:req.requestId}});
    return reply(200,{data:await service.authorize({actor,disbursementId:m[1],...b})});
   }
   return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:req.requestId}});
  }catch(e){const status=errors[e?.code]??500;return reply(status,{error:{code:status===500?"DISBURSEMENT_OPERATION_FAILED":e.code,message:status===500?"Disbursement operation failed.":e.message,requestId:req.requestId}});}
 };
}
