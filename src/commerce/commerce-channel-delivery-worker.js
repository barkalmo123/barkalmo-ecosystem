const errorCode=e=>typeof e?.code==="string"&&/^[A-Z0-9_]{3,80}$/.test(e.code)?e.code:"CHANNEL_DELIVERY_FAILED";
export function createCommerceChannelDeliveryWorker({pool,smsSender,whatsappSender,clock=()=>new Date(),batchSize=10,maxAttempts=8}={}){
 if(!pool||typeof pool.connect!=="function"||(!smsSender&&!whatsappSender))throw new TypeError("Pool and at least one channel sender are required.");
 const senders={sms:smsSender,whatsapp:whatsappSender};
 async function claim(){const c=await pool.connect();try{await c.query("begin");
  await c.query("update commerce.notification_channel_outbox set status='dead',locked_at=null,last_error_code='MAX_ATTEMPTS_EXCEEDED' where status='processing' and locked_at<now()-interval '5 minutes' and attempts >= $1",[maxAttempts]);
  const q=await c.query(`select d.delivery_id,d.notification_id,d.channel,d.destination,d.payload,d.attempts,n.event_type
   from commerce.notification_channel_outbox d join commerce.notification_outbox n on n.notification_id=d.notification_id
   where ((d.status in ('queued','failed') and d.available_at<=now()) or (d.status='processing' and d.locked_at<now()-interval '5 minutes')) and d.attempts<$1
   order by d.created_at limit $2 for update of d skip locked`,[maxAttempts,batchSize]);
  for(const row of q.rows||[])await c.query("update commerce.notification_channel_outbox set status='processing',attempts=attempts+1,locked_at=now(),last_error_code=null where delivery_id=$1",[row.delivery_id]);
  await c.query("commit");return(q.rows||[]).map(x=>({...x,attempts:Number(x.attempts)+1}));
 }catch(e){await c.query("rollback").catch(()=>{});throw e;}finally{c.release?.();}}
 async function settle(row,result,code){const c=await pool.connect();try{
  if(result)await c.query("update commerce.notification_channel_outbox set status='sent',sent_at=$2,provider_message_id=$3,locked_at=null,last_error_code=null where delivery_id=$1 and status='processing'",[row.delivery_id,clock().toISOString(),result.messageId||null]);
  else{const delay=Math.min(3600,30*2**Math.max(0,row.attempts-1));await c.query("update commerce.notification_channel_outbox set status=$2,available_at=$3::timestamptz+($4::int*interval '1 second'),locked_at=null,last_error_code=$5 where delivery_id=$1 and status='processing'",[row.delivery_id,row.attempts>=maxAttempts?"dead":"failed",clock().toISOString(),delay,code]);}
 }finally{c.release?.();}}
 async function runOnce(){const rows=await claim();let sent=0,failed=0,skipped=0;
  for(const row of rows){try{const sender=senders[row.channel];if(typeof sender!=="function"){await settle(row,null,"CHANNEL_NOT_CONFIGURED");skipped++;continue;}
   const p=row.payload||{};const result=row.channel==="sms"?await sender({to:row.destination,text:p.text}):await sender({to:row.destination,orderId:p.orderId,eventLabel:p.eventLabel,storeName:p.storeName});
   await settle(row,result);sent++;
  }catch(e){await settle(row,null,errorCode(e));failed++;}}
  return{claimed:rows.length,sent,failed,skipped};
 }
 return Object.freeze({runOnce});
}
