const codeOf=e=>typeof e?.code==="string"&&/^[A-Z0-9_]{3,80}$/.test(e.code)?e.code:"DELIVERY_FAILED";
const copy={
 order_received:o=>({subject:"We received your order",textBody:`Hello ${o.display_name||"there"},\n\nYour order ${o.order_id} from ${o.store_name} has been received. Total: ${o.currency} ${(Number(o.total_minor)/100).toFixed(2)}. Payment is ${o.payment_status}.\n\nSign in to Barkalmo to view your order.`}),
 payment_confirmed:o=>({subject:"Payment confirmed for your order",textBody:`Hello ${o.display_name||"there"},\n\nPayment for order ${o.order_id} from ${o.store_name} has been confirmed.\n\nSign in to Barkalmo to view your order.`}),
 fulfilment_updated:o=>({subject:"Your order status has been updated",textBody:`Hello ${o.display_name||"there"},\n\nYour order ${o.order_id} from ${o.store_name} is now ${String(o.fulfilment_status).replaceAll("_"," ")}.\n\nSign in to Barkalmo to view tracking details.`})
};
export function createCommerceNotificationWorker({pool,sender,clock=()=>new Date(),batchSize=10,maxAttempts=8}={}){
 if(!pool||typeof pool.connect!=="function"||typeof sender!=="function")throw new TypeError("Pool and commerce notification sender are required.");
 if(!Number.isInteger(batchSize)||batchSize<1||batchSize>100||!Number.isInteger(maxAttempts)||maxAttempts<1||maxAttempts>20)throw new TypeError("Worker limits are invalid.");
 async function claim(){
  const c=await pool.connect();try{await c.query("begin");
   await c.query("update commerce.notification_outbox set status='dead',locked_at=null,last_error_code='MAX_ATTEMPTS_EXCEEDED' where status='processing' and locked_at<now()-interval '5 minutes' and attempts >= $1",[maxAttempts]);
   const q=await c.query(`select n.notification_id,n.tenant_id,n.event_type,n.attempts,o.order_id,o.currency,o.total_minor,o.payment_status,o.fulfilment_status,c.email,c.display_name,s.name as store_name,p.phone_e164,p.sms_enabled,p.whatsapp_enabled
    from commerce.notification_outbox n join commerce.orders o on o.tenant_id=n.tenant_id and o.order_id=n.order_id
    join commerce.customers c on c.tenant_id=n.tenant_id and c.customer_id=n.customer_id
    join commerce.storefronts s on s.tenant_id=o.tenant_id and s.storefront_id=o.storefront_id
    left join commerce.customer_notification_preferences p on p.account_id=c.account_id
    where ((n.status in ('queued','failed') and n.available_at<=now()) or (n.status='processing' and n.locked_at<now()-interval '5 minutes')) and n.attempts<$1
      and c.email is not null and length(c.email)>4
    order by n.created_at asc limit $2 for update of n skip locked`,[maxAttempts,batchSize]);
   for(const row of q.rows||[])await c.query("update commerce.notification_outbox set status='processing',attempts=attempts+1,locked_at=now(),last_error_code=null where notification_id=$1",[row.notification_id]);
   await c.query("commit");return (q.rows||[]).map(x=>({...x,attempts:Number(x.attempts)+1}));
  }catch(e){await c.query("rollback").catch(()=>{});throw e;}finally{c.release?.();}
 }
 async function settle(row,result,errorCode){const c=await pool.connect();try{
  if(result)await c.query("update commerce.notification_outbox set status='sent',sent_at=$2,provider_message_id=$3,locked_at=null,last_error_code=null where notification_id=$1 and status='processing'",[row.notification_id,clock().toISOString(),result.messageId||null]);
  else{const delay=row.attempts>=maxAttempts?31536000:Math.min(3600,30*2**Math.max(0,row.attempts-1));await c.query("update commerce.notification_outbox set status=$2,available_at=$3::timestamptz+($4::int*interval '1 second'),locked_at=null,last_error_code=$5 where notification_id=$1 and status='processing'",[row.notification_id,row.attempts>=maxAttempts?"dead":"failed",clock().toISOString(),delay,errorCode]);}
 }finally{c.release?.();}}
 async function runOnce(){const rows=await claim();let sent=0,failed=0;for(const row of rows){try{const render=copy[row.event_type];if(!render)throw Object.assign(new Error("Unsupported event"),{code:"INVALID_TEMPLATE"});const message=render(row);const result=await sender({to:row.email,displayName:row.display_name,...message});await settle(row,result);
   if(row.phone_e164&&/^\+[1-9][0-9]{7,14}$/.test(row.phone_e164)){
    const eventLabel=message.subject;
    const textBody=(message.textBody||"").slice(0,1100);
    if(row.sms_enabled)await pool.query("insert into commerce.notification_channel_outbox(notification_id,channel,destination,payload) values($1,'sms',$2,$3::jsonb) on conflict(notification_id,channel) do nothing",[row.notification_id,row.phone_e164,JSON.stringify({text:textBody})]);
    if(row.whatsapp_enabled)await pool.query("insert into commerce.notification_channel_outbox(notification_id,channel,destination,payload) values($1,'whatsapp',$2,$3::jsonb) on conflict(notification_id,channel) do nothing",[row.notification_id,row.phone_e164,JSON.stringify({orderId:row.order_id,eventLabel,storeName:row.store_name})]);
   }
   sent++;}catch(e){await settle(row,null,codeOf(e));failed++;}}return{claimed:rows.length,sent,failed};}
 return Object.freeze({runOnce});
}
