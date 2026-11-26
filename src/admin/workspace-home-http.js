const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
export function createWorkspaceHomeDispatch({service}={}){
 if(!service||typeof service.getHome!=="function")throw new TypeError("Workspace home service is required.");
 return async function dispatch(route,request){
  if(route?.id!=="workspace-home"||route.productId!=="workspace"||request.method!=="GET"||request.pathname!=="/v1/workspace/home")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request?.requestId}});
  if(request.search)return reply(400,{error:{code:"INVALID_QUERY",requestId:request.requestId}});
  const accountId=request.identity?.subject;
  if(typeof accountId!=="string"||!accountId)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  try{return reply(200,{data:await service.getHome({actor:{accountId}})});}
  catch(error){const status=error?.code==="AUTH_REQUIRED"?401:error?.code==="ACCESS_UNAVAILABLE"?503:500;return reply(status,{error:{code:error?.code||"WORKSPACE_HOME_UNAVAILABLE",message:status===500?"Workspace information is temporarily unavailable.":error.message,requestId:request.requestId}});}
 };
}
