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
     updated=await client.query("update commerce.products set status='published',updated_at=now() where product_id=$1 and status='review' returning product_id as id,status,name,slug,tenant_id as \"tenantId\"",[id]);
    }
    const after=updated.rows[0];if(!after)fail("PUBLICATION_CONFLICT","The catalogue item changed during review.",409);
    await client.query("insert into commerce.catalogue_moderation_audit(audit_id,actor_account_id,target_type,target_id,action,reason,before_state,after_state) values($1,$2,$3,$4,'published',$5,$6::jsonb,$7::jsonb)",[idFactory(),actor,kind==="storefronts"?"storefront":"product",id,input.reason.trim(),JSON.stringify(before),JSON.stringify(after)]);
    await client.query("commit");began=false;return reply(200,{data:{item:after}});
   }catch(error){if(began){try{await client.query("rollback");}catch{}}throw error;}finally{client.release();}
  }catch(error){const status=error.status||(error.code==="23505"?409:500);return reply(status,{error:{code:error.code||"CATALOGUE_MODERATION_FAILED",message:status===500?"Catalogue moderation failed.":error.message,requestId:request.requestId}});}
 };
}
