import { randomUUID } from "node:crypto";
const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:HEADERS});
const MODULES=new Set(["payment_collection","automatic_payouts","business_profiles"]);
const PROVIDERS=new Set(["mpesa","paystack","invoice"]);
function fail(code,message,status=400){const e=new Error(message);e.code=code;e.status=status;throw e;}
function parseBody(bytes){if(!(bytes instanceof Uint8Array))fail("INVALID_JSON","A JSON request body is required.");try{const v=JSON.parse(new TextDecoder().decode(bytes));if(!v||typeof v!=="object"||Array.isArray(v))throw new Error();return v;}catch{fail("INVALID_JSON","The request body must be a JSON object.");}}
function snapshot(row){return {moduleId:row.module_id,displayName:row.display_name,enabled:row.enabled,currency:row.currency,serviceAmountMinor:row.service_amount_minor===null?null:Number(row.service_amount_minor),minimumAmountMinor:row.minimum_amount_minor===null?null:Number(row.minimum_amount_minor),maximumAmountMinor:row.maximum_amount_minor===null?null:Number(row.maximum_amount_minor),platformFeeBps:row.platform_fee_bps,providerMethods:row.provider_methods,providerStatus:row.provider_status,providerReference:row.provider_reference,providerVerifiedAt:row.provider_verified_at,adminApprovalRequired:row.admin_approval_required,automaticReleaseEnabled:row.automatic_release_enabled,version:row.version,updatedAt:row.updated_at};}
const SELECT=`select module_id,display_name,enabled,currency,service_amount_minor,minimum_amount_minor,maximum_amount_minor,platform_fee_bps,provider_methods,provider_status,provider_reference,provider_verified_at,admin_approval_required,automatic_release_enabled,version,updated_at from commerce.payment_module_settings`;
export function createCommercePaymentAdminDispatch({pool,idFactory=randomUUID}={}){
 if(!pool||typeof pool.connect!=="function")throw new TypeError("A PostgreSQL pool is required.");
 return async function dispatch(route,request){
  if(route.id!=="commerce-payment-module-settings"||route.productId!=="admin")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  try{
   if(request.method==="GET"&&request.pathname==="/v1/admin/payments/modules"){
    const {rows}=await pool.query(SELECT+" order by module_id");
    return reply(200,{data:{items:rows.map(snapshot)}});
   }
   const match=/^\/v1\/admin\/payments\/modules\/(payment_collection|automatic_payouts|business_profiles)$/.exec(request.pathname);
   if(request.method!=="PATCH"||!match)return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
   const moduleId=match[1],body=parseBody(request.body),actor=request.identity?.subject;
   if(typeof actor!=="string"||!actor)fail("AUTHENTICATION_REQUIRED","Verified administrator identity is required.",401);
   if(!Number.isSafeInteger(body.expectedVersion)||body.expectedVersion<1)fail("EXPECTED_VERSION_REQUIRED","Supply the current settings version.");
   if(typeof body.reason!=="string"||body.reason.trim().length<12||body.reason.trim().length>500)fail("CHANGE_REASON_REQUIRED","A change reason of 12 to 500 characters is required.");
   const allowed=["enabled","currency","serviceAmountMinor","minimumAmountMinor","maximumAmountMinor","platformFeeBps","providerMethods","providerReference","adminApprovalRequired","automaticReleaseEnabled"];
   if(Object.keys(body).some(k=>!["expectedVersion","reason",...allowed].includes(k)))fail("UNKNOWN_SETTING","The request contains an unsupported setting.");
   const patch={};
   for(const key of ["serviceAmountMinor","minimumAmountMinor","maximumAmountMinor"]){if(Object.hasOwn(body,key)){const v=body[key];if(v!==null&&(!Number.isSafeInteger(v)||v<0))fail("INVALID_AMOUNT",key+" must be a non-negative integer in minor currency units.");patch[key]=v;}}
   if(Object.hasOwn(body,"currency")){if(typeof body.currency!=="string"||!/^[A-Z]{3}$/.test(body.currency))fail("INVALID_CURRENCY","Currency must be an ISO 4217 code.");patch.currency=body.currency;}
   if(Object.hasOwn(body,"platformFeeBps")){if(!Number.isSafeInteger(body.platformFeeBps)||body.platformFeeBps<0||body.platformFeeBps>10000)fail("INVALID_FEE","Platform fee must be between 0 and 10000 basis points.");patch.platformFeeBps=body.platformFeeBps;}
   if(Object.hasOwn(body,"providerMethods")){if(!Array.isArray(body.providerMethods)||body.providerMethods.some(p=>!PROVIDERS.has(p))||new Set(body.providerMethods).size!==body.providerMethods.length)fail("INVALID_PROVIDERS","Choose supported provider methods only.");patch.providerMethods=body.providerMethods;}
   if(Object.hasOwn(body,"providerReference")){if(body.providerReference!==null&&(typeof body.providerReference!=="string"||body.providerReference.trim().length>160))fail("INVALID_PROVIDER_REFERENCE","Provider reference is invalid.");patch.providerReference=body.providerReference?.trim()||null;}
   for(const key of ["enabled","adminApprovalRequired","automaticReleaseEnabled"]){if(Object.hasOwn(body,key)){if(typeof body[key]!=="boolean")fail("INVALID_SETTING",key+" must be boolean.");patch[key]=body[key];}}
   if(moduleId!=="automatic_payouts"&&patch.automaticReleaseEnabled===true)fail("INVALID_SETTING","Automatic release is only available for the payouts module.");

   const client=await pool.connect();let began=false;
   try{
    await client.query("begin");began=true;
    const currentResult=await client.query(SELECT+" where module_id=$1 for update",[moduleId]);
    const current=currentResult.rows[0];if(!current)fail("MODULE_NOT_FOUND","Payment module settings were not found.",404);
    if(current.version!==body.expectedVersion)fail("VERSION_CONFLICT","Payment settings changed. Reload before saving.",409);
   const nextMin=Object.hasOwn(patch,"minimumAmountMinor")?patch.minimumAmountMinor:(current.minimum_amount_minor===null?null:Number(current.minimum_amount_minor));
   const nextMax=Object.hasOwn(patch,"maximumAmountMinor")?patch.maximumAmountMinor:(current.maximum_amount_minor===null?null:Number(current.maximum_amount_minor));
   const nextAmount=Object.hasOwn(patch,"serviceAmountMinor")?patch.serviceAmountMinor:(current.service_amount_minor===null?null:Number(current.service_amount_minor));
   if(nextMin!==null&&nextMax!==null&&nextMin>nextMax)fail("INVALID_AMOUNT_RANGE","Minimum amount cannot exceed maximum amount.");
   if(nextAmount!==null&&((nextMin!==null&&nextAmount<nextMin)||(nextMax!==null&&nextAmount>nextMax)))fail("SERVICE_AMOUNT_OUT_OF_RANGE","Service amount must fall within the configured minimum and maximum.");
    const nextMethods=Object.hasOwn(patch,"providerMethods")?patch.providerMethods:(current.provider_methods||[]);
    const nextReference=Object.hasOwn(patch,"providerReference")?patch.providerReference:current.provider_reference;
    if((patch.enabled===true||patch.automaticReleaseEnabled===true)&&(!Array.isArray(nextMethods)||nextMethods.length===0||!nextReference))fail("PROVIDER_CONFIGURATION_INCOMPLETE","Select at least one payment method and save its provider reference before enabling the module.",409);
    if(patch.enabled===true&&current.provider_status!=="verified")fail("PROVIDER_NOT_VERIFIED","A payment module cannot be enabled until its provider is verified.",409);
    if(patch.automaticReleaseEnabled===true&&current.provider_status!=="verified")fail("PROVIDER_NOT_VERIFIED","Automatic payouts cannot be released until the provider is verified.",409);
    if(patch.automaticReleaseEnabled===true&&(Object.hasOwn(patch,"enabled")?patch.enabled:current.enabled)!==true)fail("PAYMENT_MODULE_DISABLED","Enable the verified payout module before enabling automatic release.",409);
    if((patch.providerReference!==undefined&&patch.providerReference!==current.provider_reference)||(patch.providerMethods!==undefined&&JSON.stringify(patch.providerMethods)!==JSON.stringify(current.provider_methods))){
     patch.enabled=false;patch.automaticReleaseEnabled=false;
     await client.query("update commerce.payment_module_settings set provider_status='pending-verification',provider_verified_at=null where module_id=$1",[moduleId]);
    }
    const columns={enabled:"enabled",currency:"currency",serviceAmountMinor:"service_amount_minor",minimumAmountMinor:"minimum_amount_minor",maximumAmountMinor:"maximum_amount_minor",platformFeeBps:"platform_fee_bps",providerMethods:"provider_methods",providerReference:"provider_reference",adminApprovalRequired:"admin_approval_required",automaticReleaseEnabled:"automatic_release_enabled"};
    const keys=Object.keys(patch);const sets=keys.map((key,i)=>columns[key]+"=$"+(i+2));sets.push("updated_by_account_id=$"+(keys.length+2),"version=version+1","updated_at=now()");
    const values=[moduleId,...keys.map(k=>k==="providerMethods"?JSON.stringify(patch[k]):patch[k]),actor];
    const updated=await client.query("update commerce.payment_module_settings set "+sets.join(",")+" where module_id=$1 returning *",values);
    const after=snapshot(updated.rows[0]);
    await client.query("insert into commerce.payment_module_audit(audit_id,module_id,actor_account_id,action,reason,before_state,after_state) values($1,$2,$3,'settings-updated',$4,$5::jsonb,$6::jsonb)",[idFactory(),moduleId,actor,body.reason.trim(),JSON.stringify(snapshot(current)),JSON.stringify(after)]);
    await client.query("commit");began=false;
    return reply(200,{data:{settings:after}});
   }catch(error){if(began){try{await client.query("rollback");}catch{}}throw error;}finally{client.release();}
  }catch(error){const status=error.status|| (error.code==="23514"?409:500);return reply(status,{error:{code:error.code||"PAYMENT_SETTINGS_FAILED",message:status===500?"Payment settings could not be saved.":error.message,requestId:request.requestId}});}
 };
}
