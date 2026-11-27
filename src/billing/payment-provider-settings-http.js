const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const send=(status,data)=>new Response(JSON.stringify(data),{status,headers:H});
const fail=(status,code,message)=>send(status,{error:{code,message}});
const isText=v=>typeof v==="string"&&v.trim().length>0;
const isObject=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
function readBody(req){if(!(req.body instanceof Uint8Array)||req.body.length>12000)return null;try{const v=JSON.parse(new TextDecoder().decode(req.body));return isObject(v)?v:null}catch{return null}}
export function createPaymentProviderSettingsDispatch({pool,resolveAccess}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function"||typeof resolveAccess!=="function")throw new TypeError("Payment provider settings require the shared database and access resolver.");
 return async function dispatch(route,req){
  const actor=req.identity?.subject;if(!isText(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in to manage payment settings.");
  const access=await resolveAccess({accountId:actor});if(!(access?.capabilities||[]).includes("admin:products:manage"))return fail(403,"FORBIDDEN","Products and services management permission is required.");
  if(req.method==="GET"){
   const [providers,preference]=await Promise.all([
    pool.query('select provider_key as "providerKey",display_name as "displayName",enabled,configuration,version,updated_at as "updatedAt" from billing_private.payment_provider_settings order by provider_key'),
    pool.query("select preference_value as provider from billing_private.payment_preferences where preference_key='selected_provider'")
   ]);
   return send(200,{data:{providers:providers.rows,selectedProvider:preference.rows[0]?.provider||"paystack",checkoutEnabled:false,note:"Provider selection is saved centrally. Checkout remains disabled until the shared payment integration is implemented and verified."}});
  }
  if(req.method!=="PATCH")return fail(405,"METHOD_NOT_ALLOWED","This method is not supported.");
  const b=readBody(req);if(!b||!["paystack","mpesa_till"].includes(b.selectedProvider)||!isText(b.reason)||b.reason.trim().length<3||b.reason.trim().length>500)return fail(400,"INVALID_PAYMENT_SETTINGS","Choose a provider and provide an audit reason of 3 to 500 characters.");
  const client=await pool.connect();let began=false;
  try{
   await client.query("begin");began=true;
   const old=await client.query("select * from billing_private.payment_provider_settings where provider_key='mpesa_till' for update");
   const current=old.rows[0];if(!current)throw Object.assign(new Error("M-Pesa settings are not initialized."),{status:500,code:"PAYMENT_SETTINGS_MISSING"});
   const prior=await client.query("select preference_value from billing_private.payment_preferences where preference_key='selected_provider' for update");
   const previousSelectedProvider=prior.rows[0]?.preference_value||"paystack";
   let configuration=current.configuration||{};
   if(b.mpesaTill!==undefined){
    if(!isObject(b.mpesaTill))throw Object.assign(new Error("M-Pesa Till settings are invalid."),{status:400,code:"INVALID_TILL_SETTINGS"});
    const tillNumber=String(b.mpesaTill.tillNumber||"").trim(),accountName=String(b.mpesaTill.accountName||"").trim();
    const tillType=b.mpesaTill.tillType==="paybill"?"paybill":"buy_goods",paybillAccount=String(b.mpesaTill.paybillAccount||"").trim();
    if(tillNumber&&!/^[0-9]{5,10}$/.test(tillNumber))throw Object.assign(new Error("Till or Paybill number must contain 5 to 10 digits."),{status:400,code:"INVALID_TILL_NUMBER"});
    if(accountName.length>100||paybillAccount.length>50)throw Object.assign(new Error("M-Pesa account details are too long."),{status:400,code:"INVALID_TILL_SETTINGS"});
    configuration={tillNumber:tillNumber||null,accountName:accountName||null,tillType,paybillAccount:paybillAccount||null};
   }
   const wantsEnable=b.mpesaTill?.enabled===true,complete=!!configuration.tillNumber&&!!configuration.accountName&&(configuration.tillType!=="paybill"||!!configuration.paybillAccount);
   if(wantsEnable&&!complete)throw Object.assign(new Error("Enter the Till/Paybill number and account name before activating M-Pesa."),{status:409,code:"TILL_DETAILS_REQUIRED"});
   await client.query("update billing_private.payment_provider_settings set configuration=$2::jsonb,enabled=$3,updated_by_account_id=$4,updated_at=now(),version=version+1 where provider_key='mpesa_till'",[JSON.stringify(configuration),wantsEnable&&complete,actor]);
   await client.query("update billing_private.payment_preferences set preference_value=$1,updated_by_account_id=$2,updated_at=now() where preference_key='selected_provider'",[b.selectedProvider,actor]);
   await client.query("insert into billing_private.service_pricing_audit(service_key,actor_account_id,before_state,after_state,reason) values('payment.provider.settings',$1,$2::jsonb,$3::jsonb,$4)",[actor,JSON.stringify({selectedProvider:previousSelectedProvider,mpesa:current}),JSON.stringify({selectedProvider:b.selectedProvider,mpesa:{enabled:wantsEnable&&complete,configuration}}),b.reason.trim()]);
   await client.query("commit");began=false;
   return send(200,{data:{selectedProvider:b.selectedProvider,mpesaTill:{enabled:wantsEnable&&complete,configuration},checkoutEnabled:false},message:"Payment provider settings saved. M-Pesa remains inactive unless its details are complete and activation is explicitly selected. Checkout is not yet live."});
  }catch(e){if(began)await client.query("rollback").catch(()=>{});return fail(e.status||500,e.code||"PAYMENT_SETTINGS_FAILED",e.status?e.message:"Payment settings could not be saved.");}
  finally{client.release();}
 };
}
