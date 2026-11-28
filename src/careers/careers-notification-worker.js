const codeOf=e=>typeof e?.code==="string"&&/^[A-Z0-9_]{3,80}$/.test(e.code)?e.code:"DELIVERY_FAILED";
export function createCareersNotificationWorker({pool,sender,clock=()=>new Date(),batchSize=10,maxAttempts=8}={}){
 if(!pool||typeof pool.connect!=="function"||typeof sender!=="function")throw new TypeError("Pool and Careers notification sender are required.");
 if(!Number.isInteger(batchSize)||batchSize<1||batchSize>100||!Number.isInteger(maxAttempts)||maxAttempts<1||maxAttempts>20)throw new TypeError("Worker limits are invalid.");
 async function claim(){
  const client=await pool.connect();try{
   await client.query("begin");
   await client.query("update careers_private.notification_outbox set status='failed',locked_at=null,last_error_code='MAX_ATTEMPTS_EXCEEDED' where status='processing' and locked_at<now()-interval '5 minutes' and attempts >= $1",[maxAttempts]);
   const q=await client.query(`select id,event_key,recipient_email,recipient_name,subject,text_body,workspace_path,attempts
    from careers_private.notification_outbox
    where ((status in ('queued','failed') and available_at<=now()) or (status='processing' and locked_at<now()-interval '5 minutes'))
      and attempts<$1
    order by created_at asc
    limit $2 for update skip locked`,[maxAttempts,batchSize]);
   const rows=q.rows||[];
   for(const row of rows)await client.query("update careers_private.notification_outbox set status='processing',attempts=attempts+1,locked_at=now(),last_error_code=null where id=$1",[row.id]);
   await client.query("commit");return rows.map(row=>({...row,attempts:Number(row.attempts)+1}));
  }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release?.();}
 }
 async function settle(row,{result,errorCode}){
  const client=await pool.connect();try{
   if(result)await client.query("update careers_private.notification_outbox set status='sent',sent_at=$2::timestamptz,provider_message_id=$3,locked_at=null,last_error_code=null where id=$1 and status='processing'",[row.id,clock().toISOString(),result.messageId||null]);
   else{const delay=Math.min(3600,30*Math.pow(2,Math.max(0,row.attempts-1)));await client.query("update careers_private.notification_outbox set status='failed',available_at=$2::timestamptz+($3::int*interval '1 second'),locked_at=null,last_error_code=$4 where id=$1 and status='processing'",[row.id,clock().toISOString(),row.attempts>=maxAttempts?31536000:delay,errorCode]);}
  }finally{client.release?.();}
 }
 async function runOnce(){
  const rows=await claim();let sent=0,failed=0;
  for(const row of rows){try{const delivery={to:row.recipient_email,displayName:row.recipient_name,subject:row.subject,textBody:row.text_body};if(row.workspace_path)delivery.workspacePath=row.workspace_path;const result=await sender(delivery);await settle(row,{result});sent++;}catch(error){await settle(row,{errorCode:codeOf(error)});failed++;}}
  return {claimed:rows.length,sent,failed};
 }
 return Object.freeze({runOnce});
}
