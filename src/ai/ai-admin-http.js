const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const text=value=>typeof value==="string"&&value.trim().length>0;
export function createAiAdminDispatch({client}={}){
 if(!client||typeof client.getAdminOverview!=="function")throw new TypeError("Independent Barkalmo AI admin client is required.");
 return async function dispatch(route,request){
  if(route?.id!=="ai-admin"||route.productId!=="barkalmo-ai"||!request.pathname?.startsWith("/api/admin/ai"))return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request?.requestId}});
  const userId=request.identity?.subject;if(!text(userId))return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  const path=request.pathname.slice("/api/admin/ai".length);
  try{
   if(path==="/overview"&&request.method==="GET")return reply(200,{data:await client.getAdminOverview({userId})});
   if(path==="/settings"&&request.method==="GET")return reply(200,{data:await client.getAdminSettings({userId})});
   if(path==="/settings"&&request.method==="PATCH"){
    let body;try{body=JSON.parse(new TextDecoder().decode(request.body||new Uint8Array()));}catch{return reply(400,{error:{code:"INVALID_JSON"}});}
    if(!body||typeof body!=="object"||Array.isArray(body))return reply(400,{error:{code:"INVALID_SETTINGS"}});
    return reply(200,{data:await client.updateAdminSettings({userId,settings:body})});
   }
   return reply(405,{error:{code:"METHOD_NOT_ALLOWED"}});
  }catch(error){const status=error?.code==="AI_NOT_CONFIGURED"?503:error?.code==="AI_STORAGE_NOT_CONFIGURED"?503:502;return reply(status,{error:{code:error?.code||"AI_ADMIN_UNAVAILABLE",message:"Barkalmo AI administration is temporarily unavailable.",requestId:request.requestId}});}
 };
}
