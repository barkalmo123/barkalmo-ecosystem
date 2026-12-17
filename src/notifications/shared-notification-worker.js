const codeOf=e=>typeof e?.code==="string"&&/^[A-Z0-9_]{3,80}$/.test(e.code)?e.code:"DELIVERY_FAILED";
export function createSharedNotificationWorker({pool,sender,beforeRun=null,clock=()=>new Date(),batchSize=20,maxAttempts=8}={}){
 if(!pool||typeof pool.connect!=="function"||typeof sender!=="function")throw new TypeError("Pool and shared notification sender are required.");
 if(!Number.isInteger(batchSize)||batchSize<1||batchSize>100||!Number.isInteger(maxAttempts)||maxAttempts<1||maxAttempts>20)throw new TypeError("Worker limits are invalid.");
 async function claim(){
  const c=await pool.connect();try{await c.query("begin");
   await c.query("update identity_private.notification_delivery_outbox set status='dead',locked_at=null,last_error_code='MAX_ATTEMPTS_EXCEEDED' where status='processing' and locked_at<now()-interval '5 minutes' and attempts >= $1",[maxAttempts]);
   const q=await c.query(`select d.delivery_id,d.notification_id,d.account_id,d.attempts,d.template_id,d.variables,n.title,n.body,a.email,a.display_name
    from identity_private.notification_delivery_outbox d
    join identity_private.notifications n on n.notification_id=d.notification_id
    join identity_private.accounts a on a.id=d.account_id
    where ((d.status in ('queued','failed') and d.available_at<=now()) or (d.status='processing' and d.locked_at<now()-interval '5 minutes'))
      and d.attempts<$1 and d.channel='email' and a.status='active' and a.email is not null
    order by d.created_at asc limit $2 for update of d skip locked`,[maxAttempts,batchSize]);
   for(const row of q.rows||[])await c.query("update identity_private.notification_delivery_outbox set status='processing',attempts=attempts+1,locked_at=now(),last_error_code=null where delivery_id=$1",[row.delivery_id]);
   await c.query("commit");return(q.rows||[]).map(row=>({...row,attempts:Number(row.attempts)+1}));
  }catch(e){await c.query("rollback").catch(()=>{});throw e;}finally{c.release?.();}
 }
 async function settle(row,result,errorCode){
  const c=await pool.connect();try{
   if(result)await c.query("update identity_private.notification_delivery_outbox set status='sent',sent_at=$2::timestamptz,provider_message_id=$3,locked_at=null,last_error_code=null where delivery_id=$1 and status='processing'",[row.delivery_id,clock().toISOString(),result.messageId||null]);
   else{const delay=Math.min(3600,30*2**Math.max(0,row.attempts-1));await c.query("update identity_private.notification_delivery_outbox set status=$2,available_at=$3::timestamptz+($4::int*interval '1 second'),locked_at=null,last_error_code=$5 where delivery_id=$1 and status='processing'",[row.delivery_id,row.attempts>=maxAttempts?"dead":"failed",clock().toISOString(),delay,errorCode]);}
  }finally{c.release?.();}
 }
 async function runOnce(){if(typeof beforeRun==="function"){try{await beforeRun();}catch{}}const rows=await claim();let sent=0,failed=0;for(const row of rows){try{const result=await sender({to:row.email,displayName:row.display_name,subject:row.title,textBody:row.body,templateId:row.template_id,variables:row.variables||{}});await settle(row,result);sent++;}catch(error){await settle(row,null,codeOf(error));failed++;}}return{claimed:rows.length,sent,failed};}
 return Object.freeze({runOnce});
}
