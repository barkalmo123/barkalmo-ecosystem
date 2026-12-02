const CONNECTORS=Object.freeze([
 {id:"central-database",name:"Central Ecosystem PostgreSQL",description:"Identity, central access control, audit and shared product records. Uses the Ecosystem database, not the separate HR or Barkalmo DB products.",requirements:[{key:"BARKALMO_DATABASE_URL"}]},
 {id:"central-identity",name:"Central Supabase identity",description:"Shared account authentication and verified session foundation.",requirements:[{key:"SUPABASE_URL"},{key:"SUPABASE_PUBLISHABLE_KEY"}]},
 {id:"hr-database",name:"Dedicated HR PostgreSQL",description:"Independent HR product database. Never point this at the central Ecosystem database.",requirements:[{key:"BARKALMO_HR_DATABASE_URL"},{key:"BARKALMO_HR_DATABASE_SSL_CA"}]},
 {id:"hr-statutory-payroll",name:"Kenya payroll statutory calculator",description:"Server-side statutory calculation module. Payroll drafts remain fail-closed until a verified calculator is loaded.",requirements:[{key:"BARKALMO_HR_STATUTORY_CALCULATOR_MODULE"}]},
 {id:"hr-private-documents",name:"Private HR document storage and scanning",description:"Private employee document storage credentials and malware scanning. No private HR uploads should be enabled without both.",requirements:[{key:"BARKALMO_HR_STORAGE_SERVICE_ROLE_KEY"},{anyOf:["BARKALMO_HR_MALWARE_SCAN_URL","BARKALMO_WEBSITE_ASSET_SCANNER_URL"]},{anyOf:["BARKALMO_HR_MALWARE_SCAN_KEY","BARKALMO_WEBSITE_ASSET_SCANNER_TOKEN"]}]},
 {id:"barkalmo-ai",name:"Barkalmo AI Engine",description:"Shared AI service connection used by the ecosystem and connected products.",requirements:[{key:"BARKALMO_AI_ENGINE_URL"},{key:"BARKALMO_AI_APP_ID"},{key:"BARKALMO_AI_APP_KEY"},{key:"BARKALMO_AI_CONTEXT_SECRET"}]},
 {id:"code-studio-runtime",name:"Code Studio isolated execution",description:"Authenticated cloud execution worker endpoint and service token. Browser-only execution is not a substitute for the isolated cloud worker.",requirements:[{key:"BARKALMO_EXECUTION_GATEWAY_URL"},{key:"BARKALMO_EXECUTION_GATEWAY_TOKEN"}]},
 {id:"lms-school-admin",name:"LMS School administration bridge",description:"Private bridge from the central Control Centre to the independent LMS School service.",requirements:[{key:"BARKALMO_LMS_ADMIN_URL"},{key:"BARKALMO_LMS_ADMIN_BRIDGE_SECRET"}]},
 {id:"website-private-assets",name:"Website Builder private asset storage and scanning",description:"Private S3-compatible storage, malware scanning and explicit private-bucket confirmation.",requirements:[{key:"BARKALMO_WEBSITE_ASSET_S3_ENDPOINT"},{key:"BARKALMO_WEBSITE_ASSET_S3_REGION"},{key:"BARKALMO_WEBSITE_ASSET_S3_BUCKET"},{key:"BARKALMO_WEBSITE_ASSET_S3_ACCESS_KEY_ID"},{key:"BARKALMO_WEBSITE_ASSET_S3_SECRET_ACCESS_KEY"},{key:"BARKALMO_WEBSITE_ASSET_SCANNER_URL"},{key:"BARKALMO_WEBSITE_ASSET_SCANNER_TOKEN"},{key:"BARKALMO_WEBSITE_ASSET_BUCKET_PRIVATE",equals:"true"}]},
 {id:"email-delivery",name:"Transactional email delivery",description:"Verified Resend sender used by invitations and customer notifications.",requirements:[{key:"RESEND_API_KEY"},{key:"RESEND_FROM_EMAIL"},{key:"BARKALMO_PUBLIC_APP_URL"}]},
 {id:"careers-notifications",name:"Careers notifications",description:"Careers applicant and employer notification worker configuration.",requirements:[{key:"RESEND_API_KEY"},{key:"RESEND_FROM_EMAIL"},{key:"BARKALMO_PUBLIC_APP_URL"}]},
 {id:"community-sso",name:"Community Hub central account SSO",description:"Exact callback allowlist and server-side client secret. Community retains its own account roles and database.",requirements:[{key:"BARKALMO_SSO_REDIRECTS__COMMUNITY_HUB"},{key:"BARKALMO_SSO_CLIENT_SECRET__COMMUNITY_HUB"}]},
 {id:"lms-school-sso",name:"LMS School central account SSO",description:"Exact callback allowlist and server-side client secret. School memberships and school roles remain in LMS School.",requirements:[{key:"BARKALMO_SSO_REDIRECTS__LMS_SCHOOL"},{key:"BARKALMO_SSO_CLIENT_SECRET__LMS_SCHOOL"}]},
 {id:"module-community",name:"Community Hub path gateway",description:"Standalone Community upstream used behind the unified digital directory.",requirements:[{key:"BARKALMO_MODULE_COMMUNITY_UPSTREAM"}]},
 {id:"module-lms-school",name:"LMS School path gateway",description:"Independent LMS School upstream used behind the unified digital directory.",requirements:[{key:"BARKALMO_MODULE_LMS_SCHOOL_UPSTREAM"}]},
 {id:"module-careers",name:"Careers path gateway",description:"Standalone Careers upstream used behind the unified digital directory.",requirements:[{key:"BARKALMO_MODULE_CAREERS_UPSTREAM"}]},
 {id:"module-code-studio",name:"Code Studio path gateway",description:"Separate web and API upstreams are required so assets and realtime execution reach the correct service.",requirements:[{key:"BARKALMO_MODULE_CODE_STUDIO_WEB_UPSTREAM"},{key:"BARKALMO_MODULE_CODE_STUDIO_API_UPSTREAM"}]},
 {id:"module-ordering",name:"Ordering and Rides path gateway",description:"Ordering and ride booking upstream used behind the unified digital directory.",requirements:[{key:"BARKALMO_MODULE_ORDERING_UPSTREAM"}]},
 {id:"module-family",name:"Barkalmo Family path gateway",description:"Restricted family product upstream. Family membership and finance remain separately owned.",requirements:[{key:"BARKALMO_MODULE_FAMILY_UPSTREAM"}]},
 {id:"module-investor",name:"Investor Platform path gateway",description:"Investor information and application product upstream. No public fundraising is enabled by this connection.",requirements:[{key:"BARKALMO_MODULE_INVESTOR_PLATFORM_UPSTREAM"}]},
 {id:"module-database",name:"Barkalmo DB production path gateway",description:"Must point only to a verified production database API. Staging and preview services must not be exposed as production.",requirements:[{key:"BARKALMO_MODULE_DATABASE_UPSTREAM"}]},
 {id:"commerce-sms",name:"Customer SMS delivery",description:"Optional Africa's Talking delivery. Messages require customer opt-in.",requirements:[{key:"AT_USERNAME"},{key:"AT_API_KEY"}]},
 {id:"commerce-whatsapp",name:"Customer WhatsApp delivery",description:"Optional WhatsApp Cloud API with an approved template and customer opt-in.",requirements:[{key:"WHATSAPP_CLOUD_ACCESS_TOKEN"},{key:"WHATSAPP_PHONE_NUMBER_ID"}]}
]);

