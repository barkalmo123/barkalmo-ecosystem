import {randomUUID} from "node:crypto";
import { CheckoutError, createCheckoutService } from "./checkout.js";
import { createCheckoutDispatch } from "./checkout-http.js";
import { createPostgresCheckoutRepository } from "./postgres-checkout-repository.js";
import { createCustomerNotificationPreferencesDispatch } from "./customer-notification-preferences-http.js";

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

async function submitManualPayment({pool,request,orderId,idFactory=randomUUID}){
 const actor=request.identity?.subject;if(!actor)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
 let input;try{input=JSON.parse(new TextDecoder().decode(request.body));}catch{return reply(400,{error:{code:"INVALID_JSON",requestId:request.requestId}});}
 const accountId=typeof input.paymentAccountId==="string"?input.paymentAccountId.trim():"";
 const reference=typeof input.providerReference==="string"?input.providerReference.trim().toUpperCase():"";
 const note=typeof input.customerNote==="string"?input.customerNote.trim().slice(0,300):null;
 if(!accountId||!/^[A-Z0-9-]{6,30}$/.test(reference))return reply(400,{error:{code:"INVALID_PAYMENT_REFERENCE",message:"Enter the M-Pesa receipt code shown in your confirmation SMS.",requestId:request.requestId}});
 const client=await pool.connect();let began=false;
 try{
  await client.query("begin");began=true;
  const q=await client.query("select o.order_id,o.tenant_id,o.total_minor,o.currency,o.payment_status,a.payment_account_id,a.method from commerce.orders o join commerce.merchant_payment_accounts a on a.tenant_id=o.tenant_id and a.payment_account_id=$3 and a.status='verified' and a.enabled=true and a.method in ('till','paybill') where o.order_id=$1 and o.customer_account_id=$2 and not exists(select 1 from commerce.merchant_payment_attempts pa where pa.order_id=o.order_id and pa.status in ('initiating','pending')) and not exists(select 1 from commerce.manual_payment_submissions ms where ms.order_id=o.order_id and ms.status='pending') for update of o",[orderId,actor,accountId]);
  const row=q.rows[0];if(!row)throw Object.assign(new Error("This order or verified merchant payment account is unavailable."),{code:"PAYMENT_METHOD_UNAVAILABLE",status:404});
  if(!["unpaid","pending"].includes(row.payment_status))throw Object.assign(new Error("This order is not awaiting payment."),{code:"ORDER_NOT_PAYABLE",status:409});
  if(!Number.isSafeInteger(Number(input.amountMinor))||Number(input.amountMinor)!==Number(row.total_minor))throw Object.assign(new Error("Enter the exact order total shown by Barkalmo."),{code:"PAYMENT_AMOUNT_MISMATCH",status:400});
  const created=await client.query("insert into commerce.manual_payment_submissions(payment_submission_id,tenant_id,order_id,customer_account_id,payment_account_id,provider_reference,amount_minor,currency,customer_note) values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning payment_submission_id as \"submissionId\",status,submitted_at as \"submittedAt\"",[idFactory(),row.tenant_id,row.order_id,actor,accountId,reference,Number(row.total_minor),row.currency,note]);
  await client.query("update commerce.orders set payment_status='pending' where order_id=$1 and payment_status='unpaid'",[row.order_id]);
  await client.query("insert into commerce.merchant_audit_events(audit_id,tenant_id,actor_account_id,action,reason,metadata) values($1,$2,$3,'manual-payment-receipt-submitted','Customer submitted a payment reference',$4::jsonb)",[idFactory(),row.tenant_id,actor,JSON.stringify({orderId:row.order_id,submissionId:created.rows[0].submissionId,method:row.method})]);
  await client.query("commit");began=false;return reply(201,{data:{submission:created.rows[0],message:"Receipt submitted. The merchant must verify the payment before the order is marked paid."}});
 }catch(error){if(began){try{await client.query("rollback");}catch{}}return reply(error.status||(error.code==="23505"?409:500),{error:{code:error.code||"PAYMENT_SUBMISSION_FAILED",message:error.status?error.message:"The payment reference could not be submitted.",requestId:request.requestId}});}
 finally{client.release();}
}

