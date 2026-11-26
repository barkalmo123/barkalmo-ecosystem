const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:H});
const fail=(status,code,message,requestId)=>reply(status,{error:{code,message,requestId}});
export function createCustomerNotificationPreferencesDispatch({pool}={}){
 if(!pool||typeof pool.query!=="function")throw new TypeError("A PostgreSQL pool is required.");
 return async function dispatch(route,request){
  if(route?.id!=="customer-commerce-api"||!request.pathname?.startsWith("/v1/customer/notification-preferences"))return null;
  const accountId=request.identity?.subject;
  if(!accountId)return fail(401,"AUTHENTICATION_REQUIRED","Sign in to manage notification preferences.",request.requestId);
  if(request.pathname!=="/v1/customer/notification-preferences")return fail(404,"ROUTE_NOT_FOUND","Notification preferences route not found.",request.requestId);
  if(request.method==="GET"){
   try{
    const q=await pool.query(`select marketing_email_enabled as "marketingEmailEnabled",sms_enabled as "smsEnabled",whatsapp_enabled as "whatsappEnabled",phone_e164 as "phoneE164",updated_at as "updatedAt" from commerce.customer_notification_preferences where account_id=$1`,[accountId]);
    const p=q.rows[0]||{};
    return reply(200,{data:{preferences:{marketingEmailEnabled:p.marketingEmailEnabled===true,smsEnabled:p.smsEnabled===true,whatsappEnabled:p.whatsappEnabled===true,phoneE164:p.phoneE164||""},transactionalEmailEnabled:true,channels:{email:true,sms:false,whatsapp:false},updatedAt:p.updatedAt||null}});
   }catch{return fail(503,"PREFERENCES_UNAVAILABLE","Notification preferences are temporarily unavailable.",request.requestId);}
  }
  if(request.method!=="PATCH")return fail(405,"METHOD_NOT_ALLOWED","Use GET or PATCH for notification preferences.",request.requestId);
  let input;try{input=JSON.parse(new TextDecoder().decode(request.body));}catch{return fail(400,"INVALID_JSON","Provide a valid JSON object.",request.requestId);}
  if(!input||typeof input!=="object"||Array.isArray(input))return fail(400,"INVALID_INPUT","Provide a valid preferences object.",request.requestId);
  for(const key of ["marketingEmailEnabled","smsEnabled","whatsappEnabled"])if(typeof input[key]!=="boolean")return fail(400,"INVALID_PREFERENCE",key+" must be true or false.",request.requestId);
  const phone=typeof input.phoneE164==="string"?input.phoneE164.trim():"";
  if(phone&&!/^\\+[1-9][0-9]{7,14}$/.test(phone))return fail(400,"INVALID_PHONE","Enter a phone number in international format, for example +2547XXXXXXXX.",request.requestId);
  if((input.smsEnabled||input.whatsappEnabled)&&!phone)return fail(400,"PHONE_REQUIRED","Add an international phone number before enabling SMS or WhatsApp preferences.",request.requestId);
  try{
   const q=await pool.query(`insert into commerce.customer_notification_preferences(account_id,marketing_email_enabled,sms_enabled,whatsapp_enabled,phone_e164)
    values($1,$2,$3,$4,nullif($5,''))
    on conflict(account_id) do update set marketing_email_enabled=excluded.marketing_email_enabled,sms_enabled=excluded.sms_enabled,whatsapp_enabled=excluded.whatsapp_enabled,phone_e164=excluded.phone_e164,updated_at=now()
    returning marketing_email_enabled as "marketingEmailEnabled",sms_enabled as "smsEnabled",whatsapp_enabled as "whatsappEnabled",phone_e164 as "phoneE164",updated_at as "updatedAt"`,
    [accountId,input.marketingEmailEnabled,input.smsEnabled,input.whatsappEnabled,phone]);
   const p=q.rows[0];
   return reply(200,{data:{preferences:{marketingEmailEnabled:p.marketingEmailEnabled,smsEnabled:p.smsEnabled,whatsappEnabled:p.whatsappEnabled,phoneE164:p.phoneE164||""},transactionalEmailEnabled:true,channels:{email:true,sms:false,whatsapp:false},updatedAt:p.updatedAt, message:"Preferences saved. Essential order, payment and fulfilment emails remain enabled. SMS and WhatsApp preferences are stored for activation when those delivery integrations are connected."}});
  }catch(error){
   if(error?.code==="23514")return fail(400,"INVALID_PHONE","Phone number is invalid or required for the selected channel.",request.requestId);
   return fail(503,"PREFERENCES_SAVE_FAILED","Your notification preferences could not be saved.",request.requestId);
  }
 };
}
