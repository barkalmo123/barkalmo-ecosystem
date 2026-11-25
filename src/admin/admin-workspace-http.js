const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers});
export function createAdminWorkspaceDispatch({workspaceService}={}){
 if(!workspaceService||typeof workspaceService.getBootstrap!=="function")throw new TypeError("workspaceService.getBootstrap is required.");
 return async function dispatch(route,request){
  if(route.id!=="admin-workspace-bootstrap"||route.productId!=="admin"||request.method!=="GET"||request.pathname!=="/v1/admin/workspace/bootstrap")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  const accountId=request.identity?.subject;
  if(typeof accountId!=="string"||!accountId)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  if(request.search)return reply(400,{error:{code:"INVALID_QUERY",requestId:request.requestId}});
  try{return reply(200,{data:await workspaceService.getBootstrap({actor:{accountId}})});}
  catch(error){const status=error?.code==="AUTH_REQUIRED"?401:error?.code==="FORBIDDEN"?403:error?.code==="ACCESS_UNAVAILABLE"?503:500;return reply(status,{error:{code:error?.code||"WORKSPACE_UNAVAILABLE",message:status===500?"Workspace data is temporarily unavailable.":error.message,requestId:request.requestId}});}
 };
}
