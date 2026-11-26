import {randomUUID} from "node:crypto";
const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:H});
const fail=(code,message,status=400)=>{throw Object.assign(new Error(message),{code,status});};
const parse=bytes=>{if(!(bytes instanceof Uint8Array))fail("INVALID_JSON","A JSON body is required.");try{const v=JSON.parse(new TextDecoder().decode(bytes));if(!v||typeof v!=="object"||Array.isArray(v))throw 0;return v;}catch{fail("INVALID_JSON","The body must be a JSON object.");}};
const text=(v,label,max=160)=>{if(typeof v!=="string"||!v.trim()||v.trim().length>max)fail("INVALID_INPUT",label+" is required.");return v.trim();};
export function createMerchantFulfilmentDispatch({pool,idFactory=randomUUID}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function")throw new TypeError("A PostgreSQL pool is required.");
 const access="(t.owner_account_id=$2 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$2 and m.status='active' and m.role in ('owner','administrator','store-manager')))";
 return async function dispatch(route,request){
  if(route.id!=="merchant-fulfilment-settings"||route.productId!=="business-eshops")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  const actor=request.identity?.subject;if(!actor)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  try{
   if(request.method==="GET"&&request.pathname==="/v1/merchant/fulfilment-policies"){
    const params=new URLSearchParams(request.search||""),tenantId=text(params.get("tenantId"),"Business");
    const t=await pool.query("select tenant_id from commerce.merchant_tenants t where t.tenant_id=$1 and "+access,[tenantId,actor]);if(!t.rows[0])fail("MERCHANT_ACCESS_DENIED","You do not manage this merchant business.",403);
    const [profiles,zones,taxes]=await Promise.all([
     pool.query("select shipping_profile_id as \"shippingProfileId\",name,status,allow_collection as \"allowCollection\" from commerce.shipping_profiles where tenant_id=$1 order by created_at desc",[tenantId]),
     pool.query("select shipping_zone_id as \"shippingZoneId\",shipping_profile_id as \"shippingProfileId\",zone_name as \"zoneName\",countries,rate_minor as \"rateMinor\",currency,free_shipping_threshold_minor as \"freeShippingThresholdMinor\" from commerce.shipping_zones where tenant_id=$1 order by zone_name",[tenantId]),
     pool.query("select tax_policy_id as \"taxPolicyId\",country_code as \"countryCode\",currency,tax_registration_status as \"taxRegistrationStatus\",tax_name as \"taxName\",rate_basis_points as \"rateBasisPoints\",apply_to_shipping as \"applyToShipping\",status from commerce.merchant_tax_policies where tenant_id=$1 and status='active' order by country_code,currency",[tenantId])
    ]);
    return reply(200,{data:{shippingProfiles:profiles.rows,shippingZones:zones.rows,taxPolicies:taxes.rows}});
   }
   if(request.method==="POST"&&request.pathname==="/v1/merchant/fulfilment-policies/shipping-zones"){
    const v=parse(request.body),tenantId=text(v.tenantId,"Business"),zoneName=text(v.zoneName,"Shipping zone",120),currency=text(v.currency,"Currency",3).toUpperCase();
    if(typeof v.reason!=="string"||v.reason.trim().length<12||v.reason.trim().length>500)fail("CHANGE_REASON_REQUIRED","A shipping policy reason of 12 to 500 characters is required.");
    const countries=Array.isArray(v.countries)?[...new Set(v.countries.map(x=>String(x).toUpperCase()))]:[];
    if(!countries.length||countries.some(x=>!/^[A-Z]{2}$/.test(x)))fail("INVALID_COUNTRIES","Select at least one valid two-letter country code.");
    if(!/^[A-Z]{3}$/.test(currency))fail("INVALID_CURRENCY","Use a three-letter currency code.");
    if(!Number.isSafeInteger(v.rateMinor)||v.rateMinor<0)fail("INVALID_SHIPPING_RATE","Shipping rate must be a non-negative amount in minor currency units.");
    const threshold=v.freeShippingThresholdMinor===null||v.freeShippingThresholdMinor===undefined?null:v.freeShippingThresholdMinor;
    if(threshold!==null&&(!Number.isSafeInteger(threshold)||threshold<0))fail("INVALID_FREE_SHIPPING_THRESHOLD","Free shipping threshold must be a non-negative minor-unit amount.");
    const client=await pool.connect();let began=false;
    try{
     await client.query("begin");began=true;
     const tenant=await client.query("select t.tenant_id,t.default_currency from commerce.merchant_tenants t where t.tenant_id=$1 and "+access,[tenantId,actor]);
     if(!tenant.rows[0])fail("MERCHANT_ACCESS_DENIED","You do not manage this merchant business.",403);
     if(tenant.rows[0].default_currency!==currency)fail("CURRENCY_MISMATCH","Shipping currency must match the merchant storefront currency.");
     let profile=await client.query("select shipping_profile_id from commerce.shipping_profiles where tenant_id=$1 and status='active' order by created_at desc limit 1 for update",[tenantId]);
     let profileId=profile.rows[0]?.shipping_profile_id;
     if(!profileId){profileId=idFactory();await client.query("insert into commerce.shipping_profiles(shipping_profile_id,tenant_id,name,status,allow_collection) values($1,$2,'Default shipping','active',$3)",[profileId,tenantId,v.allowCollection===true]);}
     else await client.query("update commerce.shipping_profiles set allow_collection=$2 where tenant_id=$1 and shipping_profile_id=$3",[tenantId,v.allowCollection===true,profileId]);
     const overlap=await client.query("select shipping_zone_id from commerce.shipping_zones where tenant_id=$1 and currency=$2 and countries && $3::text[] limit 1",[tenantId,currency,countries]);
     if(overlap.rows[0])fail("SHIPPING_ZONE_OVERLAP","One or more countries already belong to a shipping zone for this merchant and currency.",409);
     const q=await client.query("insert into commerce.shipping_zones(shipping_zone_id,tenant_id,shipping_profile_id,zone_name,countries,rate_minor,currency,free_shipping_threshold_minor) values($1,$2,$3,$4,$5::text[],$6,$7,$8) returning shipping_zone_id as \"shippingZoneId\",zone_name as \"zoneName\",countries,rate_minor as \"rateMinor\",currency,free_shipping_threshold_minor as \"freeShippingThresholdMinor\"",
      [idFactory(),tenantId,profileId,zoneName,countries,v.rateMinor,currency,threshold]);
     await client.query("insert into commerce.merchant_audit_events(audit_id,tenant_id,actor_account_id,action,reason,metadata) values($1,$2,$3,'shipping-zone-configured',$4,$5::jsonb)",[idFactory(),tenantId,actor,text(v.reason,"Change reason",500),JSON.stringify({zoneName,countries,rateMinor:v.rateMinor,currency,freeShippingThresholdMinor:threshold})]);
     await client.query("commit");began=false;return reply(201,{data:{shippingZone:q.rows[0],shippingProfileId:profileId}});
    }catch(error){if(began){try{await client.query("rollback");}catch{}}throw error;}finally{client.release();}
   }
   if(request.method==="POST"&&request.pathname==="/v1/merchant/fulfilment-policies/tax"){
    const v=parse(request.body),tenantId=text(v.tenantId,"Business"),countryCode=text(v.countryCode,"Country",2).toUpperCase(),currency=text(v.currency,"Currency",3).toUpperCase();
    if(typeof v.reason!=="string"||v.reason.trim().length<12||v.reason.trim().length>500)fail("CHANGE_REASON_REQUIRED","A tax policy reason of 12 to 500 characters is required.");
    if(!/^[A-Z]{2}$/.test(countryCode)||!/^[A-Z]{3}$/.test(currency))fail("INVALID_TAX_SCOPE","Select a valid country and currency.");
    if(typeof v.taxRegistered!=="boolean")fail("TAX_STATUS_REQUIRED","Confirm whether the business is registered to collect this tax.");
    const taxName=text(v.taxName||"VAT","Tax name",60),ratePercent=Number(v.ratePercent);
    if(!Number.isFinite(ratePercent)||ratePercent<0||ratePercent>30)fail("INVALID_TAX_RATE","Tax rate must be between 0 and 30 percent.");
    const rateBasisPoints=Math.round(ratePercent*100);
    if(!v.taxRegistered&&rateBasisPoints!==0)fail("TAX_RATE_CONFLICT","A business marked not registered must use a 0% tax rate.");
    if(v.taxRegistered&&rateBasisPoints===0)fail("TAX_RATE_REQUIRED","Enter the applicable tax rate for the registered business.");
    const client=await pool.connect();let began=false;
    try{
     await client.query("begin");began=true;
     const q=await client.query("insert into commerce.merchant_tax_policies(tax_policy_id,tenant_id,country_code,currency,tax_registration_status,tax_name,rate_basis_points,apply_to_shipping,status,created_by_account_id,updated_by_account_id) select $1,t.tenant_id,$3,$4,$5,$6,$7,$8,'active',$2,$2 from commerce.merchant_tenants t where t.tenant_id=$9 and "+access+" on conflict(tenant_id,country_code,currency) where status='active' do update set tax_registration_status=excluded.tax_registration_status,tax_name=excluded.tax_name,rate_basis_points=excluded.rate_basis_points,apply_to_shipping=excluded.apply_to_shipping,updated_by_account_id=excluded.updated_by_account_id,updated_at=now() returning tax_policy_id as \"taxPolicyId\",country_code as \"countryCode\",currency,tax_registration_status as \"taxRegistrationStatus\",tax_name as \"taxName\",rate_basis_points as \"rateBasisPoints\",apply_to_shipping as \"applyToShipping\",status",
      [idFactory(),actor,countryCode,currency,v.taxRegistered?"registered":"not_registered",taxName,rateBasisPoints,v.applyToShipping===true,tenantId]);
     if(!q.rows[0])fail("MERCHANT_ACCESS_DENIED","You do not manage this merchant business.",403);
     await client.query("insert into commerce.merchant_audit_events(audit_id,tenant_id,actor_account_id,action,reason,metadata) values($1,$2,$3,'tax-policy-configured',$4,$5::jsonb)",[idFactory(),tenantId,actor,text(v.reason,"Change reason",500),JSON.stringify({countryCode,currency,taxRegistrationStatus:v.taxRegistered?"registered":"not_registered",taxName,rateBasisPoints,applyToShipping:v.applyToShipping===true})]);
     await client.query("commit");began=false;return reply(200,{data:{taxPolicy:q.rows[0]}});
    }catch(error){if(began){try{await client.query("rollback");}catch{}}throw error;}finally{client.release();}
   }
   return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  }catch(error){const status=error.status||(error.code==="23505"?409:500);return reply(status,{error:{code:error.code||"MERCHANT_FULFILMENT_POLICY_FAILED",message:status===500?"Merchant fulfilment policy could not be saved.":error.message,requestId:request.requestId}});}
 };
}
