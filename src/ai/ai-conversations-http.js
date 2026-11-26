const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const text=value=>typeof value==="string"&&value.trim().length>0;
export function createAiConversationsDispatch({client}={}){
 if(!client||typeof client.listConversations!=="function")throw new TypeError("Independent Barkalmo AI conversation client is required.");
 return async function dispatch(route,request){
  if(route?.id!=="ai-conversations"||route.productId!=="barkalmo-ai"||!request.pathname?.startsWith("/api/ai/conversations"))return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request?.requestId}});
  const userId=request.identity?.subject;if(!text(userId))return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  const suffix=request.pathname.slice("/api/ai/conversations".length);
  const match=suffix.match(/^\/([0-9a-f-]{36})(?:\/(messages))?$/i);
  const parse=()=>{try{return JSON.parse(new TextDecoder().decode(request.body||new Uint8Array()));}catch{return null;}};
  try{
   if(!suffix&&request.method==="GET"){const data=await client.listConversations({userId});return reply(200,{data});}
   if(!suffix&&request.method==="POST"){const body=parse();if(!body)return reply(400,{error:{code:"INVALID_JSON"}});const title=typeof body.title==="string"?body.title.slice(0,120):"New conversation";const data=await client.createConversation({userId,title});return reply(201,{data});}
   if(!match)return reply(404,{error:{code:"CONVERSATION_NOT_FOUND",requestId:request.requestId}});
   const id=match[1],messagesPath=!!match[2];
   if(request.method==="GET"&&!messagesPath){const data=await client.getConversation({userId,id});return reply(200,{data});}
   if(request.method==="POST"&&messagesPath){const body=parse();if(!body||!Array.isArray(body.messages)||body.messages.length<1||body.messages.length>2||body.messages.some(m=>!m||!["user","assistant"].includes(m.role)||!text(m.content)||m.content.length>8000))return reply(400,{error:{code:"INVALID_CONVERSATION_MESSAGES"}});const data=await client.appendConversationMessages({userId,id,messages:body.messages});return reply(200,{data});}
   if(request.method==="DELETE"&&!messagesPath){const data=await client.deleteConversation({userId,id});return reply(200,{data});}
   return reply(405,{error:{code:"METHOD_NOT_ALLOWED"}});
  }catch(error){const status=error?.code==="AI_NOT_CONFIGURED"?503:error?.code==="AI_CONVERSATION_NOT_FOUND"?404:502;return reply(status,{error:{code:error?.code||"AI_CONVERSATION_UNAVAILABLE",message:"Barkalmo AI conversation storage is temporarily unavailable.",requestId:request.requestId}});}
 };
}
