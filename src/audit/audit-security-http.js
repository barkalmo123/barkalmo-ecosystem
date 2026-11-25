const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers:H});
const errors={AUTH_REQUIRED:[401,"AUTHENTICATION_REQUIRED"],FORBIDDEN:[403,"FORBIDDEN"],ACCESS_UNAVAILABLE:[503,"ACCESS_UNAVAILABLE"],PRODUCER_UNVERIFIED:[401,"PRODUCER_UNVERIFIED"],INVALID_EVENT:[400,"INVALID_EVENT"],SENSITIVE_METADATA:[400,"SENSITIVE_METADATA"],INVALID_QUERY:[400,"INVALID_QUERY"],IDEMPOTENCY_CONFLICT:[409,"IDEMPOTENCY_CONFLICT"]};
function failure(e,id){const [status,code]=errors[e?.code]??[500,"AUDIT_OPERATION_FAILED"];return reply(status,{error:{code,message:status===500?"The audit operation could not be completed.":e.message,requestId:id}});}
export function createAuditSecurityDispatch({service}={}){if(!service)throw new TypeError("Audit security service required.");return async function dispatch(route,req){
 try{
  if(route.id==="audit-event-ingest"&&req.method==="POST"&&req.pathname==="/v1/audit/events"){const h=req.headers;const result=await service.ingest({rawBody:req.body,producerId:h?.get?.("x-barkalmo-producer"),signature:h?.get?.("x-barkalmo-signature"),timestamp:h?.get?.("x-barkalmo-timestamp")});return reply(202,{data:result});}
  const actor={accountId:req.identity?.subject};if(!actor.accountId)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:req.requestId}});
  if(route.id==="admin-audit-events"&&req.method==="GET"&&req.pathname==="/v1/admin/audit/events"){const q=new URLSearchParams(req.search??"");for(const k of q.keys())if(!["category","productId","severity","from","to","limit","cursor"].includes(k)||q.getAll(k).length!==1)return reply(400,{error:{code:"INVALID_QUERY",requestId:req.requestId}});const limit=q.has("limit")?Number(q.get("limit")):50;if(!Number.isInteger(limit)||limit<1||limit>100)return reply(400,{error:{code:"INVALID_QUERY",requestId:req.requestId}});const filters={category:q.get("category")||undefined,productId:q.get("productId")||undefined,severity:q.get("severity")||undefined,from:q.get("from")||undefined,to:q.get("to")||undefined,limit,cursor:q.get("cursor")||undefined};return reply(200,{data:await service.listEvents({actor,filters})});}
  if(route.id==="admin-security-overview"&&req.method==="GET"&&req.pathname==="/v1/admin/security/overview")return reply(200,{data:await service.securityOverview({actor})});
  return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:req.requestId}});
 }catch(e){return failure(e,req.requestId);}
};}