export function createCommerceDispatcher({pool,env=process.env}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function")throw new TypeError("The central Ecosystem PostgreSQL pool is required.");
 const checkoutRepository=createPostgresCheckoutRepository({pool,quoteShipping:quoteMerchantShipping,calculateTax:calculateMerchantTax});
 const checkoutService=createCheckoutService({repository:checkoutRepository});
 const checkoutDispatch=createCheckoutDispatch({checkoutService,repository:checkoutRepository});
 const notificationPreferencesDispatch=createCustomerNotificationPreferencesDispatch({pool});
 return async function dispatch(route,request){
  if(route.productId!=="business-eshops")return reply(404,{error:{code:"PRODUCT_ROUTE_NOT_FOUND",requestId:request.requestId}});
  if(route.id==="checkout-order-create"&&request.method==="POST"){
   const manual=/^\/v1\/checkout\/orders\/([a-zA-Z0-9._:-]{3,128})\/manual-payment$/.exec(request.pathname);
   if(manual)return submitManualPayment({pool,request,orderId:manual[1]});
  }
  if(route.id==="checkout-order-read"&&request.method==="GET"){
   const methods=/^\/v1\/checkout\/orders\/([a-zA-Z0-9._:-]{3,128})\/payment-options$/.exec(request.pathname);
   if(methods){
    const q=await pool.query("select o.order_id as \"orderId\",o.tenant_id as \"tenantId\",o.total_minor as \"totalMinor\",o.currency from commerce.orders o where o.order_id=$1 and o.customer_account_id=$2 limit 1",[methods[1],request.identity?.subject]);
    if(!q.rows[0])return reply(404,{error:{code:"ORDER_NOT_FOUND",requestId:request.requestId}});
    const p=await pool.query("select payment_account_id as \"paymentAccountId\",method,display_name as \"displayName\",shortcode,account_reference as \"accountReference\",transaction_type as \"transactionType\" from commerce.merchant_payment_accounts where tenant_id=$1 and status='verified' and enabled=true order by method",[q.rows[0].tenantId]);
    return reply(200,{data:{order:q.rows[0],paymentMethods:p.rows}});
   }
  }
  if(route.id==="checkout-order-create"||route.id==="checkout-order-read")return checkoutDispatch(route,request);
  if(route.id==="public-product-reviews-api"&&request.method==="GET"){
   const params=new URLSearchParams(request.search||"");
   const tenantId=(params.get("tenantId")||"").trim(),productId=(params.get("productId")||"").trim();
   if(!tenantId||!productId)return reply(400,{error:{code:"PRODUCT_REQUIRED",message:"Provide tenantId and productId.",requestId:request.requestId}});
   try{
    const product=await pool.query(`select p.product_id as "productId",p.tenant_id as "tenantId",p.name as "productName",p.slug,s.slug as "storefrontSlug" from commerce.products p join commerce.storefronts s on s.tenant_id=p.tenant_id and s.storefront_id=p.storefront_id join commerce.merchant_tenants t on t.tenant_id=p.tenant_id where p.tenant_id=$1 and p.product_id=$2 and p.status='published' and s.status='published' and t.status='active' and t.marketplace_terms_accepted_at is not null and t.marketplace_terms_version='2026-11-27-v1' limit 1`,[tenantId,productId]);
    if(!product.rows[0])return reply(404,{error:{code:"PUBLISHED_PRODUCT_NOT_FOUND",requestId:request.requestId}});
    const [summary,reviews]=await Promise.all([
     pool.query(`select count(*)::int as "reviewCount",coalesce(round(avg(rating)::numeric,2),0)::numeric as "averageRating",count(*) filter(where rating=5)::int as "fiveStar",count(*) filter(where rating=4)::int as "fourStar",count(*) filter(where rating=3)::int as "threeStar",count(*) filter(where rating=2)::int as "twoStar",count(*) filter(where rating=1)::int as "oneStar" from commerce.product_reviews where tenant_id=$1 and product_id=$2 and status='published'`,[tenantId,productId]),
     pool.query(`select review_id as "reviewId",rating,title,body,merchant_response as "merchantResponse",merchant_responded_at as "merchantRespondedAt",created_at as "createdAt" from commerce.product_reviews where tenant_id=$1 and product_id=$2 and status='published' order by created_at desc limit 50`,[tenantId,productId])
    ]);
    return reply(200,{data:{product:product.rows[0],summary:summary.rows[0],reviews:reviews.rows}});
   }catch(error){return reply(500,{error:{code:error.code||"PUBLIC_REVIEWS_FAILED",message:"Product reviews could not be loaded.",requestId:request.requestId}});}
  }
  if(route.id==="merchant-product-reviews-api"){
   const actor=request.identity?.subject;if(!actor)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
   try{
    if(request.pathname==="/v1/merchant/reviews"&&request.method==="GET"){
     const status=(new URLSearchParams(request.search||"").get("status")||"pending").trim();
     if(!["pending","published","rejected","hidden","all"].includes(status))return reply(400,{error:{code:"INVALID_REVIEW_STATUS",requestId:request.requestId}});
     const q=await pool.query(`select r.review_id as "reviewId",r.tenant_id as "tenantId",r.product_id as "productId",p.name as "productName",r.customer_account_id as "customerAccountId",r.order_id as "orderId",r.rating,r.title,r.body,r.status,r.merchant_response as "merchantResponse",r.created_at as "createdAt" from commerce.product_reviews r join commerce.products p on p.tenant_id=r.tenant_id and p.product_id=r.product_id join commerce.merchant_tenants t on t.tenant_id=r.tenant_id where t.owner_account_id=$1 and ($2='all' or r.status=$2) order by r.created_at desc limit 200`,[actor,status]);
     return reply(200,{data:{items:q.rows}});
    }
    if(request.pathname==="/v1/merchant/reviews"&&request.method==="PATCH"){
     let input;try{input=JSON.parse(new TextDecoder().decode(request.body));}catch{return reply(400,{error:{code:"INVALID_JSON",requestId:request.requestId}});}
     const reviewId=String(input?.reviewId||"").trim(),status=String(input?.status||"").trim(),responseText=input?.merchantResponse==null?null:String(input.merchantResponse).trim().slice(0,2000);
     if(!reviewId||!["published","rejected","hidden"].includes(status))return reply(400,{error:{code:"INVALID_MODERATION",message:"Choose published, rejected or hidden and provide a review ID.",requestId:request.requestId}});
     const q=await pool.query(`update commerce.product_reviews r set status=$3,merchant_response=$4,merchant_responded_at=case when $4 is null or $4='' then r.merchant_responded_at else now() end,moderated_by=$1,moderated_at=now(),updated_at=now() from commerce.merchant_tenants t where t.tenant_id=r.tenant_id and t.owner_account_id=$1 and r.review_id=$2 returning r.review_id as "reviewId",r.tenant_id as "tenantId",r.product_id as "productId",r.status,r.merchant_response as "merchantResponse",r.moderated_at as "moderatedAt"`,[actor,reviewId,status,responseText]);
     if(!q.rows[0])return reply(404,{error:{code:"REVIEW_NOT_FOUND",requestId:request.requestId}});
     return reply(200,{data:{review:q.rows[0]}});
    }
    return reply(404,{error:{code:"MERCHANT_REVIEW_ROUTE_NOT_FOUND",requestId:request.requestId}});
   }catch(error){return reply(500,{error:{code:error.code||"MERCHANT_REVIEW_FAILED",message:"Merchant review moderation could not be completed.",requestId:request.requestId}});}
  }
  if(route.id==="customer-commerce-api"){
   const preferencesResponse=await notificationPreferencesDispatch(route,request);if(preferencesResponse)return preferencesResponse;
   const actor=request.identity?.subject;if(!actor)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
   try{
    if(request.pathname==="/v1/customer/notifications"&&request.method==="GET"){
     const q=await pool.query(`select n.notification_id as "notificationId",n.event_type as "eventType",n.title,n.body,n.order_id as "orderId",n.read_at as "readAt",n.created_at as "createdAt",s.name as "storefrontName"
      from commerce.customer_notifications n
      left join commerce.orders o on o.order_id=n.order_id
      left join commerce.storefronts s on s.tenant_id=o.tenant_id and s.storefront_id=o.storefront_id
      where n.account_id=$1 order by n.created_at desc limit 100`,[actor]);
     const count=await pool.query("select count(*)::int as count from commerce.customer_notifications where account_id=$1 and read_at is null",[actor]);
     return reply(200,{data:{items:q.rows,unreadCount:Number(count.rows[0]?.count||0)}});
    }
    if(request.pathname==="/v1/customer/notifications/read-all"&&request.method==="POST"){
     const q=await pool.query("update commerce.customer_notifications set read_at=now() where account_id=$1 and read_at is null returning notification_id",[actor]);
     return reply(200,{data:{markedRead:q.rowCount||0}});
    }
    const readNotification=/^\/v1\/customer\/notifications\/([0-9a-f-]{36})\/read$/.exec(request.pathname);
    if(readNotification&&request.method==="POST"){
     const q=await pool.query(`update commerce.customer_notifications set read_at=coalesce(read_at,now()) where notification_id=$1 and account_id=$2 returning notification_id as "notificationId",read_at as "readAt"`,[readNotification[1],actor]);
     if(!q.rows[0])return reply(404,{error:{code:"NOTIFICATION_NOT_FOUND",requestId:request.requestId}});
     return reply(200,{data:{notification:q.rows[0]}});
    }
    if(request.pathname==="/v1/customer/wishlist"&&request.method==="GET"){
     const q=await pool.query(`select w.wishlist_item_id as "wishlistItemId",w.tenant_id as "tenantId",w.product_id as "productId",p.name,p.slug,p.image_url as "imageUrl",p.currency,p.base_price_minor as "priceMinor",s.slug as "storefrontSlug",s.name as "storefrontName",w.created_at as "createdAt" from commerce.customer_wishlist_items w join commerce.products p on p.tenant_id=w.tenant_id and p.product_id=w.product_id join commerce.storefronts s on s.tenant_id=p.tenant_id and s.storefront_id=p.storefront_id join commerce.merchant_tenants t on t.tenant_id=p.tenant_id where w.account_id=$1 and t.status='active' and t.marketplace_terms_accepted_at is not null and t.marketplace_terms_version='2026-11-27-v1' order by w.created_at desc limit 200`,[actor]);
     return reply(200,{data:{items:q.rows}});
    }
    if(request.pathname==="/v1/customer/wishlist"&&request.method==="POST"){
     let input;try{input=JSON.parse(new TextDecoder().decode(request.body));}catch{return reply(400,{error:{code:"INVALID_JSON",requestId:request.requestId}});}
     const tenantId=typeof input.tenantId==="string"?input.tenantId.trim():"",productId=typeof input.productId==="string"?input.productId.trim():"";
     if(!tenantId||!productId)return reply(400,{error:{code:"PRODUCT_REQUIRED",requestId:request.requestId}});
     const q=await pool.query(`insert into commerce.customer_wishlist_items(wishlist_item_id,account_id,tenant_id,product_id) select $1,$2,p.tenant_id,p.product_id from commerce.products p join commerce.storefronts s on s.tenant_id=p.tenant_id and s.storefront_id=p.storefront_id join commerce.merchant_tenants t on t.tenant_id=p.tenant_id where p.tenant_id=$3 and p.product_id=$4 and p.status='published' and s.status='published' and t.status='active' and t.marketplace_terms_accepted_at is not null and t.marketplace_terms_version='2026-11-27-v1' on conflict(account_id,tenant_id,product_id) do update set product_id=excluded.product_id returning wishlist_item_id as "wishlistItemId",tenant_id as "tenantId",product_id as "productId",created_at as "createdAt"`,[randomUUID(),actor,tenantId,productId]);
     if(!q.rows[0])return reply(404,{error:{code:"PUBLISHED_PRODUCT_NOT_FOUND",requestId:request.requestId}});
     return reply(201,{data:{item:q.rows[0]}});
    }
    const prefix="/v1/customer/wishlist/";const parts=request.pathname.startsWith(prefix)?request.pathname.slice(prefix.length).split("/") : [];const remove=parts.length===2&&parts.every(value=>/^[A-Za-z0-9._:-]{3,128}$/.test(value))?[null,...parts]:null;
    if(remove&&request.method==="DELETE"){
     const q=await pool.query("delete from commerce.customer_wishlist_items where account_id=$1 and tenant_id=$2 and product_id=$3 returning wishlist_item_id",[actor,remove[1],remove[2]]);
     return reply(200,{data:{removed:q.rowCount===1}});
    }
    if(request.pathname==="/v1/customer/orders"&&request.method==="GET"){
     const q=await pool.query(`select o.order_id as "orderId",o.tenant_id as "tenantId",o.customer_reference as "customerReference",o.currency,o.subtotal_minor as "subtotalMinor",o.tax_minor as "taxMinor",o.shipping_minor as "shippingMinor",o.discount_minor as "discountMinor",o.total_minor as "totalMinor",o.payment_status as "paymentStatus",o.fulfilment_status as "fulfilmentStatus",o.delivery_method as "deliveryMethod",o.created_at as "createdAt",s.name as "storefrontName",coalesce(jsonb_agg(jsonb_build_object('orderItemId',oi.order_item_id,'productId',oi.product_id,'name',oi.product_name_snapshot,'quantity',oi.quantity,'unitPriceMinor',oi.unit_price_minor,'lineTotalMinor',oi.line_total_minor)) filter(where oi.order_item_id is not null),'[]'::jsonb) as items from commerce.orders o left join commerce.order_items oi on oi.tenant_id=o.tenant_id and oi.order_id=o.order_id left join commerce.storefronts s on s.tenant_id=o.tenant_id and s.storefront_id=o.storefront_id where o.customer_account_id=$1 group by o.order_id,s.name order by o.created_at desc limit 100`,[actor]);
     return reply(200,{data:{items:q.rows}});
    }
    const customerReturns=/^\/v1\/customer\/orders\/([A-Za-z0-9._:-]{3,128})\/returns$/.exec(request.pathname);
    if(customerReturns&&(request.method==="GET"||request.method==="POST")){
     const orderId=customerReturns[1];
     if(request.method==="GET"){
      const q=await pool.query(`select r.return_id as "returnId",r.order_item_id as "orderItemId",i.product_name_snapshot as "productName",r.requested_quantity as "requestedQuantity",r.reason_code as "reasonCode",r.reason_note as "reasonNote",r.status,r.inspection_condition as "inspectionCondition",r.inspected_quantity as "inspectedQuantity",r.restocked_quantity as "restockedQuantity",r.merchant_note as "merchantNote",r.created_at as "createdAt",r.updated_at as "updatedAt" from commerce.return_requests r join commerce.order_items i on i.order_item_id=r.order_item_id where r.order_id=$1 and r.customer_account_id=$2 order by r.created_at desc`,[orderId,actor]);
      return reply(200,{data:{items:q.rows}});
     }
     let input;try{input=JSON.parse(new TextDecoder().decode(request.body));}catch{return reply(400,{error:{code:"INVALID_JSON",requestId:request.requestId}});}
     const orderItemId=typeof input.orderItemId==="string"?input.orderItemId.trim():"",quantity=Number(input.quantity),reasonCode=typeof input.reasonCode==="string"?input.reasonCode.trim():"",reasonNote=typeof input.reasonNote==="string"?input.reasonNote.trim().slice(0,500):null;
     if(!orderItemId||!Number.isSafeInteger(quantity)||quantity<1||!["defective","wrong-item","not-as-described","damaged-on-arrival","other"].includes(reasonCode))return reply(400,{error:{code:"INVALID_RETURN_REQUEST",message:"Select an order item, valid quantity and return reason.",requestId:request.requestId}});
     const client=await pool.connect();let began=false;
     try{
      await client.query("begin");began=true;
      const order=await client.query("select order_id,tenant_id,payment_status,fulfilment_status from commerce.orders where order_id=$1 and customer_account_id=$2 for update",[orderId,actor]);
      const o=order.rows[0];if(!o)fail("ORDER_NOT_FOUND","Order not found.",404);
      if(!["paid","partially-refunded"].includes(o.payment_status)||o.fulfilment_status!=="completed")fail("ORDER_NOT_RETURNABLE","Returns can be requested only for paid, completed orders.",409);
      const line=await client.query("select order_item_id,quantity from commerce.order_items where order_item_id=$1 and order_id=$2 and tenant_id=$3 for update",[orderItemId,orderId,o.tenant_id]);
      if(!line.rows[0])fail("ORDER_ITEM_NOT_FOUND","Order item not found.",404);
      const prior=await client.query("select coalesce(sum(requested_quantity),0)::int as quantity from commerce.return_requests where order_item_id=$1 and status not in ('rejected','closed')",[orderItemId]);
      if(Number(prior.rows[0].quantity)+quantity>Number(line.rows[0].quantity))fail("RETURN_QUANTITY_EXCEEDED","The requested quantity exceeds the quantity purchased and not already returned.",409);
      const created=await client.query(`insert into commerce.return_requests(return_id,tenant_id,order_id,order_item_id,customer_account_id,requested_quantity,reason_code,reason_note) values($1,$2,$3,$4,$5,$6,$7,$8) returning return_id as "returnId",order_id as "orderId",order_item_id as "orderItemId",requested_quantity as "requestedQuantity",reason_code as "reasonCode",reason_note as "reasonNote",status,created_at as "createdAt"`,[randomUUID(),o.tenant_id,orderId,orderItemId,actor,quantity,reasonCode,reasonNote]);
      await client.query("commit");began=false;return reply(201,{data:{returnRequest:created.rows[0],message:"Return request submitted. The merchant must approve it before the item is sent back."}});
     }catch(error){if(began){try{await client.query("rollback");}catch{}}throw error;}finally{client.release();}
    }
    const customerRefunds=/^\/v1\/customer\/orders\/([A-Za-z0-9._:-]{3,128})\/refunds$/.exec(request.pathname);
    if(customerRefunds&&request.method==="GET"){
     const q=await pool.query(`select r.refund_id as "refundId",r.refund_amount_minor as "refundAmountMinor",r.currency,r.reason,r.refunded_at as "refundedAt",r.created_at as "recordedAt" from commerce.order_refunds r where r.order_id=$1 and exists(select 1 from commerce.orders o where o.order_id=r.order_id and o.tenant_id=r.tenant_id and o.customer_account_id=$2) order by r.refunded_at desc,r.created_at desc limit 100`,[customerRefunds[1],actor]);
     return reply(200,{data:{items:q.rows}});
    }
    const orderEvents=/^\/v1\/customer\/orders\/([A-Za-z0-9._:-]{3,128})\/events$/.exec(request.pathname);
    if(orderEvents&&request.method==="GET"){
     const q=await pool.query(`select e.event_id as "eventId",e.event_type as "eventType",e.old_status as "oldStatus",e.new_status as "newStatus",e.customer_note as "customerNote",e.created_at as "createdAt" from commerce.order_status_events e where e.order_id=$1 and exists(select 1 from commerce.orders o where o.order_id=e.order_id and o.tenant_id=e.tenant_id and o.customer_account_id=$2) order by e.created_at asc,e.event_id asc`,[orderEvents[1],actor]);
     return reply(200,{data:{items:q.rows}});
    }
    if(request.pathname==="/v1/customer/reviews"&&request.method==="GET"){
     const q=await pool.query(`select r.review_id as "reviewId",r.tenant_id as "tenantId",r.product_id as "productId",p.name as "productName",r.order_id as "orderId",r.rating,r.title,r.body,r.status,r.merchant_response as "merchantResponse",r.created_at as "createdAt",r.updated_at as "updatedAt" from commerce.product_reviews r join commerce.products p on p.tenant_id=r.tenant_id and p.product_id=r.product_id where r.customer_account_id=$1 order by r.created_at desc limit 100`,[actor]);
     return reply(200,{data:{items:q.rows}});
    }
    if(request.pathname==="/v1/customer/reviews"&&request.method==="POST"){
     let input;try{input=JSON.parse(new TextDecoder().decode(request.body));}catch{return reply(400,{error:{code:"INVALID_JSON",requestId:request.requestId}});}
     const tenantId=String(input.tenantId||"").trim(),productId=String(input.productId||"").trim(),orderId=String(input.orderId||"").trim(),title=String(input.title||"").trim(),body=String(input.body||"").trim(),rating=Number(input.rating);
     if(!tenantId||!productId||!orderId||!Number.isInteger(rating)||rating<1||rating>5||title.length<2||title.length>120||body.length<10||body.length>3000)return reply(400,{error:{code:"INVALID_REVIEW",message:"Provide a rating from 1–5, a short title and a review of at least 10 characters.",requestId:request.requestId}});
     const q=await pool.query(`insert into commerce.product_reviews(review_id,tenant_id,product_id,customer_account_id,order_id,rating,title,body) values($1,$2,$3,$4,$5,$6,$7,$8) returning review_id as "reviewId",tenant_id as "tenantId",product_id as "productId",order_id as "orderId",rating,title,body,status,created_at as "createdAt"`,[randomUUID(),tenantId,productId,actor,orderId,rating,title,body]);
     return reply(201,{data:{review:q.rows[0],message:"Review submitted for moderation."}});
    }
    return reply(404,{error:{code:"CUSTOMER_COMMERCE_ROUTE_NOT_FOUND",requestId:request.requestId}});
   }catch(error){
    if(error.code==="23505")return reply(409,{error:{code:"REVIEW_ALREADY_EXISTS",message:"You have already reviewed this product.",requestId:request.requestId}});
    if(error.code==="23514"&&String(error.message).includes("VERIFIED_PURCHASE_REQUIRED"))return reply(403,{error:{code:"VERIFIED_PURCHASE_REQUIRED",message:"Only customers with a paid order containing this product can review it.",requestId:request.requestId}});
    const status=error.status||(error.code==="23514"?400:500);
    return reply(status,{error:{code:error.code||"CUSTOMER_COMMERCE_FAILED",message:error.status?error.message:"The customer commerce request could not be completed.",requestId:request.requestId}});
   }
  }
  if(request.method!=="GET")return reply(405,{error:{code:"METHOD_NOT_ALLOWED",requestId:request.requestId}});
  try{
   if(route.id==="marketplace-storefront-list"&&request.pathname==="/v1/marketplace/storefronts"){
    const params=new URLSearchParams(request.search||"");
    const query=(params.get("q")||"").trim().slice(0,100);
    const category=(params.get("category")||"").trim().slice(0,80);
    const limit=Math.min(50,Math.max(1,Number.parseInt(params.get("limit")||"24",10)||24));
    const {rows}=await pool.query(`
      select s.storefront_id as "storefrontId",s.slug,s.name,s.subdomain,s.seo,
             coalesce(nullif(t.trading_name,''),t.legal_business_name) as "merchantName",t.legal_business_name as "legalBusinessName",t.country_code as "countryCode",t.default_currency as currency,t.business_description as "businessDescription",t.business_city as "businessCity",case when t.publish_business_address then t.business_address else null end as "businessAddress",case when t.publish_business_location then t.business_latitude else null end as "businessLatitude",case when t.publish_business_location then t.business_longitude else null end as "businessLongitude",case when t.publish_contact_email then t.contact_email else null end as "businessEmail",case when t.publish_contact_phone then t.contact_phone else null end as "businessPhone",case when t.publish_website then t.website_url else null end as "businessWebsite",t.logo_url as "businessLogoUrl",
             count(distinct p.product_id)::int as "productCount"
        from commerce.storefronts s
        join commerce.merchant_tenants t on t.tenant_id=s.tenant_id
        left join commerce.products p on p.tenant_id=s.tenant_id and p.storefront_id=s.storefront_id and p.status='published'
       where s.status='published' and t.status='active' and t.marketplace_terms_accepted_at is not null and t.marketplace_terms_version='2026-11-27-v1'
         and ($1='' or s.name ilike '%'||$1||'%' or coalesce(t.trading_name,'') ilike '%'||$1||'%')
         and ($2='' or exists(select 1 from commerce.products cp join commerce.product_categories c on c.tenant_id=cp.tenant_id and c.category_id=cp.category_id where cp.tenant_id=s.tenant_id and cp.storefront_id=s.storefront_id and cp.status='published' and c.status='active' and c.name ilike $2))
       group by s.storefront_id,t.tenant_id
       order by s.name asc limit $3`,[query,category,limit]);
    const categories=await pool.query("select distinct c.name from commerce.product_categories c join commerce.products p on p.tenant_id=c.tenant_id and p.category_id=c.category_id join commerce.storefronts s on s.tenant_id=p.tenant_id and s.storefront_id=p.storefront_id join commerce.merchant_tenants t on t.tenant_id=p.tenant_id where c.status='active' and p.status='published' and s.status='published' and t.status='active' order by c.name asc limit 100");
    return reply(200,{data:{items:rows,categories:categories.rows.map(x=>x.name)}});
   }
   if(route.id==="marketplace-storefront-list"&&request.pathname!=="/v1/marketplace/storefronts"){
    const match=/^\/v1\/marketplace\/storefronts\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(request.pathname);
    if(!match)return reply(404,{error:{code:"STOREFRONT_NOT_FOUND",requestId:request.requestId}});
    const {rows}=await pool.query(`
      select s.storefront_id as "storefrontId",s.slug,s.name,s.subdomain,s.seo,s.theme_id as "themeId",s.content,
             t.trading_name as "merchantName",t.country_code as "countryCode",t.default_currency as currency,t.business_description as "businessDescription",t.business_city as "businessCity",case when t.publish_business_address then t.business_address else null end as "businessAddress",case when t.publish_business_location then t.business_latitude else null end as "businessLatitude",case when t.publish_business_location then t.business_longitude else null end as "businessLongitude",case when t.publish_contact_email then t.contact_email else null end as "businessEmail",case when t.publish_contact_phone then t.contact_phone else null end as "businessPhone",case when t.publish_website then t.website_url else null end as "businessWebsite",t.logo_url as "businessLogoUrl"
        from commerce.storefronts s join commerce.merchant_tenants t on t.tenant_id=s.tenant_id
       where s.slug=$1 and s.status='published' and t.status='active' and t.marketplace_terms_accepted_at is not null and t.marketplace_terms_version='2026-11-27-v1' limit 1`,[match[1]]);
    const store=rows[0];if(!store)return reply(404,{error:{code:"STOREFRONT_NOT_FOUND",requestId:request.requestId}});
    const products=await pool.query(`
      select p.product_id as "productId",p.slug,p.name,p.description,p.sku,
             p.currency,p.base_price_minor as "priceMinor",p.image_url as "imageUrl",p.seo,c.name as "categoryName",coalesce((select array_agg(tag.name order by tag.name) from commerce.product_tag_assignments a join commerce.product_tags tag on tag.tenant_id=a.tenant_id and tag.tag_id=a.tag_id where a.tenant_id=p.tenant_id and a.product_id=p.product_id),'{}'::text[]) as tags,v.variant_id as "variantId",coalesce(v.track_inventory,false) as "trackInventory",coalesce(v.quantity_on_hand,0)::bigint as "stockOnHand"
        from commerce.products p left join commerce.product_categories c on c.tenant_id=p.tenant_id and c.category_id=p.category_id left join lateral (select pv.variant_id,pv.track_inventory,b.quantity_on_hand from commerce.product_variants pv left join commerce.variant_stock_balances b on b.tenant_id=pv.tenant_id and b.variant_id=pv.variant_id where pv.tenant_id=p.tenant_id and pv.product_id=p.product_id and pv.status='active' order by pv.created_at asc limit 1) v on true
       where p.tenant_id=(select tenant_id from commerce.storefronts where storefront_id=$1)
         and p.storefront_id=$1 and p.status='published'
       order by p.name asc limit 100`,[store.storefrontId]);
    return reply(200,{data:{storefront:store,products:products.rows}});
   }
   if(route.id==="marketplace-product-list"&&request.pathname==="/v1/marketplace/products"){
    const params=new URLSearchParams(request.search||"");
    const query=(params.get("q")||"").trim().slice(0,100);
    const category=(params.get("category")||"").trim().slice(0,100);
    const limit=Math.min(100,Math.max(1,Number.parseInt(params.get("limit")||"40",10)||40));
    const {rows}=await pool.query(`
      select p.product_id as "productId",p.tenant_id as "tenantId",p.slug,p.name,p.description,p.currency,
             p.base_price_minor as "priceMinor",p.image_url as "imageUrl",c.name as "categoryName",coalesce((select array_agg(tag.name order by tag.name) from commerce.product_tag_assignments a join commerce.product_tags tag on tag.tenant_id=a.tenant_id and tag.tag_id=a.tag_id where a.tenant_id=p.tenant_id and a.product_id=p.product_id),'{}'::text[]) as tags,s.slug as "storefrontSlug",s.name as "storefrontName",v.variant_id as "variantId",coalesce(v.track_inventory,false) as "trackInventory",coalesce(v.quantity_on_hand,0)::bigint as "stockOnHand"
        from commerce.products p join commerce.storefronts s on s.tenant_id=p.tenant_id and s.storefront_id=p.storefront_id left join commerce.product_categories c on c.tenant_id=p.tenant_id and c.category_id=p.category_id left join lateral (select pv.variant_id,pv.track_inventory,b.quantity_on_hand from commerce.product_variants pv left join commerce.variant_stock_balances b on b.tenant_id=pv.tenant_id and b.variant_id=pv.variant_id where pv.tenant_id=p.tenant_id and pv.product_id=p.product_id and pv.status='active' order by pv.created_at asc limit 1) v on true
        join commerce.merchant_tenants t on t.tenant_id=p.tenant_id
       where p.status='published' and s.status='published' and t.status='active' and t.marketplace_terms_accepted_at is not null and t.marketplace_terms_version='2026-11-27-v1'
         and ($1='' or p.name ilike '%'||$1||'%' or p.description ilike '%'||$1||'%' or coalesce(c.name,'') ilike '%'||$1||'%' or exists(select 1 from commerce.product_tag_assignments a join commerce.product_tags tag on tag.tenant_id=a.tenant_id and tag.tag_id=a.tag_id where a.tenant_id=p.tenant_id and a.product_id=p.product_id and tag.name ilike '%'||$1||'%'))
         and ($3='' or coalesce(c.name,'') ilike '%'||$3||'%')
       order by p.updated_at desc limit $2`,[query,limit,category]);
    return reply(200,{data:{items:rows}});
   }
   return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  }catch(error){
   const code=typeof error?.code==="string"?error.code:"COMMERCE_UNAVAILABLE";
   return reply(code==="42P01"||code==="3F000"?503:500,{error:{code:code==="42P01"||code==="3F000"?"COMMERCE_SCHEMA_UNAVAILABLE":code,message:"The marketplace is temporarily unavailable.",requestId:request.requestId}});
  }
 };
}
