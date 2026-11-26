const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const text=value=>typeof value==="string"&&value.trim().length>0;
export function createAiChatDispatch({client}={}){
 if(!client||typeof client.chat!=="function")throw new TypeError("Independent Barkalmo AI client is required.");
 return async function dispatch(route,request){
  if(route?.id!=="ai-chat"||route.productId!=="barkalmo-ai"||request.method!=="POST"||request.pathname!=="/api/ai/chat")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request?.requestId}});
  const accountId=request.identity?.subject;if(!text(accountId))return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  let payload;try{payload=JSON.parse(new TextDecoder().decode(request.body||new Uint8Array()));}catch{return reply(400,{error:{code:"INVALID_JSON",requestId:request.requestId}});}
  if(payload?.consent!==true)return reply(400,{error:{code:"AI_CONSENT_REQUIRED",message:"Confirm that you want to send this message to the independent Barkalmo AI service.",requestId:request.requestId}});
  if(!text(payload.message)||payload.message.trim().length>8000)return reply(400,{error:{code:"INVALID_MESSAGE",requestId:request.requestId}});
  const allowed=["assistant","code-studio","careers","community","admin","barkalmo-db"];if(!allowed.includes(payload.product))return reply(400,{error:{code:"INVALID_AI_PRODUCT_SCOPE",requestId:request.requestId}});
  const history=payload.history??[];if(!Array.isArray(history)||history.length>12||history.some(item=>!item||!["user","assistant"].includes(item.role)||!text(item.content)||item.content.length>8000))return reply(400,{error:{code:"INVALID_HISTORY",requestId:request.requestId}});
  try{const result=await client.chat({userId:accountId,message:payload.message,history});return reply(200,{data:{...result,product:payload.product}});}
  catch(error){const status=error?.code==="AI_NOT_CONFIGURED"?503:502;return reply(status,{error:{code:error?.code||"AI_UNAVAILABLE",message:"Barkalmo AI is temporarily unavailable. Please try again later.",requestId:request.requestId}});}
 };
}
