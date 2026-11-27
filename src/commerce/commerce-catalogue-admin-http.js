import {randomUUID,createHash} from "node:crypto";
const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:H});
const fail=(code,message,status=400)=>{throw Object.assign(new Error(message),{code,status});};
function parse(bytes){if(!(bytes instanceof Uint8Array))fail("INVALID_JSON","A JSON body is required.");try{const v=JSON.parse(new TextDecoder().decode(bytes));if(!v||typeof v!=="object"||Array.isArray(v))throw 0;return v;}catch{fail("INVALID_JSON","The body must be a JSON object.");}}
export function createCommerceCatalogueAdminDispatch({pool,idFactory=randomUUID}={}){
 if(!pool||typeof pool.connect!=="function")throw new TypeError("A PostgreSQL pool is required.");
 return async function dispatch(route,request){
  if(route.id!=="commerce-admin-catalogue"||route.productId!=="admin")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  const actor=request.identity?.subject;if(!actor)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  try{
   if(request.method==="GET"&&request.pathname==="/v1/admin/commerce/payment-accounts"){
    const q=await pool.query("select a.payment_account_id as \"paymentAccountId\",a.tenant_id as \"tenantId\",a.method,a.display_name as \"displayName\",a.shortcode,a.account_reference as \"accountReference\",a.environment,a.transaction_type as \"transactionType\",a.status,a.enabled,t.trading_name as \"merchantName\",t.country_code as \"countryCode\" from commerce.merchant_payment_accounts a join commerce.merchant_tenants t on t.tenant_id=a.tenant_id where a.status in ('configured','verification_pending') order by a.created_at asc limit 100");
    return reply(200,{data:{paymentAccounts:q.rows}});
   }
   const verifyPayment=/^\/v1\/admin\/commerce\/payment-accounts\/([a-zA-Z0-9._:-]{3,128})\/verify$/.exec(request.pathname);
   if(request.method==="POST"&&verifyPayment){
    const input=parse(request.body),reason=typeof input.reason==="string"?input.reason.trim():"",evidence=typeof input.evidenceReference==="string"?input.evidenceReference.trim():"";
    if(reason.length<12||reason.length>500)fail("CHANGE_REASON_REQUIRED","A verification reason of 12 to 500 characters is required.");
    if(evidence.length<5||evidence.length>180)fail("PROVIDER_EVIDENCE_REQUIRED","Record a provider evidence reference or verification case number.");
    const client=await pool.connect();let began=false;
    try{
     await client.query("begin");began=true;
     const updated=await client.query("update commerce.merchant_payment_accounts set status='verified',enabled=true,verified_at=now(),updated_by_account_id=$2,updated_at=now() where payment_account_id=$1 and status in ('configured','verification_pending') returning payment_account_id as \"paymentAccountId\",tenant_id as \"tenantId\",method,shortcode,status,enabled,verified_at as \"verifiedAt\"",[verifyPayment[1],actor]);
     if(!updated.rows[0])fail("PAYMENT_ACCOUNT_NOT_VERIFIABLE","Payment account is not awaiting verification.",409);
     await client.query("insert into commerce.merchant_audit_events(audit_id,tenant_id,actor_account_id,action,reason,metadata) values($1,$2,$3,'payment-account-verified',$4,$5::jsonb)",[idFactory(),updated.rows[0].tenantId,actor,reason,JSON.stringify({paymentAccountId:updated.rows[0].paymentAccountId,evidenceReference:evidence,method:updated.rows[0].method,shortcode:updated.rows[0].shortcode})]);
     await client.query("commit");began=false;return reply(200,{data:{paymentAccount:updated.rows[0]}});
    }catch(error){if(began){try{await client.query("rollback");}catch{}}throw error;}finally{client.release();}
   }
   if(request.method==="GET"&&request.pathname==="/v1/admin/commerce/merchant-applications"){
    const q=await pool.query("select application_id as \"applicationId\",business_name as \"businessName\",business_type as \"businessType\",country_code as \"countryCode\",contact_email as \"contactEmail\",contact_phone as \"contactPhone\",business_description as description,status,submitted_at as \"submittedAt\" from commerce.merchant_applications where status in ('submitted','under-review') order by submitted_at asc limit 100");
    return reply(200,{data:{applications:q.rows}});
   }
   const approve=/^\/v1\/admin\/commerce\/merchant-applications\/([a-zA-Z0-9._:-]{3,128})\/approve$/.exec(request.pathname);
   if(request.method==="POST"&&approve){
    const input=parse(request.body);if(typeof input.reason!=="string"||input.reason.trim().length<12||input.reason.trim().length>500)fail("CHANGE_REASON_REQUIRED","An approval reason of 12 to 500 characters is required.");
    const client=await pool.connect();let began=false;
    try{
     await client.query("begin");began=true;
     const q=await client.query("select * from commerce.merchant_applications where application_id=$1 for update",[approve[1]]);
     const app=q.rows[0];if(!app||!["submitted","under-review"].includes(app.status))fail("APPLICATION_NOT_APPROVABLE","Application is not awaiting approval.",409);
     const storePlan=await client.query("select pricing_mode,amount,currency,active from billing_private.service_pricing where service_key='eshop.store-plan' limit 1");
     const plan=storePlan.rows[0];
     if(!plan||!plan.active||plan.pricing_mode==="unset")fail("STORE_PLAN_NOT_CONFIGURED","The administrator must configure the merchant store plan before approving new shops.",409);
     if(plan.pricing_mode!=="free")fail(plan.pricing_mode==="fixed"?"STORE_PLAN_PAYMENT_REQUIRED":"STORE_PLAN_QUOTE_REQUIRED",plan.pricing_mode==="fixed"?"The merchant store plan has a fee, but merchant billing checkout is not connected yet. No charge has been made.":"The merchant store plan requires an administrator quote or billing rule before approval.",plan.pricing_mode==="fixed"?402:409);
     const base=app.business_name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,18)||"shop";
     const account=await client.query("select email from identity_private.accounts where id=$1 limit 1",[app.applicant_account_id]);
     const emailHandle=String(account.rows[0]?.email||"").split("@")[0].toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"").slice(0,18);
     const suffix=app.application_id.toLowerCase().replace(/[^a-z0-9]/g,"").slice(-5).padStart(5,"0");
     const reserved=new Set(["www","api","ecosystem","code","admin","mail","cdn","assets","static","docs","support"]);
     const candidate=app.preferred_subdomain||emailHandle||base;
     const requested=reserved.has(candidate)?(base&&!reserved.has(base)?base:"shop-"+suffix):candidate;
     const taken=await client.query("select 1 from commerce.storefronts where lower(subdomain)=lower($1) limit 1",[requested]);
     const subdomain=taken.rows.length?requested+"-"+suffix:requested,tenantId=idFactory(),storefrontId=idFactory();
     const currency=({KE:"KES",UG:"UGX",TZ:"TZS",RW:"RWF",US:"USD",GB:"GBP",NG:"NGN",ZA:"ZAR"})[String(app.country_code).trim()]||"KES";
     await client.query("insert into commerce.merchant_tenants(tenant_id,application_id,owner_account_id,legal_business_name,trading_name,country_code,default_currency,status) values($1,$2,$3,$4,$4,$5,$6,'active')",[tenantId,app.application_id,app.applicant_account_id,app.legal_business_name||app.business_name,app.country_code,app.preferred_currency||currency]);
     const storefront=await client.query("insert into commerce.storefronts(storefront_id,tenant_id,slug,name,subdomain,status,seo) values($1,$2,$3,$4,$3,'draft','{}'::jsonb) returning storefront_id as \"storefrontId\",slug,name,subdomain,status",[storefrontId,tenantId,subdomain,app.business_name]);
     await client.query("insert into commerce.merchant_memberships(membership_id,tenant_id,account_id,role,status,permissions) values($1,$2,$3,'owner','active','[]'::jsonb)",[idFactory(),tenantId,app.applicant_account_id]);
     await client.query("insert into access_private.role_assignments(account_id,role_id,assigned_by,reason_hash) select $1,r.id,$2,$3 from access_private.roles r where r.role_key='merchant' and not exists(select 1 from access_private.role_assignments a where a.account_id=$1 and a.role_id=r.id and a.revoked_at is null)",[app.applicant_account_id,actor,createHash("sha256").update(input.reason.trim()).digest("hex")]);
     await client.query("update commerce.merchant_applications set status='approved',reviewer_account_id=$2,review_note=$3,reviewed_at=now(),updated_at=now() where application_id=$1",[app.application_id,actor,input.reason.trim()]);
     await client.query("commit");began=false;
     return reply(201,{data:{tenantId,storefront:storefront.rows[0],publicUrl:"https://"+subdomain+".barkalmo.co.ke",paymentProcessingEnabled:false}});
    }catch(error){if(began){try{await client.query("rollback");}catch{}}throw error;}finally{client.release();}
   }
   if(request.method==="GET"&&request.pathname==="/v1/admin/commerce/review-queue"){
    const [stores,products]=await Promise.all([
     pool.query(`select s.storefront_id as "id",s.name,s.slug,s.status,t.trading_name as "merchantName",t.tenant_id as "tenantId",s.created_at as "submittedAt" from commerce.storefronts s join commerce.merchant_tenants t on t.tenant_id=s.tenant_id where s.status='review' and t.status='active' order by s.created_at asc limit 100`),
     pool.query(`select p.product_id as "id",p.name,p.slug,p.status,p.currency,p.base_price_minor as "priceMinor",s.name as "storefrontName",t.trading_name as "merchantName",p.tenant_id as "tenantId",p.updated_at as "submittedAt" from commerce.products p join commerce.storefronts s on s.storefront_id=p.storefront_id and s.tenant_id=p.tenant_id join commerce.merchant_tenants t on t.tenant_id=p.tenant_id where p.status='review' and s.status='published' and t.status='active' order by p.updated_at asc limit 200`)
    ]);
    return reply(200,{data:{storefronts:stores.rows,products:products.rows}});
   }
   const match=/^\/v1\/admin\/commerce\/(storefronts|products)\/([a-zA-Z0-9._:-]{3,128})\/publish$/.exec(request.pathname);
   if(request.method!=="POST"||!match)return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
   const input=parse(request.body);if(typeof input.reason!=="string"||input.reason.trim().length<12||input.reason.trim().length>500)fail("CHANGE_REASON_REQUIRED","A publication reason of 12 to 500 characters is required.");
   const [kind,id]=match.slice(1),client=await pool.connect();let began=false;
   try{
    await client.query("begin");began=true;let before,updated;
    if(kind==="storefronts"){
     const prior=await client.query(`select s.storefront_id as id,s.status,s.name,s.slug,s.tenant_id as "tenantId" from commerce.storefronts s join commerce.merchant_tenants t on t.tenant_id=s.tenant_id where s.storefront_id=$1 and t.status='active' for update of s`,[id]);
     before=prior.rows[0];if(!before||before.status!=="review")fail("STOREFRONT_NOT_IN_REVIEW","Only an active merchant storefront in review can be published.",409);
     updated=await client.query("update commerce.storefronts set status='published',updated_at=now() where storefront_id=$1 and status='review' returning storefront_id as id,status,name,slug,tenant_id as \"tenantId\"",[id]);
    }else{
     const prior=await client.query(`select p.product_id as id,p.status,p.name,p.slug,p.tenant_id as "tenantId",p.storefront_id as "storefrontId" from commerce.products p join commerce.storefronts s on s.storefront_id=p.storefront_id and s.tenant_id=p.tenant_id join commerce.merchant_tenants t on t.tenant_id=p.tenant_id where p.product_id=$1 and s.status='published' and t.status='active' for update of p`,[id]);
     before=prior.rows[0];if(!before||before.status!=="review")fail("PRODUCT_NOT_IN_REVIEW","Only a product in a published storefront can be published.",409);
     const listingPricing=await client.query("select pricing_mode,amount,currency,active from billing_private.service_pricing where service_key='eshop.listing-fee' limit 1");
     const listingPlan=listingPricing.rows[0];
     if(!listingPlan||!listingPlan.active||listingPlan.pricing_mode==="unset")fail("PRODUCT_LISTING_FEE_NOT_CONFIGURED","The administrator must configure the product listing fee before publishing products.",409);
     if(listingPlan.pricing_mode!=="free")fail(listingPlan.pricing_mode==="fixed"?"PRODUCT_LISTING_PAYMENT_REQUIRED":"PRODUCT_LISTING_QUOTE_REQUIRED",listingPlan.pricing_mode==="fixed"?"Product listing has a fee, but merchant billing checkout is not connected yet. No charge has been made.":"Product listing requires an administrator quote or billing rule before publication.",listingPlan.pricing_mode==="fixed"?402:409);
     updated=await client.query("update commerce.products set status='published',updated_at=now() where product_id=$1 and status='review' returning product_id as id,status,name,slug,tenant_id as \"tenantId\"",[id]);
    }
    const after=updated.rows[0];if(!after)fail("PUBLICATION_CONFLICT","The catalogue item changed during review.",409);
    await client.query("insert into commerce.catalogue_moderation_audit(audit_id,actor_account_id,target_type,target_id,action,reason,before_state,after_state) values($1,$2,$3,$4,'published',$5,$6::jsonb,$7::jsonb)",[idFactory(),actor,kind==="storefronts"?"storefront":"product",id,input.reason.trim(),JSON.stringify(before),JSON.stringify(after)]);
    await client.query("commit");began=false;return reply(200,{data:{item:after}});
   }catch(error){if(began){try{await client.query("rollback");}catch{}}throw error;}finally{client.release();}
  }catch(error){const status=error.status||(error.code==="23505"?409:500);return reply(status,{error:{code:error.code||"CATALOGUE_MODERATION_FAILED",message:status===500?"Catalogue moderation failed.":error.message,requestId:request.requestId}});}
 };
}
