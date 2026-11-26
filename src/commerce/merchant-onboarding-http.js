import {randomUUID} from "node:crypto";
const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:H});
const fail=(code,message,status=400)=>{throw Object.assign(new Error(message),{code,status});};
const parse=bytes=>{if(!(bytes instanceof Uint8Array))fail("INVALID_JSON","A JSON body is required.");try{const v=JSON.parse(new TextDecoder().decode(bytes));if(!v||typeof v!=="object"||Array.isArray(v))throw 0;return v;}catch{fail("INVALID_JSON","The body must be a JSON object.");}};
const required=(v,k,max)=>{if(typeof v!=="string"||!v.trim()||v.trim().length>max)fail("INVALID_INPUT",k+" is required.");return v.trim();};
export function createMerchantOnboardingDispatch({pool,idFactory=randomUUID}={}){
 if(!pool||typeof pool.query!=="function")throw new TypeError("A PostgreSQL pool is required.");
 return async function dispatch(route,request){
  if(route.id!=="merchant-onboarding-api"||route.productId!=="business-eshops")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  const actor=request.identity?.subject;if(!actor)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  try{
   if(request.method==="GET"&&request.pathname==="/v1/merchant/applications/me"){
    const q=await pool.query("select application_id as \"applicationId\",business_name as \"businessName\",business_type as \"businessType\",country_code as \"countryCode\",contact_email as \"contactEmail\",contact_phone as \"contactPhone\",business_description as description,status,review_note as \"reviewNote\",submitted_at as \"submittedAt\",reviewed_at as \"reviewedAt\" from commerce.merchant_applications where applicant_account_id=$1 order by created_at desc limit 10",[actor]);
    return reply(200,{data:{items:q.rows}});
   }
   if(request.method==="POST"&&request.pathname==="/v1/merchant/applications"){
    const v=parse(request.body),businessName=required(v.businessName,"Business name",180),businessType=required(v.businessType,"Business structure",40);
    if(!["individual","sole-proprietor","partnership","limited-company","nonprofit","other"].includes(businessType))fail("INVALID_BUSINESS_TYPE","Choose a valid business structure.");
    const countryCode=String(v.countryCode||"KE").toUpperCase();if(!/^[A-Z]{2}$/.test(countryCode))fail("INVALID_COUNTRY","Country must be a two-letter ISO code.");
    const contactEmail=required(v.contactEmail,"Contact email",254).toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail))fail("INVALID_EMAIL","Enter a valid email address.");
    const contactPhone=required(v.contactPhone,"Contact phone",32),description=typeof v.description==="string"?v.description.trim().slice(0,3000):"";
    const preferred=typeof v.preferredSubdomain==="string"?v.preferredSubdomain.trim().toLowerCase():null;if(preferred&&(!/^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?$/.test(preferred)||["www","api","ecosystem","code","admin","mail"].includes(preferred)))fail("INVALID_SUBDOMAIN","Choose a unique shop handle using 1 to 30 lowercase letters, numbers or hyphens; reserved platform names cannot be used.");
    const active=await pool.query("select application_id as \"applicationId\",status from commerce.merchant_applications where applicant_account_id=$1 and status in ('submitted','under-review','approved') order by created_at desc limit 1",[actor]);
    if(active.rows[0])return reply(200,{data:{application:active.rows[0],reused:true}});
    const q=await pool.query("insert into commerce.merchant_applications(application_id,applicant_account_id,business_name,business_type,country_code,contact_email,contact_phone,business_description,preferred_subdomain,status,submitted_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,'submitted',now()) returning application_id as \"applicationId\",business_name as \"businessName\",status,submitted_at as \"submittedAt\"",
     [idFactory(),actor,businessName,businessType,countryCode,contactEmail,contactPhone,description,preferred]);
    return reply(201,{data:{application:q.rows[0]}});
   }
   return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  }catch(error){const status=error.status||(error.code==="23505"?409:500);return reply(status,{error:{code:error.code||"MERCHANT_ONBOARDING_FAILED",message:status===500?"Merchant application could not be processed.":error.message,requestId:request.requestId}});}
 };
}
