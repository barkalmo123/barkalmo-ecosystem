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
    const applicantName=required(v.applicantName,"Applicant name",180);
    const legalBusinessName=typeof v.legalBusinessName==="string"&&v.legalBusinessName.trim()?v.legalBusinessName.trim().slice(0,180):businessName;
    const businessCity=typeof v.businessCity==="string"?v.businessCity.trim().slice(0,120):"";
    const existingWebsite=typeof v.existingWebsite==="string"&&v.existingWebsite.trim()?v.existingWebsite.trim().slice(0,500):null;
    if(existingWebsite&&!existingWebsite.startsWith("https://"))fail("INVALID_WEBSITE","Enter an existing website beginning with https://.");
    const storeType=required(v.storeType,"Store type",40);
    if(!["physical","digital","services","mixed"].includes(storeType))fail("INVALID_STORE_TYPE","Choose a valid store type.");
    const preferredCurrency=String(v.preferredCurrency||"KES").toUpperCase();
    if(!["KES","UGX","TZS","RWF","USD","GBP","NGN","ZAR"].includes(preferredCurrency))fail("INVALID_CURRENCY","Choose a supported store currency.");
    const salesChannel=typeof v.salesChannel==="string"?v.salesChannel.trim().slice(0,80):"";
    const preferredPaymentMethods=typeof v.preferredPaymentMethods==="string"?v.preferredPaymentMethods.trim().slice(0,120):"";
    const explicitPreferred=typeof v.preferredSubdomain==="string"&&v.preferredSubdomain.trim()?v.preferredSubdomain.trim().toLowerCase():null;
    const reserved=new Set(["www","api","ecosystem","code","admin","mail","cdn","assets","static","docs","support"]);
    if(explicitPreferred&&(!/^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?$/.test(explicitPreferred)||reserved.has(explicitPreferred)))fail("INVALID_SUBDOMAIN","Choose a unique shop handle using 1 to 30 lowercase letters, numbers or hyphens; reserved platform names cannot be used.");
    const active=await pool.query("select application_id as \"applicationId\",status,preferred_subdomain as \"preferredSubdomain\" from commerce.merchant_applications where applicant_account_id=$1 and status in ('submitted','under-review','approved') order by created_at desc limit 1",[actor]);
    if(active.rows[0])return reply(200,{data:{application:active.rows[0],storeUrl:active.rows[0].preferredSubdomain?"https://"+active.rows[0].preferredSubdomain+".barkalmo.co.ke":null,reused:true}});
    const makeHandle=value=>String(value||"").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,24);
    const emailHandle=makeHandle(contactEmail.split("@")[0]),businessHandle=makeHandle(businessName);
    const applicationId=idFactory(),base=explicitPreferred||emailHandle||businessHandle||"shop";
    let preferred=base;if(reserved.has(preferred))preferred="shop-"+applicationId.toLowerCase().replace(/[^a-z0-9]/g,"").slice(-6);
    const taken=await pool.query("select 1 from commerce.merchant_applications where lower(preferred_subdomain)=lower($1) and status in ('submitted','under-review','approved') union all select 1 from commerce.storefronts where lower(subdomain)=lower($1) limit 1",[preferred]);
    if(taken.rows.length){
     if(explicitPreferred)fail("SUBDOMAIN_UNAVAILABLE","That shop URL is already reserved. Choose another shop handle.",409);
     const suffix=applicationId.toLowerCase().replace(/[^a-z0-9]/g,"").slice(-6);
     preferred=base.slice(0,23)+"-"+suffix;
     const retry=await pool.query("select 1 from commerce.merchant_applications where lower(preferred_subdomain)=lower($1) and status in ('submitted','under-review','approved') union all select 1 from commerce.storefronts where lower(subdomain)=lower($1) limit 1",[preferred]);
     if(retry.rows.length)fail("SUBDOMAIN_UNAVAILABLE","A unique shop URL could not be reserved. Please retry.",409);
    }
    const q=await pool.query("insert into commerce.merchant_applications(application_id,applicant_account_id,business_name,business_type,country_code,contact_email,contact_phone,business_description,preferred_subdomain,applicant_name,legal_business_name,business_city,existing_website,store_type,preferred_currency,sales_channel,preferred_payment_methods,status,submitted_at) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'submitted',now()) returning application_id as "applicationId",business_name as "businessName",preferred_subdomain as "preferredSubdomain",applicant_name as "applicantName",legal_business_name as "legalBusinessName",store_type as "storeType",preferred_currency as "preferredCurrency",status,submitted_at as "submittedAt"",
     [applicationId,actor,businessName,businessType,countryCode,contactEmail,contactPhone,description,preferred,applicantName,legalBusinessName,businessCity,existingWebsite,storeType,preferredCurrency,salesChannel,preferredPaymentMethods]);
    return reply(201,{data:{application:q.rows[0],storeUrl:"https://"+preferred+".barkalmo.co.ke",publicAfterApproval:true}});
   }
   return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  }catch(error){const status=error.status||(error.code==="23505"?409:500);return reply(status,{error:{code:error.code||"MERCHANT_ONBOARDING_FAILED",message:status===500?"Merchant application could not be processed.":error.message,requestId:request.requestId}});}
 };
}
