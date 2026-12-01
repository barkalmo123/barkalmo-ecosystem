import {createInvitationTokenSealer} from "./invitation-token-sealer.js";
const codeOf=e=>typeof e?.code==="string"&&/^[A-Z0-9_]{3,80}$/.test(e.code)?e.code:"DELIVERY_FAILED";
export function createInvitationDeliveryWorker({pool,sealer,sender,appUrl=process.env.BARKALMO_PUBLIC_APP_URL,clock=()=>new Date(),batchSize=10,maxAttempts=8,digitalPathEnabled=process.env.BARKALMO_DIGITAL_EDGE_ENABLED==="true"}={}){
 if(!pool||typeof pool.connect!=="function"||!sealer||typeof sealer.open!=="function"||typeof sender!=="function")throw new TypeError("Pool, invitation token sealer and delivery sender are required.");
 const publicBase=new URL(appUrl);if(publicBase.protocol!=="https:"||publicBase.username||publicBase.password||publicBase.search||publicBase.hash)throw new TypeError("A clean HTTPS invitation app URL is required.");
 if(!Number.isInteger(batchSize)||batchSize<1||batchSize>100||!Number.isInteger(maxAttempts)||maxAttempts<1||maxAttempts>20)throw new TypeError("Worker limits are invalid.");
 async function claim(){
  const client=await pool.connect();try{await client.query("begin");
   await client.query("update identity_private.invitations set status='expired' where status='pending' and expires_at<=now()");
   await client.query("update identity_private.invitation_outbox set status='cancelled',locked_at=null,last_error_code='INVITATION_EXPIRED' where status in ('queued','failed','processing') and invitation_id in (select id from identity_private.invitations where status='expired')");
   const q=await client.query(`select o.id,o.invitation_id,o.account_id,o.delivery_envelope,o.attempts,i.expires_at,a.email,a.display_name
    from identity_private.invitation_outbox o
    join identity_private.invitations i on i.id=o.invitation_id
    join identity_private.accounts a on a.id=o.account_id
    where ((o.status in ('queued','failed') and o.available_at<=now()) or (o.status='processing' and o.locked_at<now()-interval '5 minutes'))
      and o.attempts<$1 and i.status='pending' and i.expires_at>now()
    order by o.created_at asc
    for update of o skip locked limit $2`,[maxAttempts,batchSize]);
   const rows=q.rows||[];for(const row of rows)await client.query("update identity_private.invitation_outbox set status='processing',attempts=attempts+1,locked_at=now(),last_error_code=null where id=$1",[row.id]);
   await client.query("commit");return rows.map(r=>({...r,attempts:Number(r.attempts)+1}));
  }catch(e){await client.query("rollback").catch(()=>{});throw e;}finally{client.release?.();}
 }
 async function settle(row,{sent,errorCode}){
  const client=await pool.connect();try{
   if(sent)await client.query("update identity_private.invitation_outbox set status='sent',sent_at=$2,locked_at=null,last_error_code=null where id=$1 and status='processing'",[row.id,clock().toISOString()]);
   else {const delay=Math.min(3600,30*Math.pow(2,Math.max(0,row.attempts-1)));const exhausted=row.attempts>=maxAttempts;await client.query("update identity_private.invitation_outbox set status='failed',available_at=$2::timestamptz+($3::int * interval '1 second'),locked_at=null,last_error_code=$4 where id=$1 and status='processing'",[row.id,clock().toISOString(),exhausted?31536000:delay,errorCode]);}
  }finally{client.release?.();}
 }
 async function runOnce(){
  const rows=await claim();let sent=0,failed=0;
  for(const row of rows){
   try{
    const token=sealer.open({envelope:row.delivery_envelope,accountId:row.account_id,invitationId:row.invitation_id,expiresAt:new Date(row.expires_at).toISOString()});
    // This path must match the Vite multi-page entry in accept-invitation.html.
    const acceptancePath=digitalPathEnabled?"/digital/accept-invitation.html":"/accept-invitation.html";
    const url=new URL(acceptancePath,publicBase);url.hash=new URLSearchParams({token}).toString();
    await sender({to:row.email,displayName:row.display_name,invitationUrl:url.toString(),expiresAt:new Date(row.expires_at).toISOString()});
    await settle(row,{sent:true});sent++;
   }catch(error){await settle(row,{sent:false,errorCode:codeOf(error)});failed++;}
  }
  return {claimed:rows.length,sent,failed};
 }
 return Object.freeze({runOnce});
}
export function createWorkerSealer({env=process.env}={}){return createInvitationTokenSealer({key:env.BARKALMO_INVITATION_ENCRYPTION_KEY});}
