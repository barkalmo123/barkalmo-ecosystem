const CONNECTORS=Object.freeze([
 {id:"central-identity",name:"Central Supabase identity",description:"Shared account authentication and verified session foundation.",keys:["SUPABASE_URL","SUPABASE_PUBLISHABLE_KEY"]},
 {id:"barkalmo-ai",name:"Barkalmo AI Engine",description:"Shared AI service connection used by the ecosystem and connected products.",keys:["BARKALMO_AI_ENGINE_URL","BARKALMO_AI_APP_ID","BARKALMO_AI_APP_KEY","BARKALMO_AI_CONTEXT_SECRET"]},
 {id:"code-studio-runtime",name:"Code Studio isolated execution",description:"Cloud execution worker endpoint and service token.",keys:["BARKALMO_EXECUTION_GATEWAY_URL","BARKALMO_EXECUTION_GATEWAY_TOKEN"]},
 {id:"lms-school-admin",name:"LMS School administration bridge",description:"Private bridge from the central Control Centre to the independent LMS School service.",keys:["BARKALMO_LMS_ADMIN_URL","BARKALMO_LMS_ADMIN_BRIDGE_SECRET"]},
 {id:"website-private-assets",name:"Website Builder private asset storage and scanning",description:"Private S3-compatible storage, malware scanning and explicit private-bucket confirmation.",keys:["BARKALMO_WEBSITE_ASSET_S3_ENDPOINT","BARKALMO_WEBSITE_ASSET_S3_REGION","BARKALMO_WEBSITE_ASSET_S3_BUCKET","BARKALMO_WEBSITE_ASSET_S3_ACCESS_KEY_ID","BARKALMO_WEBSITE_ASSET_S3_SECRET_ACCESS_KEY","BARKALMO_WEBSITE_ASSET_SCANNER_URL","BARKALMO_WEBSITE_ASSET_SCANNER_TOKEN","BARKALMO_WEBSITE_ASSET_BUCKET_PRIVATE"]},
 {id:"email-delivery",name:"Transactional email delivery",description:"Email sender configuration used by invitations and customer notifications.",keys:["RESEND_API_KEY","RESEND_FROM_EMAIL","BARKALMO_PUBLIC_APP_URL"]},
 {id:"careers-notifications",name:"Careers notifications",description:"Careers applicant and employer notification worker configuration.",keys:["RESEND_API_KEY","RESEND_FROM_EMAIL","BARKALMO_PUBLIC_APP_URL"]}
]);
const configured=(env,key)=>key==="BARKALMO_WEBSITE_ASSET_BUCKET_PRIVATE"?env?.[key]==="true":typeof env?.[key]==="string"&&env[key].trim().length>0;
export function getIntegrationReadiness(env=process.env){
 return Object.freeze(CONNECTORS.map(item=>{
  const missing=item.keys.filter(key=>!configured(env,key));
  const enabled=item.id==="website-private-assets"?missing.length===0&&env.BARKALMO_WEBSITE_ASSET_BUCKET_PRIVATE==="true":missing.length===0;
  return Object.freeze({id:item.id,name:item.name,description:item.description,status:enabled?"configured":"needs_configuration",requiredCount:item.keys.length,configuredCount:item.keys.length-missing.length,missingKeys:Object.freeze(missing)});
 }));
}
export function createIntegrationReadinessDispatch({env=process.env,resolveAccess}={}){
 if(typeof resolveAccess!=="function")throw new TypeError("Integration readiness requires a trusted access resolver.");
 return async function dispatch(route,request){
  if(route?.id!=="admin-ecosystem-integrations"||request?.method!=="GET")return new Response(JSON.stringify({error:{code:"NOT_FOUND"}}),{status:404,headers:{"content-type":"application/json","cache-control":"no-store"}});
  const actor=request.identity?.subject;
  if(typeof actor!=="string"||!actor.trim())return new Response(JSON.stringify({error:{code:"AUTH_REQUIRED"}}),{status:401,headers:{"content-type":"application/json","cache-control":"no-store"}});
  const access=await resolveAccess({accountId:actor}),caps=Array.isArray(access?.capabilities)?access.capabilities:[];
  if(!caps.includes("admin:integrations:manage"))return new Response(JSON.stringify({error:{code:"FORBIDDEN"}}),{status:403,headers:{"content-type":"application/json","cache-control":"no-store"}});
  return new Response(JSON.stringify({data:getIntegrationReadiness(env),generatedAt:new Date().toISOString()}),{status:200,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
 };
}