const hasValue=(env,key,equals)=>typeof env?.[key]==="string"&&env[key].trim().length>0&&(equals===undefined||env[key]===equals);
function requirementSatisfied(env,requirement){
 if(requirement.key)return hasValue(env,requirement.key,requirement.equals);
 return Array.isArray(requirement.anyOf)&&requirement.anyOf.some(key=>hasValue(env,key));
}
function missingLabel(requirement){
 if(requirement.key)return requirement.key;
 return "one of: "+(requirement.anyOf||[]).join(" or ");
}
export function getIntegrationReadiness(env=process.env){
 return Object.freeze(CONNECTORS.map(item=>{
  const missing=item.requirements.filter(requirement=>!requirementSatisfied(env,requirement)).map(missingLabel);
  const configuredCount=item.requirements.length-missing.length;
  const status=missing.length===0?"configured":configuredCount===0?"needs_configuration":"partial";
  return Object.freeze({id:item.id,name:item.name,description:item.description,status,requiredCount:item.requirements.length,configuredCount,missingKeys:Object.freeze(missing)});
 }));
}
export function createIntegrationReadinessDispatch({env=process.env,resolveAccess,getPaymentReadiness=async()=>null}={}){
 if(typeof resolveAccess!=="function")throw new TypeError("Integration readiness requires a trusted access resolver.");
 return async function dispatch(route,request){
  if(route?.id!=="admin-ecosystem-integrations"||request?.method!=="GET")return new Response(JSON.stringify({error:{code:"NOT_FOUND"}}),{status:404,headers:{"content-type":"application/json","cache-control":"no-store"}});
  const actor=request.identity?.subject;
  if(typeof actor!=="string"||!actor.trim())return new Response(JSON.stringify({error:{code:"AUTH_REQUIRED"}}),{status:401,headers:{"content-type":"application/json","cache-control":"no-store"}});
  const access=await resolveAccess({accountId:actor}),caps=Array.isArray(access?.capabilities)?access.capabilities:[];
  if(!caps.includes("admin:integrations:manage"))return new Response(JSON.stringify({error:{code:"FORBIDDEN"}}),{status:403,headers:{"content-type":"application/json","cache-control":"no-store"}});
  const paymentReadiness=await getPaymentReadiness();
  return new Response(JSON.stringify({data:getIntegrationReadiness(env),paymentReadiness,generatedAt:new Date().toISOString(),disclaimer:"Product connector rows report configuration presence only. Payment readiness also inspects central payout schema presence; it does not test live provider connectivity or initiate transfers."}),{status:200,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
 };
}
