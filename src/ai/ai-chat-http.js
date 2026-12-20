import { createHmac, timingSafeEqual } from "node:crypto";
const reply=(status,body)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const text=value=>typeof value==="string"&&value.trim().length>0;
export function createAiChatDispatch({client,pool,helpResponder,resolveFeatureLimits,metering,resolveAccess,env=process.env,clock=()=>Date.now()}={}){
 if(typeof helpResponder!=="function"||!pool||typeof pool.query!=="function")throw new TypeError("Ecosystem Help responder and shared pricing database are required.");
 return async function dispatch(route,request){
  const connectRoute=route?.id==="ai-connect-delegated"&&route.productId==="community-hub"&&request.method==="POST"&&request.pathname==="/api/ai/connect/chat";
  const normalRoute=route?.id==="ai-chat"&&route.productId==="barkalmo-ai"&&request.method==="POST"&&request.pathname==="/api/ai/chat";
  if(!connectRoute&&!normalRoute)return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request?.requestId}});
  let payload;try{payload=JSON.parse(new TextDecoder().decode(request.body||new Uint8Array()));}catch{return reply(400,{error:{code:"INVALID_JSON",requestId:request.requestId}});}
  if(connectRoute){
   const secret=env.BARKALMO_CONNECT_AI_SHARED_SECRET;
   const timestamp=request.headers?.get("x-barkalmo-connect-timestamp")||"";
   const signature=request.headers?.get("x-barkalmo-connect-signature")||"";
   const signedRequestId=request.requestId||"";
   const bodyBytes=Buffer.from(request.body||new Uint8Array());
   const expected=typeof secret==="string"&&secret.length>=32&&/^\d{10}$/.test(timestamp)
    ? createHmac("sha256",secret).update(timestamp+"."+signedRequestId+".").update(bodyBytes).digest()
    : Buffer.alloc(32);
   let supplied;try{supplied=Buffer.from(signature,"hex");}catch{supplied=Buffer.alloc(0);}
   const requestIdValid=/^[a-zA-Z0-9._:-]{8,128}$/.test(signedRequestId);
   const timeValid=/^\d{10}$/.test(timestamp)&&Math.abs(Math.floor(clock()/1000)-Number(timestamp))<=60;
   const signatureValid=supplied.length===expected.length&&timingSafeEqual(supplied,expected);
   if(!requestIdValid||!timeValid||!signatureValid||typeof secret!=="string"||secret.length<32)return reply(401,{error:{code:"INVALID_CONNECT_SIGNATURE",requestId:request.requestId}});
   const accountId=typeof payload.accountId==="string"?payload.accountId.trim():"";
   if(!accountId||accountId.length>200||payload.consent!==true||!text(payload.message)||payload.message.length>8000)return reply(400,{error:{code:"INVALID_CONNECT_AI_REQUEST",requestId:request.requestId}});
   if(typeof resolveAccess!=="function"||typeof resolveFeatureLimits!=="function")return reply(503,{error:{code:"AI_CONNECT_AUTHORIZATION_UNAVAILABLE",requestId:request.requestId}});
   let accountAccess;
   try{accountAccess=await resolveAccess({accountId});}catch{return reply(503,{error:{code:"AI_CONNECT_AUTHORIZATION_UNAVAILABLE",requestId:request.requestId}});}
   if(!Array.isArray(accountAccess?.capabilities)||!accountAccess.capabilities.includes("ai:assistant:use"))return reply(403,{error:{code:"AI_ASSISTANT_PERMISSION_REQUIRED",requestId:request.requestId}});
   let entitlement;
   try{entitlement=await resolveFeatureLimits({userId:accountId,feature:"ai.chat.message",units:1,idempotencyKey:request.requestId});}
   catch{return reply(503,{error:{code:"AI_ENTITLEMENTS_UNAVAILABLE",requestId:request.requestId}});}
   if(!entitlement?.allowed)return reply(403,{error:{code:entitlement?.reason||"AI_CHAT_QUOTA_EXCEEDED",limit:entitlement?.limit??null,remaining:entitlement?.remaining??null,requestId:request.requestId}});
   try{
    const result=await client.chat({userId:accountId,message:payload.message.trim(),history:[],attachments:[]});
    if(entitlement.reservationId&&metering?.commit)await metering.commit({accountId,reservationId:entitlement.reservationId,outcomeId:result.request_id||request.requestId});
    return reply(200,{data:{...result,product:"community"}});
   }catch(error){
    if(entitlement?.reservationId&&metering?.release){try{await metering.release({accountId,reservationId:entitlement.reservationId,reason:"connect_ai_request_failed"});}catch{}}
    return reply(502,{error:{code:error?.code||"AI_UNAVAILABLE",message:"Barkalmo AI is temporarily unavailable. Please try again later.",requestId:request.requestId}});
   }
  }
  const accountId=request.identity?.subject||null;
  if(!text(payload.message)||payload.message.trim().length>8000)return reply(400,{error:{code:"INVALID_MESSAGE",requestId:request.requestId}});
  const allowed=["barkalmo-ai","assistant","code-studio","careers","community","admin","barkalmo-db"];if(!allowed.includes(payload.product))return reply(400,{error:{code:"INVALID_AI_PRODUCT_SCOPE",requestId:request.requestId}});
  if(payload.product==="assistant"){
   try{const result=await helpResponder({message:payload.message.trim()});return reply(200,{data:{...result,product:"assistant",provider:"ecosystem-knowledge",model:"catalogue-search",fallback_used:false,request_id:request.requestId||null}});}
   catch{return reply(503,{error:{code:"ECOSYSTEM_KNOWLEDGE_UNAVAILABLE",message:"The Barkalmo service directory is temporarily unavailable. Please contact Customer Care.",requestId:request.requestId}});}
  }
  if(!accountId)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  if(!client||typeof client.chat!=="function")return reply(503,{error:{code:"AI_UNAVAILABLE",message:"This AI service is temporarily unavailable.",requestId:request.requestId}});
  if(payload.consent!==true)return reply(400,{error:{code:"AI_CONSENT_REQUIRED",message:"Confirm that you want to send this message to the independent Barkalmo AI service.",requestId:request.requestId}});
  const pricingKey=payload.product==="code-studio"?"ai.code-assistance":null;
  if(pricingKey){
   try{
    const pricing=await pool.query("select pricing_mode,amount,active from billing_private.service_pricing where service_key=$1 limit 1",[pricingKey]);
    const plan=pricing.rows[0];
    if(!plan||!plan.active||plan.pricing_mode==="unset")return reply(409,{error:{code:"AI_PRICING_NOT_CONFIGURED",message:"The administrator has not configured this AI service yet.",requestId:request.requestId}});
    if(plan.pricing_mode!=="free")return reply(plan.pricing_mode==="fixed"?402:409,{error:{code:"AI_PAYMENT_REQUIRED",message:"This AI service requires a payment or usage-billing workflow that is not yet connected. No charge has been made.",requestId:request.requestId}});
   }catch{return reply(503,{error:{code:"AI_PRICING_UNAVAILABLE",message:"AI service pricing could not be verified. Please try again later.",requestId:request.requestId}});}
  }
  const history=payload.history??[];if(!Array.isArray(history)||history.length>12||history.some(item=>!item||!["user","assistant"].includes(item.role)||!text(item.content)||item.content.length>8000))return reply(400,{error:{code:"INVALID_HISTORY",requestId:request.requestId}});
  const attachments=payload.attachments??[];if(!Array.isArray(attachments)||attachments.length>5||attachments.some(file=>!file||!text(file.storage_path)||file.storage_path.length>1000||!text(file.filename)||file.filename.length>180))return reply(400,{error:{code:"INVALID_ATTACHMENTS",requestId:request.requestId}});
  let entitlement=null;
  if(payload.product==="barkalmo-ai"){
   if(typeof resolveFeatureLimits!=="function")return reply(503,{error:{code:"AI_PLAN_ENTITLEMENTS_NOT_CONFIGURED",requestId:request.requestId}});
   entitlement=await resolveFeatureLimits({userId:accountId,feature:"ai.chat.message",units:1,idempotencyKey:request.requestId});
   if(!entitlement?.allowed)return reply(403,{error:{code:entitlement?.reason||"AI_CHAT_QUOTA_EXCEEDED",limit:entitlement?.limit??null,remaining:entitlement?.remaining??null,requestId:request.requestId}});
  }
  try{const result=await client.chat({userId:accountId,message:payload.message,history,attachments});
   if(entitlement?.reservationId&&metering?.commit)await metering.commit({accountId:accountId,reservationId:entitlement.reservationId,outcomeId:result.request_id||request.requestId});
   return reply(200,{data:{...result,product:payload.product}});
  }catch(error){if(entitlement?.reservationId&&metering?.release){try{await metering.release({accountId:accountId,reservationId:entitlement.reservationId,reason:"chat_request_failed"});}catch{}}
   const status=error?.code==="AI_NOT_CONFIGURED"?503:502;return reply(status,{error:{code:error?.code||"AI_UNAVAILABLE",message:"Barkalmo AI is temporarily unavailable. Please try again later.",requestId:request.requestId}});
  }
 };
}
