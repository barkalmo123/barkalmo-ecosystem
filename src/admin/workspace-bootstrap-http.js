const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","cache-control":"no-store","x-content-type-options":"nosniff"}});
export function createWorkspaceBootstrapDispatch({service}={}){if(!service)throw new TypeError("Workspace bootstrap service required.");return async function dispatch(route,req){
 if(route?.id!=="admin-workspace-bootstrap"||req.method!=="GET"||req.pathname!=="/v1/admin/workspace/bootstrap")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:req?.requestId}});
 const accountId=req.identity?.subject;if(!accountId)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:req.requestId}});
 try{return reply(200,{data:await service.getBootstrap({actor:{accountId}})});}catch(e){const status={AUTH_REQUIRED:401,FORBIDDEN:403,SCOPE_UNAVAILABLE:503}[e?.code]||500;return reply(status,{error:{code:e?.code||"WORKSPACE_UNAVAILABLE",message:status===500?"Workspace configuration is unavailable.":e.message,requestId:req.requestId}});}
};}
