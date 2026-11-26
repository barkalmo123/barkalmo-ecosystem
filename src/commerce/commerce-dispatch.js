import { CheckoutError, createCheckoutService } from "./checkout.js";
import { createCheckoutDispatch } from "./checkout-http.js";
import { createPostgresCheckoutRepository } from "./postgres-checkout-repository.js";

const HEADERS=Object.freeze({"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:HEADERS});
async function quoteMerchantShipping({client,tenantId,address,deliveryMethod,subtotalMinor,currency}){
 if(deliveryMethod==="collection"){
  const q=await client.query("select 1 from commerce.shipping_profiles where tenant_id=$1 and status='active' and allow_collection=true limit 1",[tenantId]);
  if(!q.rows[0])throw new CheckoutError("COLLECTION_NOT_CONFIGURED","This merchant has not enabled customer collection.",409);
  return {amountMinor:0,currency};
 }
 const q=await client.query("select z.rate_minor,z.free_shipping_threshold_minor from commerce.shipping_zones z join commerce.shipping_profiles p on p.tenant_id=z.tenant_id and p.shipping_profile_id=z.shipping_profile_id where z.tenant_id=$1 and p.status='active' and z.currency=$2 and z.countries @> array[$3]::text[] order by z.zone_name asc limit 1",[tenantId,currency,address.countryCode]);
 const zone=q.rows[0];if(!zone)throw new CheckoutError("SHIPPING_POLICY_NOT_CONFIGURED","This merchant has not configured delivery to your country.",409);
 const free=zone.free_shipping_threshold_minor!==null&&Number(subtotalMinor)>=Number(zone.free_shipping_threshold_minor);
 return {amountMinor:free?0:Number(zone.rate_minor),currency};
}
async function calculateMerchantTax({client,tenantId,address,subtotalMinor,shippingMinor,currency}){
 const q=await client.query("select tax_registration_status,rate_basis_points,apply_to_shipping,tax_name from commerce.merchant_tax_policies where tenant_id=$1 and country_code=$2 and currency=$3 and status='active' and effective_from<=now() order by effective_from desc limit 1",[tenantId,address.countryCode,currency]);
 const policy=q.rows[0];if(!policy)throw new CheckoutError("TAX_POLICY_NOT_CONFIGURED","This merchant has not configured its tax status for your country.",409);
 const rate=Number(policy.rate_basis_points);const taxable=Number(subtotalMinor)+(policy.apply_to_shipping?Number(shippingMinor):0);
 const amountMinor=policy.tax_registration_status==="not_registered"?0:Math.round(taxable*rate/10000);
 return {amountMinor,currency,taxName:policy.tax_name};
}


/**
 * Commerce API backed by the central Ecosystem database.
 * Public marketplace responses expose published storefront/product fields only.
 * Checkout uses the transactional commerce repository and fails closed while
 * merchant shipping/tax policies are absent. Payment collection is not started here.
 */
export function createCommerceDispatcher({pool,env=process.env}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function")throw new TypeError("The central Ecosystem PostgreSQL pool is required.");
 const checkoutRepository=createPostgresCheckoutRepository({pool,quoteShipping:quoteMerchantShipping,calculateTax:calculateMerchantTax});
 const checkoutService=createCheckoutService({repository:checkoutRepository});
 const checkoutDispatch=createCheckoutDispatch({checkoutService,repository:checkoutRepository});
 return async function dispatch(route,request){
  if(route.productId!=="business-eshops")return reply(404,{error:{code:"PRODUCT_ROUTE_NOT_FOUND",requestId:request.requestId}});
  if(route.id==="checkout-order-create"||route.id==="checkout-order-read")return checkoutDispatch(route,request);
  if(request.method!=="GET")return reply(405,{error:{code:"METHOD_NOT_ALLOWED",requestId:request.requestId}});
  try{
   if(route.id==="marketplace-storefront-list"&&request.pathname==="/v1/marketplace/storefronts"){
    const params=new URLSearchParams(request.search||"");
    const query=(params.get("q")||"").trim().slice(0,100);
    const category=(params.get("category")||"").trim().slice(0,80);
    const limit=Math.min(50,Math.max(1,Number.parseInt(params.get("limit")||"24",10)||24));
    const {rows}=await pool.query(`
      select s.storefront_id as "storefrontId",s.slug,s.name,s.subdomain,s.seo,
             t.trading_name as "merchantName",t.country_code as "countryCode",t.default_currency as currency,
             count(distinct p.product_id)::int as "productCount"
        from commerce.storefronts s
        join commerce.merchant_tenants t on t.tenant_id=s.tenant_id
        left join commerce.products p on p.tenant_id=s.tenant_id and p.storefront_id=s.storefront_id and p.status='published'
       where s.status='published' and t.status='active'
         and ($1='' or s.name ilike '%'||$1||'%' or coalesce(t.trading_name,'') ilike '%'||$1||'%')
         and ($2='' or exists(select 1 from commerce.products cp join commerce.product_categories c on c.tenant_id=cp.tenant_id and c.category_id=cp.category_id where cp.tenant_id=s.tenant_id and cp.storefront_id=s.storefront_id and cp.status='published' and c.status='active' and c.name ilike $2))
       group by s.storefront_id,t.tenant_id
       order by s.name asc limit $3`,[query,category,limit]);
    return reply(200,{data:{items:rows}});
   }
   if(route.id==="marketplace-storefront-list"&&request.pathname!=="/v1/marketplace/storefronts"){
    const match=/^\/v1\/marketplace\/storefronts\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(request.pathname);
    if(!match)return reply(404,{error:{code:"STOREFRONT_NOT_FOUND",requestId:request.requestId}});
    const {rows}=await pool.query(`
      select s.storefront_id as "storefrontId",s.slug,s.name,s.subdomain,s.seo,
             t.trading_name as "merchantName",t.country_code as "countryCode",t.default_currency as currency
        from commerce.storefronts s join commerce.merchant_tenants t on t.tenant_id=s.tenant_id
       where s.slug=$1 and s.status='published' and t.status='active' limit 1`,[match[1]]);
    const store=rows[0];if(!store)return reply(404,{error:{code:"STOREFRONT_NOT_FOUND",requestId:request.requestId}});
    const products=await pool.query(`
      select p.product_id as "productId",p.slug,p.name,p.description,p.sku,
             p.currency,p.base_price_minor as "priceMinor",p.image_url as "imageUrl",p.seo,v.variant_id as "variantId",coalesce(v.track_inventory,false) as "trackInventory",coalesce(v.quantity_on_hand,0)::bigint as "stockOnHand"
        from commerce.products p left join lateral (select pv.variant_id,pv.track_inventory,b.quantity_on_hand from commerce.product_variants pv left join commerce.variant_stock_balances b on b.tenant_id=pv.tenant_id and b.variant_id=pv.variant_id where pv.tenant_id=p.tenant_id and pv.product_id=p.product_id and pv.status='active' order by pv.created_at asc limit 1) v on true
       where p.tenant_id=(select tenant_id from commerce.storefronts where storefront_id=$1)
         and p.storefront_id=$1 and p.status='published'
       order by p.name asc limit 100`,[store.storefrontId]);
    return reply(200,{data:{storefront:store,products:products.rows}});
   }
   if(route.id==="marketplace-product-list"&&request.pathname==="/v1/marketplace/products"){
    const params=new URLSearchParams(request.search||"");
    const query=(params.get("q")||"").trim().slice(0,100);
    const limit=Math.min(100,Math.max(1,Number.parseInt(params.get("limit")||"40",10)||40));
    const {rows}=await pool.query(`
      select p.product_id as "productId",p.slug,p.name,p.description,p.currency,
             p.base_price_minor as "priceMinor",p.image_url as "imageUrl",s.slug as "storefrontSlug",s.name as "storefrontName",v.variant_id as "variantId",coalesce(v.track_inventory,false) as "trackInventory",coalesce(v.quantity_on_hand,0)::bigint as "stockOnHand"
        from commerce.products p join commerce.storefronts s on s.tenant_id=p.tenant_id and s.storefront_id=p.storefront_id left join lateral (select pv.variant_id,pv.track_inventory,b.quantity_on_hand from commerce.product_variants pv left join commerce.variant_stock_balances b on b.tenant_id=pv.tenant_id and b.variant_id=pv.variant_id where pv.tenant_id=p.tenant_id and pv.product_id=p.product_id and pv.status='active' order by pv.created_at asc limit 1) v on true
        join commerce.merchant_tenants t on t.tenant_id=p.tenant_id
       where p.status='published' and s.status='published' and t.status='active'
         and ($1='' or p.name ilike '%'||$1||'%' or p.description ilike '%'||$1||'%')
       order by p.updated_at desc limit $2`,[query,limit]);
    return reply(200,{data:{items:rows}});
   }
   return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  }catch(error){
   const code=typeof error?.code==="string"?error.code:"COMMERCE_UNAVAILABLE";
   return reply(code==="42P01"||code==="3F000"?503:500,{error:{code:code==="42P01"||code==="3F000"?"COMMERCE_SCHEMA_UNAVAILABLE":code,message:"The marketplace is temporarily unavailable.",requestId:request.requestId}});
  }
 };
}
