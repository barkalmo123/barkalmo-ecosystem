import {createHash} from "node:crypto";
const fail=(code,message)=>Object.assign(new Error(message),{code});
const safe=(value,name,max)=>{if(typeof value!=="string"||!value.trim()||value.trim().length>max)throw fail("INVALID_NOTIFICATION_"+name.toUpperCase(),name+" is invalid.");return value.trim();};
const safeObject=value=>value&&typeof value==="object"&&!Array.isArray(value)?value:{};

/** Idempotently publishes an in-app notice and an email delivery intent to the shared identity notification outbox. */
export function createSharedNotificationPublisher({pool}={}){
 if(!pool||typeof pool.connect!=="function")throw new TypeError("A PostgreSQL pool is required.");
 return Object.freeze({async publish({accountId,productId,eventType,eventId,title,body,variables={}}={}){
  const account=safe(accountId,"accountId",128),product=safe(productId,"productId",80),type=safe(eventType,"eventType",100),event=safe(eventId,"eventId",180);
  const heading=safe(title,"title",160),message=safe(body,"body",1200),data=safeObject(variables);
  const eventKey=createHash("sha256").update([product,account,type,event].join(":")).digest("hex");
  const client=await pool.connect();
  try{
   await client.query("begin");
   let q=await client.query("insert into identity_private.notifications(event_key,account_id,product_id,event_type,title,body,variables) values($1,$2,$3,$4,$5,$6,$7::jsonb) on conflict(event_key) do nothing returning notification_id",[eventKey,account,product,type,heading,message,JSON.stringify(data)]);
   let notificationId=q.rows?.[0]?.notification_id;
   if(!notificationId){q=await client.query("select notification_id from identity_private.notifications where event_key=$1",[eventKey]);notificationId=q.rows?.[0]?.notification_id;}
   if(!notificationId)throw fail("NOTIFICATION_PUBLISH_FAILED","The shared notification could not be persisted.");
   await client.query("insert into identity_private.notification_delivery_outbox(notification_id,account_id,channel,idempotency_key,template_id,variables) values($1,$2,'email',$3,$4,$5::jsonb) on conflict(notification_id,channel) do nothing",[notificationId,account,eventKey+":email",product.slice(0,40)+"."+type,JSON.stringify(data)]);
   await client.query("commit");
   return Object.freeze({notificationId,eventKey,channels:["in-app","email"],idempotent:true});
  }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release?.();}
 }});
}
