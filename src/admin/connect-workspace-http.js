const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers});
export function createConnectWorkspaceAdminDispatch({fetchImpl=fetch,env=process.env,clock=()=>new Date()}={}){
 if(typeof fetchImpl!=="function")throw new TypeError("fetchImpl is required.");
 return async function dispatch(route,request){
  if(route.id!=="admin-connect-workspace"||route.productId!=="admin"||request.method!=="GET"||request.pathname!=="/v1/admin/connect/workspace/status")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  if(typeof request.identity?.subject!=="string"||!request.identity.subject)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  const base=String(env.BARKALMO_CONNECT_WORKSPACE_URL||"https://barkalmo-connect.onrender.com").replace(/\/$/,"");
  let healthUrl;
  try{healthUrl=new URL("/api/health",base);if(healthUrl.protocol!=="https:")throw new Error("HTTPS required.");}
  catch{return reply(503,{data:{workspace:"Barkalmo Connect",status:"unconfigured",checkedAt:clock().toISOString()},error:{code:"CONNECT_WORKSPACE_URL_INVALID",requestId:request.requestId}});}
  try{
   const response=await fetchImpl(healthUrl,{method:"GET",headers:{accept:"application/json"},cache:"no-store",signal:AbortSignal.timeout(5000)});
   let health={};try{health=await response.json();}catch{}
   const ready=response.ok&&health?.status!=="degraded"&&health?.status!=="unavailable";
   return reply(200,{data:{workspace:"Barkalmo Connect",status:ready?"online":"degraded",httpStatus:response.status,checkedAt:clock().toISOString(),url:base,health}});
  }catch{
   return reply(200,{data:{workspace:"Barkalmo Connect",status:"unreachable",checkedAt:clock().toISOString(),url:base}});
  }
 };
}
