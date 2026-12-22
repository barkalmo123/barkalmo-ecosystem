import {randomUUID} from "node:crypto";
const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const MARKETPLACE_TERMS_VERSION="2026-11-27-v1",MARKETPLACE_COMMISSION_BPS=200;
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:HEADERS});
const fail=(code,message,status=400)=>{throw Object.assign(new Error(message),{code,status});};
const httpsUrl=value=>{try{return new URL(value).protocol==="https:";}catch{return false;}};
const text=(v,label,max=180)=>{if(typeof v!=="string"||!v.trim()||v.trim().length>max)fail("INVALID_INPUT",label+" is required.");return v.trim();};
const slug=v=>{const s=text(v,"Slug",120).toLowerCase();if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s))fail("INVALID_SLUG","Use lowercase letters, numbers and single hyphens in slugs.");return s;};
function body(bytes){if(!(bytes instanceof Uint8Array))fail("INVALID_JSON","A JSON request body is required.");try{const v=JSON.parse(new TextDecoder().decode(bytes));if(!v||typeof v!=="object"||Array.isArray(v))throw 0;return v;}catch{fail("INVALID_JSON","The request body must be a JSON object.");}}
function isWriter(role){return ["owner","administrator","store-manager","catalog-manager"].includes(role);}
export function createMerchantCommerceDispatch({pool,idFactory=randomUUID}={}){
 if(!pool||typeof pool.query!=="function")throw new TypeError("A central PostgreSQL pool is required.");
 return async function dispatch(route,request){
  if(route.id!=="merchant-commerce-api"||route.productId!=="business-eshops")return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  const accountId=request.identity?.subject;if(!accountId)return reply(401,{error:{code:"AUTHENTICATION_REQUIRED",requestId:request.requestId}});
  try{
   if(request.method==="GET"&&request.pathname==="/v1/merchant/payment-submissions"){
    const q=await pool.query("select s.payment_submission_id as \"submissionId\",s.order_id as \"orderId\",s.provider_reference as \"providerReference\",s.amount_minor as \"amountMinor\",s.currency,s.status,s.customer_note as \"customerNote\",s.submitted_at as \"submittedAt\",a.method,a.shortcode,a.display_name as \"paymentName\" from commerce.manual_payment_submissions s join commerce.merchant_payment_accounts a on a.payment_account_id=s.payment_account_id and a.tenant_id=s.tenant_id where exists(select 1 from commerce.merchant_tenants t where t.tenant_id=s.tenant_id and (t.owner_account_id=$1 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$1 and m.status='active' and m.role in ('owner','administrator','store-manager','order-manager')))) order by s.submitted_at desc limit 100",[accountId]);
    return reply(200,{data:{items:q.rows}});
   }
   const receiptReview=/^\/v1\/merchant\/payment-submissions\/([a-zA-Z0-9._:-]{3,128})$/.exec(request.pathname);
   if(receiptReview&&request.method==="PATCH"){
    const input=body(request.body),status=input.status,reason=text(input.reason,"Review reason",500);
    if(reason.length<12)fail("CHANGE_REASON_REQUIRED","A review reason of at least 12 characters is required.");
    if(!["accepted","rejected"].includes(status))fail("INVALID_PAYMENT_REVIEW","Choose accepted or rejected.");
    const client=await pool.connect();let began=false;
    try{
     await client.query("begin");began=true;
     const prior=await client.query("select s.payment_submission_id,s.tenant_id,s.order_id,s.provider_reference,s.amount_minor,s.currency,s.status,o.payment_status,o.total_minor from commerce.manual_payment_submissions s join commerce.orders o on o.order_id=s.order_id and o.tenant_id=s.tenant_id where s.payment_submission_id=$1 and exists(select 1 from commerce.merchant_tenants t where t.tenant_id=s.tenant_id and (t.owner_account_id=$2 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$2 and m.status='active' and m.role in ('owner','administrator','store-manager','order-manager')))) for update of s,o",[receiptReview[1],accountId]);
     const item=prior.rows[0];if(!item)fail("PAYMENT_SUBMISSION_NOT_FOUND","Payment submission not found for your business.",404);
     if(item.status!=="pending")fail("PAYMENT_SUBMISSION_ALREADY_REVIEWED","This payment submission has already been reviewed.",409);
     if(status==="accepted"){
      if(Number(item.amount_minor)!==Number(item.total_minor)||!["unpaid","pending"].includes(item.payment_status))fail("PAYMENT_RECONCILIATION_FAILED","The receipt amount does not match the outstanding order amount.",409);
      await client.query("insert into commerce.ledger_entries(entry_id,tenant_id,entry_type,direction,amount_minor,currency,status,source_reference,description,occurred_at) values($1,$2,'sale','credit',$3,$4,'posted',$5,$6,now()) on conflict(tenant_id,source_reference,entry_type) do nothing",[idFactory(),item.tenant_id,Number(item.amount_minor),item.currency,"manual-payment:"+item.payment_submission_id,"Verified M-Pesa receipt "+item.provider_reference+" for order "+item.order_id]);
      await client.query("select set_config('app.actor_account_id',$1,true),set_config('app.actor_type','merchant',true)",[accountId]);
      await client.query("update commerce.orders set payment_status='paid' where order_id=$1 and tenant_id=$2",[item.order_id,item.tenant_id]);
      await client.query(`insert into commerce.notification_outbox(notification_id,event_key,tenant_id,order_id,customer_id,event_type)
       select $1,$2,o.tenant_id,o.order_id,o.customer_id,'payment_confirmed' from commerce.orders o
       where o.order_id=$3 and o.tenant_id=$4 and o.customer_id is not null
       on conflict(event_key) do nothing`,[idFactory(),"commerce:payment-confirmed:"+item.order_id,item.order_id,item.tenant_id]);
      await client.query(`insert into commerce.customer_notifications(notification_id,event_key,account_id,tenant_id,order_id,event_type,title,body)
       select $1,$2,o.customer_account_id,o.tenant_id,o.order_id,'payment_confirmed','Payment confirmed',
              'Payment for your order '||o.order_id||' has been confirmed.'
       from commerce.orders o where o.order_id=$3 and o.tenant_id=$4 and o.customer_account_id is not null
       on conflict(event_key) do nothing`,[idFactory(),"commerce:payment-confirmed:"+item.order_id,item.order_id,item.tenant_id]);
     }
     if(status==="rejected"){await client.query("select set_config('app.actor_account_id',$1,true),set_config('app.actor_type','merchant',true)",[accountId]);await client.query("update commerce.orders set payment_status='unpaid' where order_id=$1 and tenant_id=$2 and payment_status='pending' and not exists(select 1 from commerce.manual_payment_submissions ms where ms.order_id=$1 and ms.status='pending' and ms.payment_submission_id<>$3) and not exists(select 1 from commerce.merchant_payment_attempts pa where pa.order_id=$1 and pa.status in ('initiating','pending'))",[item.order_id,item.tenant_id,item.payment_submission_id]);}
     const updated=await client.query("update commerce.manual_payment_submissions set status=$2,review_note=$3,reviewed_by_account_id=$4,reviewed_at=now() where payment_submission_id=$1 returning payment_submission_id as \"submissionId\",status,reviewed_at as \"reviewedAt\"",[item.payment_submission_id,status,reason,accountId]);
     await client.query("insert into commerce.merchant_audit_events(audit_id,tenant_id,actor_account_id,action,reason,metadata) values($1,$2,$3,'manual-payment-receipt-reviewed',$4,$5::jsonb)",[idFactory(),item.tenant_id,accountId,reason,JSON.stringify({submissionId:item.payment_submission_id,orderId:item.order_id,status,providerReference:item.provider_reference})]);
     await client.query("commit");began=false;return reply(200,{data:{submission:updated.rows[0],orderId:item.order_id,paymentStatus:status==="accepted"?"paid":item.payment_status}});
    }catch(error){if(began){try{await client.query("rollback");}catch{}}throw error;}finally{client.release();}
   }
   const merchantOrderEvents=/^\/v1\/merchant\/orders\/([A-Za-z0-9._:-]{3,128})\/events$/.exec(request.pathname);
   if(merchantOrderEvents&&request.method==="GET"){
    const q=await pool.query(`select e.event_id as "eventId",e.actor_type as "actorType",e.event_type as "eventType",e.old_status as "oldStatus",e.new_status as "newStatus",e.customer_note as "customerNote",e.created_at as "createdAt" from commerce.order_status_events e where e.order_id=$1 and exists(select 1 from commerce.merchant_tenants t where t.tenant_id=e.tenant_id and (t.owner_account_id=$2 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$2 and m.status='active' and m.role in ('owner','administrator','store-manager','order-manager')))) order by e.created_at asc,e.event_id asc`,[merchantOrderEvents[1],accountId]);
    return reply(200,{data:{items:q.rows}});
   }
   if(request.method==="GET"&&request.pathname==="/v1/merchant/orders"){
    const {rows}=await pool.query("select o.order_id as \"orderId\",o.customer_reference as \"customerReference\",o.currency,o.subtotal_minor as \"subtotalMinor\",o.tax_minor as \"taxMinor\",o.shipping_minor as \"shippingMinor\",o.total_minor as \"totalMinor\",o.payment_status as \"paymentStatus\",o.fulfilment_status as \"fulfilmentStatus\",o.delivery_method as \"deliveryMethod\",o.delivery_address_snapshot as \"deliveryAddress\",o.delivery_instructions as \"deliveryInstructions\",o.created_at as \"createdAt\",c.display_name as \"customerName\",c.email as \"customerEmail\",c.phone as \"customerPhone\",coalesce(jsonb_agg(jsonb_build_object('productName',i.product_name_snapshot,'sku',i.sku_snapshot,'quantity',i.quantity,'unitPriceMinor',i.unit_price_minor,'lineTotalMinor',i.line_total_minor,'currency',i.currency)) filter(where i.order_item_id is not null),'[]'::jsonb) as items from commerce.orders o left join commerce.customers c on c.tenant_id=o.tenant_id and c.customer_id=o.customer_id left join commerce.order_items i on i.order_id=o.order_id and i.tenant_id=o.tenant_id where exists(select 1 from commerce.merchant_tenants t where t.tenant_id=o.tenant_id and (t.owner_account_id=$1 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$1 and m.status='active' and m.role in ('owner','administrator','store-manager','order-manager')))) group by o.order_id,c.display_name,c.email,c.phone order by o.created_at desc limit 100",[accountId]);
    return reply(200,{data:{items:rows}});
   }
   if(request.method==="GET"&&request.pathname==="/v1/merchant/returns"){
    const q=await pool.query(`select r.return_id as "returnId",r.order_id as "orderId",r.order_item_id as "orderItemId",i.product_name_snapshot as "productName",i.sku_snapshot as sku,i.variant_id as "variantId",pv.track_inventory as "trackInventory",r.customer_account_id as "customerAccountId",r.requested_quantity as "requestedQuantity",r.reason_code as "reasonCode",r.reason_note as "reasonNote",r.status,r.inspection_condition as "inspectionCondition",r.inspected_quantity as "inspectedQuantity",r.restocked_quantity as "restockedQuantity",r.merchant_note as "merchantNote",r.created_at as "createdAt",r.updated_at as "updatedAt" from commerce.return_requests r join commerce.order_items i on i.order_item_id=r.order_item_id and i.tenant_id=r.tenant_id left join commerce.product_variants pv on pv.tenant_id=i.tenant_id and pv.variant_id=i.variant_id where exists(select 1 from commerce.merchant_tenants t where t.tenant_id=r.tenant_id and (t.owner_account_id=$1 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$1 and m.status='active' and m.role in ('owner','administrator','store-manager','order-manager')))) order by r.created_at desc limit 200`,[accountId]);
    return reply(200,{data:{items:q.rows}});
   }
   const returnReview=/^\/v1\/merchant\/returns\/([A-Za-z0-9._:-]{3,128})$/.exec(request.pathname);
   if(returnReview&&request.method==="PATCH"){
    const input=body(request.body),next=input.status,reason=text(input.reason,"Return review reason",500);
    if(reason.length<12)fail("CHANGE_REASON_REQUIRED","Explain the return decision in at least 12 characters.");
    const client=await pool.connect();let began=false;
    try{
     await client.query("begin");began=true;
     const prior=await client.query(`select r.*,o.payment_status,o.fulfilment_status,i.variant_id,i.product_name_snapshot,pv.track_inventory from commerce.return_requests r join commerce.orders o on o.order_id=r.order_id and o.tenant_id=r.tenant_id join commerce.order_items i on i.order_item_id=r.order_item_id left join commerce.product_variants pv on pv.tenant_id=i.tenant_id and pv.variant_id=i.variant_id where r.return_id=$1 and exists(select 1 from commerce.merchant_tenants t where t.tenant_id=r.tenant_id and (t.owner_account_id=$2 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$2 and m.status='active' and m.role in ('owner','administrator','store-manager','order-manager')))) for update of r,o`,[returnReview[1],accountId]);
     const item=prior.rows[0];if(!item)fail("RETURN_NOT_FOUND","Return request not found for your business.",404);
     const transitions={requested:["approved","rejected"],approved:["received"],received:["inspected"],inspected:["restocked","closed"]};
     if(!(transitions[item.status]||[]).includes(next))fail("INVALID_RETURN_TRANSITION","That return status transition is not allowed.",409);
     const note=typeof input.merchantNote==="string"?input.merchantNote.trim().slice(0,500):null;
     let condition=item.inspection_condition,inspected=Number(item.inspected_quantity),restocked=Number(item.restocked_quantity);
     if(next==="inspected"){
      condition=input.inspectionCondition;
      inspected=Number(input.inspectedQuantity);
      if(!["resellable","damaged","incomplete","wrong-item","other"].includes(condition)||!Number.isSafeInteger(inspected)||inspected<0||inspected>Number(item.requested_quantity))fail("INVALID_RETURN_INSPECTION","Select an inspection condition and valid inspected quantity.");
      if(condition!=="resellable"&&inspected!==0)fail("NON_RESELLABLE_STOCK","Only items marked resellable can be counted for restocking.");
     }
     if(next==="restocked"){
      const qty=Number(input.restockQuantity);
      if(item.inspection_condition!=="resellable"||item.track_inventory!==true||!Number.isSafeInteger(qty)||qty<1||qty>Number(item.inspected_quantity)||!item.variant_id)fail("RETURN_NOT_RESTOCKABLE","Only inspected, resellable stock with a tracked product variant can be restocked.");
      restocked=qty;
      await client.query("insert into commerce.inventory_movements(movement_id,tenant_id,variant_id,movement_type,quantity_delta,source_reference,note,actor_account_id,occurred_at) values($1,$2,$3,'return-restocked',$4,$5,$6,$7,now())",[idFactory(),item.tenant_id,item.variant_id,qty,"return:"+item.return_id,note||"Inspected customer return approved for resale",accountId]);
     }
     const updated=await client.query(`update commerce.return_requests set status=$2,inspection_condition=$3,inspected_quantity=$4,restocked_quantity=$5,merchant_note=$6,reviewed_by_account_id=$7,reviewed_at=case when $2 in ('approved','rejected') then now() else reviewed_at end,received_at=case when $2='received' then now() else received_at end,inspected_at=case when $2='inspected' then now() else inspected_at end,restocked_at=case when $2='restocked' then now() else restocked_at end,updated_at=now() where return_id=$1 returning return_id as "returnId",order_id as "orderId",status,inspection_condition as "inspectionCondition",inspected_quantity as "inspectedQuantity",restocked_quantity as "restockedQuantity",merchant_note as "merchantNote",updated_at as "updatedAt"`,[item.return_id,next,condition,inspected,restocked,note,accountId]);
     const returnEventKey="commerce:return:"+item.return_id+":"+next;
     await client.query("insert into commerce.notification_outbox(notification_id,event_key,tenant_id,order_id,customer_id,event_type,variables) select $1,$2,o.tenant_id,o.order_id,o.customer_id,'return_updated',jsonb_build_object('returnId',$3,'status',$4) from commerce.orders o where o.order_id=$5 and o.tenant_id=$6 and o.customer_id is not null on conflict(event_key) do nothing",[idFactory(),returnEventKey,item.return_id,next,item.order_id,item.tenant_id]);
     await client.query("insert into commerce.customer_notifications(notification_id,event_key,account_id,tenant_id,order_id,event_type,title,body) values($1,$2,$3,$4,$5,'return_updated',$6,$7) on conflict(event_key) do nothing",[idFactory(),returnEventKey,item.customer_account_id,item.tenant_id,item.order_id,"Return request "+next.replaceAll("-"," "),"Your return request for "+item.product_name_snapshot+" is now "+next.replaceAll("-"," ")+"."]);
     await client.query("insert into commerce.merchant_audit_events(audit_id,tenant_id,actor_account_id,action,reason,metadata) values($1,$2,$3,'merchandise-return-updated',$4,$5::jsonb)",[idFactory(),item.tenant_id,accountId,reason,JSON.stringify({returnId:item.return_id,orderId:item.order_id,from:item.status,to:next,inspectionCondition:condition,inspectedQuantity:inspected,restockedQuantity:restocked})]);
     await client.query("commit");began=false;return reply(200,{data:{returnRequest:updated.rows[0],message:next==="restocked"?"Inspected resellable items have been added back to inventory.":"Return request updated."}});
    }catch(error){if(began){try{await client.query("rollback");}catch{}}throw error;}finally{client.release();}
   }
   const refundPath=/^\/v1\/merchant\/orders\/([a-zA-Z0-9._:-]{3,128})\/refunds$/.exec(request.pathname);
   if(refundPath&&(request.method==="GET"||request.method==="POST")){
    const orderId=refundPath[1];
    if(request.method==="GET"){
     const q=await pool.query(`select r.refund_id as "refundId",r.provider_reference as "providerReference",r.refund_amount_minor as "refundAmountMinor",r.commissionable_refund_minor as "commissionableRefundMinor",r.currency,r.reason,r.refunded_at as "refundedAt",r.created_at as "recordedAt" from commerce.order_refunds r where r.order_id=$1 and exists(select 1 from commerce.merchant_tenants t where t.tenant_id=r.tenant_id and (t.owner_account_id=$2 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$2 and m.status='active' and m.role in ('owner','administrator','store-manager','order-manager')))) order by r.refunded_at desc limit 100`,[orderId,accountId]);
     return reply(200,{data:{items:q.rows}});
    }
    const input=body(request.body),providerReference=text(input.providerReference,"External refund reference",160),reason=text(input.reason,"Refund reason",500);
    if(reason.length<12)fail("CHANGE_REASON_REQUIRED","A refund reason of at least 12 characters is required.");
    if(!Number.isSafeInteger(input.refundAmountMinor)||input.refundAmountMinor<=0)fail("INVALID_REFUND_AMOUNT","Refund amount must be a positive integer in minor currency units.");
    if(!Number.isSafeInteger(input.commissionableRefundMinor)||input.commissionableRefundMinor<0||input.commissionableRefundMinor>input.refundAmountMinor)fail("INVALID_COMMISSIONABLE_REFUND","Enter the merchandise portion of this refund; it cannot exceed the refund amount.");
    const refundedAt=input.refundedAt===undefined?null:new Date(input.refundedAt);
    if(input.refundedAt!==undefined&&(!Number.isFinite(refundedAt.getTime())||typeof input.refundedAt!=="string"))fail("INVALID_REFUND_DATE","Provide the date and time the external refund was completed.");
    const client=await pool.connect();let began=false;
    try{
     await client.query("begin");began=true;
     const prior=await client.query(`select o.order_id,o.tenant_id,o.currency,o.total_minor,o.payment_status,o.subtotal_minor,o.discount_minor,oc.commission_id,oc.eligible_sales_minor,oc.commission_minor,oc.reversed_minor
      from commerce.orders o join commerce.order_commissions oc on oc.order_id=o.order_id and oc.tenant_id=o.tenant_id
      where o.order_id=$1 and exists(select 1 from commerce.merchant_tenants t where t.tenant_id=o.tenant_id and (t.owner_account_id=$2 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$2 and m.status='active' and m.role in ('owner','administrator','store-manager','order-manager'))))
      for update of o,oc`,[orderId,accountId]);
     const order=prior.rows[0];if(!order)fail("ORDER_NOT_FOUND","Paid order or marketplace commission not found in your merchant business.",404);
     if(!["paid","partially-refunded"].includes(order.payment_status))fail("ORDER_NOT_REFUNDABLE","Only paid or partially refunded orders can receive another refund.",409);
     const totals=await client.query("select coalesce(sum(refund_amount_minor),0)::bigint as refunded,coalesce(sum(commissionable_refund_minor),0)::bigint as commissionable from commerce.order_refunds where tenant_id=$1 and order_id=$2",[order.tenant_id,order.order_id]);
     const nextRefund=Number(totals.rows[0].refunded)+input.refundAmountMinor,nextEligible=Number(totals.rows[0].commissionable)+input.commissionableRefundMinor;
     if(nextRefund>Number(order.total_minor))fail("REFUND_EXCEEDS_ORDER_TOTAL","Recorded refunds cannot exceed the amount paid for this order.",409);
     if(nextEligible>Number(order.eligible_sales_minor))fail("REFUND_EXCEEDS_ELIGIBLE_SALES","The merchandise portion refunded cannot exceed the order's net merchandise sales.",409);
     const refund=await client.query(`insert into commerce.order_refunds(refund_id,tenant_id,order_id,provider_reference,refund_amount_minor,commissionable_refund_minor,currency,reason,recorded_by_account_id,refunded_at)
      values($1,$2,$3,$4,$5,$6,$7,$8,$9,coalesce($10::timestamptz,now()))
      returning refund_id as "refundId",provider_reference as "providerReference",refund_amount_minor as "refundAmountMinor",commissionable_refund_minor as "commissionableRefundMinor",currency,reason,refunded_at as "refundedAt"`,
      [idFactory(),order.tenant_id,order.order_id,providerReference,input.refundAmountMinor,input.commissionableRefundMinor,order.currency,reason,accountId,refundedAt?refundedAt.toISOString():null]);
     const fullyRefunded=nextRefund===Number(order.total_minor);
     const nextReversed=fullyRefunded?Number(order.commission_minor):Math.min(Number(order.commission_minor),Math.round(Number(order.commission_minor)*nextEligible/Math.max(1,Number(order.eligible_sales_minor))));
     await client.query("update commerce.order_commissions set reversed_minor=$3,status=case when $3>=commission_minor then 'reversed' when $3>0 then 'partially_reversed' else 'accrued' end,updated_at=now() where tenant_id=$1 and order_id=$2",[order.tenant_id,order.order_id,nextReversed]);
     await client.query("select set_config('app.actor_account_id',$1,true),set_config('app.actor_type','merchant',true)",[accountId]);
     await client.query("update commerce.orders set payment_status=$3 where tenant_id=$1 and order_id=$2",[order.tenant_id,order.order_id,fullyRefunded?"refunded":"partially-refunded"]);
     const refundEventKey="commerce:refund:"+refund.rows[0].refundId;
     await client.query("insert into commerce.notification_outbox(notification_id,event_key,tenant_id,order_id,customer_id,event_type,variables) select $1,$2,o.tenant_id,o.order_id,o.customer_id,'refund_recorded',jsonb_build_object('refundId',$3,'refundAmountMinor',$4,'currency',$5,'paymentStatus',$6) from commerce.orders o where o.order_id=$7 and o.tenant_id=$8 and o.customer_id is not null on conflict(event_key) do nothing",[idFactory(),refundEventKey,refund.rows[0].refundId,input.refundAmountMinor,order.currency,fullyRefunded?"refunded":"partially-refunded",order.order_id,order.tenant_id]);
     await client.query("insert into commerce.customer_notifications(notification_id,event_key,account_id,tenant_id,order_id,event_type,title,body) select $1,$2,o.customer_account_id,o.tenant_id,o.order_id,'refund_recorded',$3,$4 from commerce.orders o where o.order_id=$5 and o.tenant_id=$6 and o.customer_account_id is not null on conflict(event_key) do nothing",[idFactory(),refundEventKey,fullyRefunded?"Refund recorded":"Partial refund recorded","A refund of "+input.refundAmountMinor+" "+order.currency+" has been recorded for order "+order.order_id+".",order.order_id,order.tenant_id]);
     await client.query("insert into commerce.merchant_audit_events(audit_id,tenant_id,actor_account_id,action,reason,metadata) values($1,$2,$3,'external-order-refund-recorded',$4,$5::jsonb)",[idFactory(),order.tenant_id,accountId,reason,JSON.stringify({orderId:order.order_id,refundId:refund.rows[0].refundId,providerReference,refundAmountMinor:input.refundAmountMinor,commissionableRefundMinor:input.commissionableRefundMinor,commissionReversedMinor:nextReversed})]);
     await client.query("commit");began=false;
     return reply(201,{data:{refund:refund.rows[0],orderId:order.order_id,paymentStatus:fullyRefunded?"refunded":"partially-refunded",commissionReversedMinor:nextReversed,commissionRemainingMinor:Number(order.commission_minor)-nextReversed,message:"External refund recorded. Barkalmo has not initiated a payment-provider refund."}});
    }catch(error){if(began){try{await client.query("rollback");}catch{}}throw error;}finally{client.release();}
   }
   const fulfilment=/^\/v1\/merchant\/orders\/([a-zA-Z0-9._:-]{3,128})\/fulfilment$/.exec(request.pathname);
   if(fulfilment&&request.method==="PATCH"){
    const input=body(request.body),next=input.fulfilmentStatus,reason=text(input.reason,"Change reason",500);
    if(reason.length<12)fail("CHANGE_REASON_REQUIRED","A fulfilment change reason of at least 12 characters is required.");
    const allowed={new:["processing","cancelled"],processing:["ready","cancelled"],ready:["dispatched","completed"],dispatched:["completed"]};
    if(typeof next!=="string"||!Object.values(allowed).some(v=>v.includes(next)))fail("INVALID_FULFILMENT_STATUS","Choose a valid next fulfilment status.");
    const client=await pool.connect();let began=false;
    try{
     await client.query("begin");began=true;
     const prior=await client.query("select o.order_id,o.tenant_id,o.payment_status,o.fulfilment_status from commerce.orders o where o.order_id=$1 and exists(select 1 from commerce.merchant_tenants t where t.tenant_id=o.tenant_id and (t.owner_account_id=$2 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$2 and m.status='active' and m.role in ('owner','administrator','store-manager','order-manager')))) for update",[fulfilment[1],accountId]);
     const order=prior.rows[0];if(!order)fail("ORDER_NOT_FOUND","Order not found in your merchant business.",404);
     if(!(allowed[order.fulfilment_status]||[]).includes(next))fail("INVALID_FULFILMENT_TRANSITION","This fulfilment status transition is not allowed.",409);
     if(next==="cancelled"&&["paid","partially-refunded"].includes(order.payment_status))fail("REFUND_REQUIRED_BEFORE_CANCELLATION","Record a full external refund before cancelling an order that has been paid.",409);
     if(["processing","ready","dispatched","completed"].includes(next)&&order.payment_status!=="paid")fail("PAYMENT_NOT_CONFIRMED","Orders cannot be fulfilled until payment is verified.",409);
     await client.query("select set_config('app.actor_account_id',$1,true),set_config('app.actor_type','merchant',true),set_config('app.customer_note',$2,true)",[accountId,typeof input.customerNote==="string"?input.customerNote.trim().slice(0,240):""]);
     const updated=await client.query("update commerce.orders set fulfilment_status=$2 where order_id=$1 returning order_id as \"orderId\",payment_status as \"paymentStatus\",fulfilment_status as \"fulfilmentStatus\"",[order.order_id,next]);
     await client.query(`insert into commerce.notification_outbox(notification_id,event_key,tenant_id,order_id,customer_id,event_type,variables)
      select $1,$2,o.tenant_id,o.order_id,o.customer_id,'fulfilment_updated',jsonb_build_object('status',$3)
      from commerce.orders o where o.order_id=$4 and o.tenant_id=$5 and o.customer_id is not null
      on conflict(event_key) do nothing`,[idFactory(),"commerce:fulfilment:"+order.order_id+":"+next,next,order.order_id,order.tenant_id]);
     await client.query(`insert into commerce.customer_notifications(notification_id,event_key,account_id,tenant_id,order_id,event_type,title,body)
      select $1,$2,o.customer_account_id,o.tenant_id,o.order_id,'fulfilment_updated','Order status updated',
             'Your order '||o.order_id||' is now '||replace($3,'_',' ')||'.'
      from commerce.orders o where o.order_id=$4 and o.tenant_id=$5 and o.customer_account_id is not null
      on conflict(event_key) do nothing`,[idFactory(),"commerce:fulfilment:"+order.order_id+":"+next,next,order.order_id,order.tenant_id]);
     await client.query("insert into commerce.merchant_audit_events(audit_id,tenant_id,actor_account_id,action,reason,metadata) values($1,$2,$3,'order-fulfilment-updated',$4,$5::jsonb)",[idFactory(),order.tenant_id,accountId,reason,JSON.stringify({orderId:order.order_id,from:order.fulfilment_status,to:next})]);
     await client.query("commit");began=false;return reply(200,{data:{order:updated.rows[0]}});
    }catch(error){if(began){try{await client.query("rollback");}catch{}}throw error;}finally{client.release();}
   }
   const designPath=/^\/v1\/merchant\/stores\/([a-zA-Z0-9._:-]{3,128})\/design$/.exec(request.pathname);
   if(designPath&&request.method==="PATCH"){
    const input=body(request.body),allowed=new Set(["name","headline","intro","cta","themeId","seoTitle","seoDescription","storeLogoUrl","heroImageUrl","announcement","reason"]);
    if(Object.keys(input).some(k=>!allowed.has(k)))fail("UNKNOWN_DESIGN_FIELD","The storefront design contains an unsupported field.");
    const reason=text(input.reason,"Change reason",500);if(reason.length<12)fail("CHANGE_REASON_REQUIRED","A design change reason of at least 12 characters is required.");
    const client=await pool.connect();let began=false;
    try{
     await client.query("begin");began=true;
     const prior=await client.query("select s.storefront_id,s.tenant_id,s.name,s.theme_id,s.content,s.seo,s.status from commerce.storefronts s join commerce.merchant_tenants t on t.tenant_id=s.tenant_id where s.storefront_id=$1 and (t.owner_account_id=$2 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$2 and m.status='active' and m.role in ('owner','administrator','store-manager'))) for update of s",[designPath[1],accountId]);
     const current=prior.rows[0];if(!current)fail("STOREFRONT_NOT_FOUND","Storefront not found or you do not have design permission.",404);
     const content={...(current.content||{})},seo={...(current.seo||{})};
     const name=Object.hasOwn(input,"name")?text(input.name,"Store name",120):current.name;
     if(Object.hasOwn(input,"headline"))content.headline=text(input.headline,"Hero headline",100);
     if(Object.hasOwn(input,"intro"))content.intro=text(input.intro,"Store introduction",500);
     if(Object.hasOwn(input,"cta"))content.cta=text(input.cta,"Call-to-action",32);
     if(Object.hasOwn(input,"storeLogoUrl")){const value=input.storeLogoUrl===""?"":text(input.storeLogoUrl,"Store logo URL",1000);if(value&&!httpsUrl(value))fail("INVALID_BRAND_IMAGE_URL","Store logo must use an HTTPS image URL.");content.storeLogoUrl=value;}
     if(Object.hasOwn(input,"heroImageUrl")){const value=input.heroImageUrl===""?"":text(input.heroImageUrl,"Hero image URL",1000);if(value&&!httpsUrl(value))fail("INVALID_BRAND_IMAGE_URL","Promotional hero image must use an HTTPS image URL.");content.heroImageUrl=value;}
     if(Object.hasOwn(input,"announcement")){const value=input.announcement===""?"":text(input.announcement,"Announcement",140);content.announcement=value;}
     const themeId=Object.hasOwn(input,"themeId")?input.themeId:(current.theme_id||"lilac");
     if(!["orange","lilac","dark","warm"].includes(themeId))fail("INVALID_THEME","Choose one of the approved storefront themes.");
     if(Object.hasOwn(input,"seoTitle"))seo.title=text(input.seoTitle,"SEO title",70);
     if(Object.hasOwn(input,"seoDescription"))seo.description=text(input.seoDescription,"SEO description",160);
     if(!Object.keys(input).some(k=>["name","headline","intro","cta","themeId","seoTitle","seoDescription","storeLogoUrl","heroImageUrl","announcement"].includes(k)))fail("EMPTY_DESIGN_UPDATE","Change at least one storefront design field.");
     const updated=await client.query("update commerce.storefronts set name=$2,theme_id=$3,content=$4::jsonb,seo=$5::jsonb,updated_at=now() where storefront_id=$1 returning storefront_id as \"storefrontId\",slug,name,subdomain,theme_id as \"themeId\",content,seo,status,updated_at as \"updatedAt\"",
      [current.storefront_id,name,themeId,JSON.stringify(content),JSON.stringify(seo)]);
     await client.query("insert into commerce.merchant_audit_events(audit_id,tenant_id,actor_account_id,action,reason,metadata) values($1,$2,$3,'storefront-design-updated',$4,$5::jsonb)",
      [idFactory(),current.tenant_id,accountId,reason,JSON.stringify({storefrontId:current.storefront_id,before:{name:current.name,themeId:current.theme_id,content:current.content,seo:current.seo},after:updated.rows[0]})]);
     await client.query("commit");began=false;return reply(200,{data:{storefront:updated.rows[0]}});
    }catch(error){if(began){try{await client.query("rollback");}catch{}}throw error;}finally{client.release();}
   }
   if(request.method==="GET"&&request.pathname==="/v1/merchant/marketplace-agreement"){
    const q=await pool.query(`select t.tenant_id as "tenantId",t.legal_business_name as "businessName",t.marketplace_terms_version as "termsVersion",t.marketplace_terms_accepted_at as "acceptedAt",t.marketplace_commission_rate_bps as "commissionRateBps",
      coalesce(c.total_commission_minor,0)::bigint as "commissionAccruedMinor",coalesce(c.total_sales_minor,0)::bigint as "commissionableSalesMinor",coalesce(c.order_count,0)::int as "commissionedOrders",t.default_currency as currency
      from commerce.merchant_tenants t left join lateral (select sum(commission_minor-reversed_minor) as total_commission_minor,sum(eligible_sales_minor) as total_sales_minor,count(*) as order_count from commerce.order_commissions oc where oc.tenant_id=t.tenant_id and oc.status in ('accrued','partially_reversed')) c on true
      where t.owner_account_id=$1 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$1 and m.status='active' and m.role in ('owner','administrator'))
      order by t.created_at desc limit 50`,[accountId]);
    const commissions=await pool.query(`select tenant_id as "tenantId",order_id as "orderId",currency,eligible_sales_minor as "eligibleSalesMinor",rate_basis_points as "rateBasisPoints",commission_minor as "commissionMinor",reversed_minor as "reversedMinor",status,agreement_version as "agreementVersion",created_at as "createdAt" from commerce.order_commissions where tenant_id=any($1::text[]) order by created_at desc limit 200`,[q.rows.map(x=>x.tenantId)]);
    const byTenant=new Map();for(const item of commissions.rows){const list=byTenant.get(item.tenantId)||[];list.push(item);byTenant.set(item.tenantId,list);}
    return reply(200,{data:{terms:{version:MARKETPLACE_TERMS_VERSION,commissionRateBps:MARKETPLACE_COMMISSION_BPS,commissionPercent:2},items:q.rows.map(item=>({...item,commissions:byTenant.get(item.tenantId)||[]}))}});
   }
   if(request.method==="POST"&&request.pathname==="/v1/merchant/marketplace-agreement"){
    const input=body(request.body),tenantId=text(input.tenantId,"Business",128),reason="Merchant explicitly accepted Barkalmo marketplace maintenance commission terms";
    if(input.accepted!==true||input.termsVersion!==MARKETPLACE_TERMS_VERSION)fail("AGREEMENT_ACCEPTANCE_REQUIRED","Review the current agreement and tick the acceptance box to continue.");
    const q=await pool.query(`update commerce.merchant_tenants t set marketplace_terms_version=$3,marketplace_terms_accepted_at=now(),marketplace_terms_accepted_by=$2,marketplace_commission_rate_bps=$4,updated_at=now()
      where t.tenant_id=$1 and t.status='active' and (t.owner_account_id=$2 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$2 and m.status='active' and m.role in ('owner','administrator')))
      returning t.tenant_id as "tenantId",t.marketplace_terms_version as "termsVersion",t.marketplace_terms_accepted_at as "acceptedAt",t.marketplace_commission_rate_bps as "commissionRateBps"`,[tenantId,accountId,MARKETPLACE_TERMS_VERSION,MARKETPLACE_COMMISSION_BPS]);
    if(!q.rows[0])fail("MERCHANT_ACCESS_DENIED","Only the business owner or an authorized administrator can accept this agreement.",403);
    await pool.query("insert into commerce.merchant_audit_events(audit_id,tenant_id,actor_account_id,action,reason,metadata) values($1,$2,$3,'marketplace-commission-agreement-accepted',$4,$5::jsonb)",[idFactory(),tenantId,accountId,reason,JSON.stringify({termsVersion:MARKETPLACE_TERMS_VERSION,commissionRateBps:MARKETPLACE_COMMISSION_BPS,commissionPercent:2})]);
    return reply(200,{data:{agreement:q.rows[0],message:"Marketplace agreement accepted. Your storefront can now be submitted for public review."}});
   }
   if(request.method==="GET"&&request.pathname==="/v1/merchant/business-profile"){
    const q=await pool.query(`select t.tenant_id as "tenantId",t.legal_business_name as "legalBusinessName",t.trading_name as "tradingName",t.country_code as "countryCode",t.default_currency as currency,t.business_description as description,t.business_city as city,t.business_address as address,t.business_latitude as "businessLatitude",t.business_longitude as "businessLongitude",t.publish_business_location as "publishBusinessLocation",t.contact_email as "contactEmail",t.contact_phone as "contactPhone",t.website_url as website,t.logo_url as "logoUrl",t.publish_business_address as "publishBusinessAddress",t.business_latitude as "businessLatitude",t.business_longitude as "businessLongitude",t.publish_business_location as "publishBusinessLocation",t.publish_contact_email as "publishContactEmail",t.publish_contact_phone as "publishContactPhone",t.publish_website as "publishWebsite"
      from commerce.merchant_tenants t
      where t.status='active' and (t.owner_account_id=$1 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$1 and m.status='active' and m.role in ('owner','administrator')))
      order by t.created_at desc limit 50`,[accountId]);
    return reply(200,{data:{items:q.rows}});
   }
   if(request.method==="PATCH"&&request.pathname==="/v1/merchant/business-profile"){
    const input=body(request.body),tenantId=text(input.tenantId,"Business",128),reason=text(input.reason,"Reason for profile change",500);
    if(reason.length<12)fail("CHANGE_REASON_REQUIRED","Explain the profile change in at least 12 characters.");
    const legal=text(input.legalBusinessName,"Legal business name",180),trading=text(input.tradingName,"Trading name",180),country=String(input.countryCode||"").toUpperCase(),currency=String(input.currency||"").toUpperCase();
    const email=text(input.contactEmail,"Business contact email",254).toLowerCase(),phone=text(input.contactPhone,"Business contact phone",32);
    if(!/^[A-Z]{2}$/.test(country))fail("INVALID_COUNTRY","Use a two-letter country code.");
    if(!/^[A-Z]{3}$/.test(currency))fail("INVALID_CURRENCY","Use a three-letter currency code.");
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail("INVALID_EMAIL","Enter a valid business email.");
    const website=input.website?String(input.website).trim():"";if(website&&!httpsUrl(website))fail("INVALID_WEBSITE","Website must begin with https://.");
    const description=String(input.description||"").trim().slice(0,3000),city=String(input.city||"").trim().slice(0,120),address=String(input.address||"").trim().slice(0,300),logo=String(input.logoUrl||"").trim();
    const latitude=input.businessLatitude===null||input.businessLatitude===""||input.businessLatitude===undefined?null:Number(input.businessLatitude),longitude=input.businessLongitude===null||input.businessLongitude===""||input.businessLongitude===undefined?null:Number(input.businessLongitude);
    if((latitude===null)!==(longitude===null)||latitude!==null&&(!Number.isFinite(latitude)||latitude < -90||latitude > 90)||longitude!==null&&(!Number.isFinite(longitude)||longitude < -180||longitude > 180))fail("INVALID_BUSINESS_COORDINATES","Enter valid latitude and longitude together, or leave both blank.");
    if(input.publishBusinessLocation===true&&(latitude===null||longitude===null))fail("BUSINESS_LOCATION_REQUIRED","Set the business map location before publishing it.");
    for(const key of ["publishBusinessAddress","publishBusinessLocation","publishContactEmail","publishContactPhone","publishWebsite"])if(Object.hasOwn(input,key)&&typeof input[key]!=="boolean")fail("INVALID_VISIBILITY_SETTING",key+" must be true or false.");
    if(logo&&!httpsUrl(logo))fail("INVALID_LOGO_URL","Logo URL must begin with https://.");
    const q=await pool.query(`update commerce.merchant_tenants t set legal_business_name=$3,trading_name=$4,country_code=$5,default_currency=$6,business_description=$7,business_city=$8,business_address=$9,contact_email=$10,contact_phone=$11,website_url=nullif($12,''),logo_url=nullif($13,''),publish_business_address=$14,business_latitude=$15,business_longitude=$16,publish_business_location=$17,publish_contact_email=$18,publish_contact_phone=$19,publish_website=$20,updated_at=now()
      where t.tenant_id=$1 and t.status='active' and (t.owner_account_id=$2 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$2 and m.status='active' and m.role in ('owner','administrator')))
      returning t.tenant_id as "tenantId",t.legal_business_name as "legalBusinessName",t.trading_name as "tradingName",t.country_code as "countryCode",t.default_currency as currency,t.business_description as description,t.business_city as city,t.business_address as address,t.business_latitude as "businessLatitude",t.business_longitude as "businessLongitude",t.publish_business_location as "publishBusinessLocation",t.contact_email as "contactEmail",t.contact_phone as "contactPhone",t.website_url as website,t.logo_url as "logoUrl",t.publish_business_address as "publishBusinessAddress",t.business_latitude as "businessLatitude",t.business_longitude as "businessLongitude",t.publish_business_location as "publishBusinessLocation",t.publish_contact_email as "publishContactEmail",t.publish_contact_phone as "publishContactPhone",t.publish_website as "publishWebsite"`,[tenantId,accountId,legal,trading,country,currency,description,city,address,email,phone,website,logo,input.publishBusinessAddress===true,latitude,longitude,input.publishBusinessLocation===true,input.publishContactEmail===true,input.publishContactPhone===true,input.publishWebsite===true]);
    if(!q.rows[0])fail("MERCHANT_ACCESS_DENIED","Only a business owner or administrator can update this business profile.",403);
    await pool.query("insert into commerce.merchant_audit_events(audit_id,tenant_id,actor_account_id,action,reason,metadata) values($1,$2,$3,'merchant-business-profile-updated',$4,$5::jsonb)",[idFactory(),tenantId,accountId,reason,JSON.stringify({updatedFields:["legalBusinessName","tradingName","countryCode","currency","description","city","address","contactEmail","contactPhone","website","logoUrl","publishBusinessAddress","publishBusinessLocation","publishContactEmail","publishContactPhone","publishWebsite"]})]);
    return reply(200,{data:{profile:q.rows[0],message:"Business profile saved."}});
   }
   if(request.method==="GET"&&request.pathname==="/v1/merchant/stores"){
    const {rows}=await pool.query(`
      select s.storefront_id as "storefrontId",s.slug,s.name,s.status,s.subdomain,s.theme_id as "themeId",s.seo,s.content,
             t.tenant_id as "tenantId",t.trading_name as "merchantName",t.country_code as "countryCode",t.default_currency as currency,
             count(distinct p.product_id)::int as "productCount"
        from commerce.storefronts s join commerce.merchant_tenants t on t.tenant_id=s.tenant_id
        left join commerce.products p on p.tenant_id=s.tenant_id and p.storefront_id=s.storefront_id
       where t.owner_account_id=$1 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$1 and m.status='active')
       group by s.storefront_id,t.tenant_id order by s.created_at desc limit 100`,[accountId]);
    return reply(200,{data:{items:rows.map(row=>({...row,publicUrl:row.subdomain?"https://"+row.subdomain+".barkalmo.co.ke":null}))}});
   }
   if(request.method==="POST"&&request.pathname==="/v1/merchant/stores"){
    const input=body(request.body),tenantId=text(input.tenantId,"Merchant business"),name=text(input.name,"Store name"),storeSlug=slug(input.slug);
    const {rows}=await pool.query(`
      insert into commerce.storefronts(storefront_id,tenant_id,slug,name,status,seo)
      select $1,t.tenant_id,$3,$4,'draft',$5::jsonb from commerce.merchant_tenants t
       where t.tenant_id=$2 and t.status='active' and
        (t.owner_account_id=$6 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$6 and m.status='active' and m.role in ('owner','administrator','store-manager')))
      returning storefront_id as "storefrontId",tenant_id as "tenantId",slug,name,status`,[idFactory(),tenantId,storeSlug,name,JSON.stringify({}),accountId]);
    if(!rows[0])fail("MERCHANT_ACCESS_DENIED","An active approved merchant business and storefront permission are required.",403);
    return reply(201,{data:{storefront:rows[0]}});
   }
   const storeSubmit=/^\/v1\/merchant\/stores\/([a-zA-Z0-9._:-]{3,128})\/submit$/.exec(request.pathname);
   if(storeSubmit&&request.method==="POST"){
    const {rows}=await pool.query(`
      update commerce.storefronts s set status='review',updated_at=now()
       from commerce.merchant_tenants t
      where s.storefront_id=$1 and t.tenant_id=s.tenant_id and s.status='draft' and t.status='active'
       and (t.owner_account_id=$2 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$2 and m.status='active' and m.role in ('owner','administrator','store-manager')))
       and t.marketplace_terms_version='2026-11-27-v1' and t.marketplace_terms_accepted_at is not null and t.marketplace_commission_rate_bps=200
      returning s.storefront_id as "storefrontId",s.slug,s.name,s.status`,[storeSubmit[1],accountId]);
    if(!rows[0])fail("STOREFRONT_NOT_SUBMITTABLE","Complete your merchant setup and accept the current 2% marketplace commission agreement before submitting your storefront for public review.",409);
    return reply(200,{data:{storefront:rows[0]}});
   }
   const productSubmit=/^\/v1\/merchant\/products\/([a-zA-Z0-9._:-]{3,128})\/submit$/.exec(request.pathname);
   if(productSubmit&&request.method==="POST"){
    const {rows}=await pool.query(`
      update commerce.products p set status='review',updated_at=now()
       from commerce.merchant_tenants t join commerce.storefronts s on s.tenant_id=t.tenant_id
      where p.product_id=$1 and t.tenant_id=p.tenant_id and s.storefront_id=p.storefront_id and s.status in ('review','published') and p.status='draft' and t.status='active'
       and (t.owner_account_id=$2 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$2 and m.status='active' and m.role in ('owner','administrator','store-manager','catalog-manager')))
      returning p.product_id as "productId",p.name,p.slug,p.status`,[productSubmit[1],accountId]);
    if(!rows[0])fail("PRODUCT_NOT_SUBMITTABLE","Submit the storefront for review first and confirm the product is still a draft.",409);
    return reply(200,{data:{product:rows[0]}});
   }
   const productPath=/^\/v1\/merchant\/stores\/([a-zA-Z0-9._:-]{3,128})\/products$/.exec(request.pathname);
   if(productPath&&request.method==="GET"){
    await pool.query("select commerce.release_expired_inventory_reservations(1000)");
    const {rows}=await pool.query(`
      select p.product_id as "productId",p.storefront_id as "storefrontId",p.name,p.slug,p.description,p.sku,p.currency,p.base_price_minor as "priceMinor",p.image_url as "imageUrl",c.name as "categoryName",coalesce((select array_agg(tag.name order by tag.name) from commerce.product_tag_assignments a join commerce.product_tags tag on tag.tenant_id=a.tenant_id and tag.tag_id=a.tag_id where a.tenant_id=p.tenant_id and a.product_id=p.product_id),'{}'::text[]) as tags,v.variant_id as "variantId",coalesce(v.quantity_on_hand,0) as "stockQuantity",coalesce(v.quantity_on_hand,0) as "availableQuantity",
        coalesce(v.quantity_on_hand,0)+coalesce((select sum(rl.quantity) from commerce.inventory_reservation_lines rl join commerce.inventory_reservations ir on ir.tenant_id=rl.tenant_id and ir.reservation_id=rl.reservation_id where rl.tenant_id=p.tenant_id and rl.variant_id=v.variant_id and ir.status='reserved' and ir.expires_at>now()),0) as "stockOnHand",
        coalesce((select sum(rl.quantity) from commerce.inventory_reservation_lines rl join commerce.inventory_reservations ir on ir.tenant_id=rl.tenant_id and ir.reservation_id=rl.reservation_id where rl.tenant_id=p.tenant_id and rl.variant_id=v.variant_id and ir.status='reserved' and ir.expires_at>now()),0) as "reservedQuantity",
        coalesce(v.track_inventory,false) as "trackInventory",p.status,p.seo,p.updated_at as "updatedAt"
       from commerce.products p join commerce.merchant_tenants t on t.tenant_id=p.tenant_id left join commerce.product_categories c on c.tenant_id=p.tenant_id and c.category_id=p.category_id left join lateral (select pv.variant_id,pv.track_inventory,b.quantity_on_hand from commerce.product_variants pv left join commerce.variant_stock_balances b on b.tenant_id=pv.tenant_id and b.variant_id=pv.variant_id where pv.product_id=p.product_id and pv.tenant_id=p.tenant_id and pv.status='active' order by pv.created_at asc limit 1) v on true
      where p.storefront_id=$1 and (t.owner_account_id=$2 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$2 and m.status='active' and m.role in ('owner','administrator','store-manager','catalog-manager')))
      order by p.updated_at desc limit 200`,[productPath[1],accountId]);
    return reply(200,{data:{items:rows}});
   }
   if(productPath&&request.method==="POST"){
    const input=body(request.body),name=text(input.name,"Product name"),productSlug=slug(input.slug),description=typeof input.description==="string"?input.description.trim().slice(0,5000):"",price=input.priceMinor;
    if(!Number.isSafeInteger(price)||price<0)fail("INVALID_PRICE","Product price must be a non-negative integer in minor currency units.");
    const stockQuantity=input.stockQuantity===undefined?0:input.stockQuantity;
    if(!Number.isSafeInteger(stockQuantity)||stockQuantity<0||stockQuantity>1000000)fail("INVALID_STOCK","Opening stock must be a whole number between 0 and 1,000,000.");
    const seoInput=input.seo&&typeof input.seo==="object"&&!Array.isArray(input.seo)?input.seo:{};
    if(Object.keys(seoInput).some(k=>!["title","description"].includes(k)))fail("INVALID_PRODUCT_SEO","Only SEO title and description are supported.");
    const seo={};
    if(seoInput.title)seo.title=text(seoInput.title,"Product SEO title",70);
    if(seoInput.description)seo.description=text(seoInput.description,"Product SEO description",160);
    const client=await pool.connect();let began=false;
    try{
     await client.query("begin");began=true;const productId=idFactory(),variantId=idFactory(),sku=typeof input.sku==="string"&&input.sku.trim()?input.sku.trim().slice(0,100):"SKU-"+productId.slice(-8);
     const tenant=await client.query("select s.tenant_id,t.default_currency from commerce.storefronts s join commerce.merchant_tenants t on t.tenant_id=s.tenant_id where s.storefront_id=$1 and s.status in ('draft','review','published') and t.status='active' and t.default_currency is not null and (t.owner_account_id=$2 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$2 and m.status='active' and m.role in ('owner','administrator','store-manager','catalog-manager'))) for update of s",[productPath[1],accountId]);
     if(!tenant.rows[0])fail("MERCHANT_ACCESS_DENIED","An active merchant catalogue permission is required.",403);
     let categoryId=null;
     if(input.categoryId){const category=await client.query("select category_id from commerce.product_categories where category_id=$1 and tenant_id=$2 and status='active'",[text(input.categoryId,"Category ID",128),tenant.rows[0].tenant_id]);if(!category.rows[0])fail("INVALID_CATEGORY","Choose a category belonging to this merchant business.");categoryId=category.rows[0].category_id;}
     else if(input.categoryName){const categoryName=text(input.categoryName,"Category name",100);if(categoryName.length<2)fail("INVALID_CATEGORY","Category names must contain at least two characters.");const categorySlug=categoryName.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");if(!categorySlug)fail("INVALID_CATEGORY","Category name must contain letters or numbers.");const category=await client.query("insert into commerce.product_categories(category_id,tenant_id,name,slug,status) values($1,$2,$3,$4,'active') on conflict(tenant_id,slug) do update set name=excluded.name returning category_id",[idFactory(),tenant.rows[0].tenant_id,categoryName,categorySlug]);categoryId=category.rows[0].category_id;}
     const rawTags=input.tags===undefined?[]:input.tags;if(!Array.isArray(rawTags)||rawTags.length>10)fail("INVALID_TAGS","Provide no more than 10 product tags.");
     const tagNames=[...new Set(rawTags.map(x=>text(x,"Product tag",60).toLowerCase()))];
     const {rows}=await client.query("insert into commerce.products(product_id,tenant_id,storefront_id,category_id,name,slug,description,sku,currency,base_price_minor,image_url,status,seo) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'draft',$12::jsonb) returning product_id as \"productId\",tenant_id as \"tenantId\",storefront_id as \"storefrontId\",name,slug,description,currency,base_price_minor as \"priceMinor\",image_url as \"imageUrl\",category_id as \"categoryId\",status",
      [productId,tenant.rows[0].tenant_id,productPath[1],categoryId,name,productSlug,description,sku,tenant.rows[0].default_currency,price,typeof input.imageUrl==="string"&&input.imageUrl.startsWith("https://")?input.imageUrl.trim().slice(0,1000):null,JSON.stringify(seo)]);
     for(const tagName of tagNames){const tagSlug=tagName.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");if(!tagSlug)fail("INVALID_TAGS","Product tags must contain letters or numbers.");const tag=await client.query("insert into commerce.product_tags(tag_id,tenant_id,name,slug) values($1,$2,$3,$4) on conflict(tenant_id,slug) do update set name=excluded.name returning tag_id",[idFactory(),tenant.rows[0].tenant_id,tagName,tagSlug]);await client.query("insert into commerce.product_tag_assignments(tenant_id,product_id,tag_id) values($1,$2,$3) on conflict do nothing",[tenant.rows[0].tenant_id,productId,tag.rows[0].tag_id]);}
     rows[0].categoryName=input.categoryName||null;rows[0].tags=tagNames;
     await client.query("insert into commerce.product_variants(variant_id,tenant_id,product_id,sku,option_values,price_minor,currency,track_inventory,status) values($1,$2,$3,$4,'{}'::jsonb,$5,$6,true,'active')",[variantId,rows[0].tenantId,productId,sku,price,rows[0].currency]);
     if(stockQuantity>0)await client.query("insert into commerce.inventory_movements(movement_id,tenant_id,variant_id,movement_type,quantity_delta,source_reference,note,actor_account_id,occurred_at,recorded_at) values($1,$2,$3,'opening-stock',$4,$5,'Opening stock entered during product creation',$6,now(),now())",[idFactory(),rows[0].tenantId,variantId,stockQuantity,"opening:"+productId,accountId]);
     await client.query("commit");began=false;return reply(201,{data:{product:{...rows[0],variantId,stockQuantity,trackInventory:true}}});
    }catch(error){if(began){try{await client.query("rollback");}catch{}}throw error;}finally{client.release();}
   }
   const stockPath=/^\/v1\/merchant\/products\/([a-zA-Z0-9._:-]{3,128})\/stock$/.exec(request.pathname);
   if(stockPath&&request.method==="POST"){
    const input=body(request.body),delta=input.quantityDelta,reason=text(input.reason,"Stock adjustment reason",500);
    if(!Number.isSafeInteger(delta)||delta===0||Math.abs(delta)>1000000)fail("INVALID_STOCK_ADJUSTMENT","Stock adjustment must be a non-zero whole number up to 1,000,000 units.");
    const client=await pool.connect();let began=false;
    try{
     await client.query("begin");began=true;
     await client.query("select commerce.release_expired_inventory_reservations(1000)");
     const q=await client.query("select p.tenant_id as \"tenantId\",v.variant_id as \"variantId\",coalesce(b.quantity_on_hand,0) as \"stockQuantity\" from commerce.products p join commerce.merchant_tenants t on t.tenant_id=p.tenant_id join commerce.product_variants v on v.product_id=p.product_id and v.tenant_id=p.tenant_id and v.status='active' left join commerce.variant_stock_balances b on b.variant_id=v.variant_id and b.tenant_id=v.tenant_id where p.product_id=$1 and (t.owner_account_id=$2 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$2 and m.status='active' and m.role in ('owner','administrator','store-manager','inventory-manager'))) order by v.created_at asc limit 1 for update of v",[stockPath[1],accountId]);
     const item=q.rows[0];if(!item)fail("PRODUCT_NOT_FOUND","Product or inventory permission not found.",404);
     if(item.stockQuantity+delta<0)fail("INSUFFICIENT_STOCK","This adjustment would make stock negative.",409);
     await client.query("update commerce.product_variants set track_inventory=true where variant_id=$1",[item.variantId]);
     await client.query("insert into commerce.inventory_movements(movement_id,tenant_id,variant_id,movement_type,quantity_delta,source_reference,note,actor_account_id,occurred_at,recorded_at) values($1,$2,$3,'manual-adjustment',$4,$5,$6,$7,now(),now())",[idFactory(),item.tenantId,item.variantId,delta,"manual:"+idFactory(),reason,accountId]);
     const balance=await client.query("select coalesce(quantity_on_hand,0) as \"stockQuantity\" from commerce.variant_stock_balances where tenant_id=$1 and variant_id=$2",[item.tenantId,item.variantId]);
     await client.query("insert into commerce.merchant_audit_events(audit_id,tenant_id,actor_account_id,action,reason,metadata) values($1,$2,$3,'inventory-adjusted',$4,$5::jsonb)",[idFactory(),item.tenantId,accountId,reason,JSON.stringify({productId:stockPath[1],variantId:item.variantId,quantityDelta:delta})]);
     await client.query("commit");began=false;return reply(200,{data:{productId:stockPath[1],variantId:item.variantId,stockQuantity:balance.rows[0]?.stockQuantity??item.stockQuantity+delta}});
    }catch(error){if(began){try{await client.query("rollback");}catch{}}throw error;}finally{client.release();}
   }
   const productMatch=/^\/v1\/merchant\/products\/([a-zA-Z0-9._:-]{3,128})$/.exec(request.pathname);
   if(productMatch&&request.method==="PATCH"){
    const input=body(request.body),fields={},values=[productMatch[1],accountId];
    if(Object.hasOwn(input,"name")){fields.name=text(input.name,"Product name");}
    if(Object.hasOwn(input,"slug")){fields.slug=slug(input.slug);}
    if(Object.hasOwn(input,"description")){if(typeof input.description!=="string")fail("INVALID_INPUT","Description must be text.");fields.description=input.description.trim().slice(0,5000);}
    if(Object.hasOwn(input,"priceMinor")){if(!Number.isSafeInteger(input.priceMinor)||input.priceMinor<0)fail("INVALID_PRICE","Product price must be a non-negative integer in minor units.");fields.base_price_minor=input.priceMinor;}
    if(Object.hasOwn(input,"imageUrl")){if(input.imageUrl!==null&&(typeof input.imageUrl!=="string"||!input.imageUrl.startsWith("https://")))fail("INVALID_IMAGE_URL","Product images must use HTTPS URLs.");fields.image_url=input.imageUrl===null?null:input.imageUrl.trim().slice(0,1000);}
    const allowed=new Set(["name","slug","description","priceMinor","imageUrl"]);if(Object.keys(input).some(k=>!allowed.has(k)))fail("UNKNOWN_FIELD","Only draft product name, slug, description and price can be edited.");
    const keys=Object.keys(fields);if(!keys.length)fail("NO_CHANGES","Provide at least one product change.");
    const sets=keys.map((k,i)=>k+"=$"+(i+3));sets.push("updated_at=now()");
    const {rows}=await pool.query(`
      update commerce.products p set ${sets.join(",")}
       from commerce.merchant_tenants t
      where p.product_id=$1 and t.tenant_id=p.tenant_id and p.status='draft' and t.status='active'
        and (t.owner_account_id=$2 or exists(select 1 from commerce.merchant_memberships m where m.tenant_id=t.tenant_id and m.account_id=$2 and m.status='active' and m.role in ('owner','administrator','store-manager','catalog-manager')))
      returning p.product_id as "productId",p.name,p.slug,p.description,p.currency,p.base_price_minor as "priceMinor",p.image_url as "imageUrl",p.status`,[...values,...keys.map(k=>fields[k])]);
    if(!rows[0])fail("PRODUCT_NOT_EDITABLE","Product not found, not editable, or merchant permission is missing.",404);
    if(Object.hasOwn(fields,"base_price_minor"))await pool.query("update commerce.product_variants set price_minor=$2 where product_id=$1 and status='active'",[rows[0].productId,fields.base_price_minor]);
    return reply(200,{data:{product:rows[0]}});
   }
   return reply(404,{error:{code:"ROUTE_NOT_FOUND",requestId:request.requestId}});
  }catch(error){const inventoryConflict=error.code==="23514"||error.code==="P0002";const status=error.status||(inventoryConflict||error.code==="23505"?409:error.code==="23503"?400:500);const message=String(error.message||"");const safeMessage=message.includes("ACTIVE_RESERVATION_NOT_FOUND")?"Payment cannot be confirmed because this order's stock reservation has expired or been released. Please contact the merchant.":message.includes("ORDER_NOT_PAYABLE")?"A cancelled or returned order cannot be paid.":status===500?"Merchant operation could not be completed.":error.message;return reply(status,{error:{code:inventoryConflict?"INVENTORY_RESERVATION_CONFLICT":error.code||"MERCHANT_API_FAILED",message:safeMessage,requestId:request.requestId}});}
 };
}
