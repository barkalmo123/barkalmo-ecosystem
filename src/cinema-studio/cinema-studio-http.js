import { createDecipheriv, createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";

const HEADERS = Object.freeze({"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});
const reply = (status, payload) => new Response(JSON.stringify(payload), {status, headers:HEADERS});
const fail = (status, code, message) => reply(status,{error:{code,message}});
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const text = value => typeof value === "string" && value.trim().length > 0;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TYPES = new Set(["movie","video","reel","documentary","music","image","poster"]);
const MAX_GUIDANCE = 24000;

function parseBody(req, maxBytes=65536) {
  if (!(req.body instanceof Uint8Array) || req.body.byteLength > maxBytes) return null;
  try { const value=JSON.parse(new TextDecoder().decode(req.body)); return isObject(value)?value:null; } catch { return null; }
}
function cleanSettings(value) {
  if (!isObject(value)) return {};
  const allowed=["durationSeconds","aspectRatio","genre","language","locationMode","location","country","city","latitude","longitude","weather","timeOfDay","camera","realism","humanStyle","audio","cast","resolution","consent"];
  const out={};
  for (const key of allowed) if (value[key] !== undefined) out[key]=value[key];
  const duration=Number(out.durationSeconds);
  if (!Number.isInteger(duration)||duration<1||duration>7200) throw Object.assign(new Error("Production duration must be between 1 and 7,200 seconds."),{status:400,code:"INVALID_DURATION"});
  out.durationSeconds=duration;
  const limits={aspectRatio:12,genre:80,language:80,locationMode:24,location:240,country:100,city:100,weather:60,timeOfDay:60,camera:120,realism:100,humanStyle:140,audio:1200,cast:2000,resolution:12};
  for(const [key,max] of Object.entries(limits))if(out[key]!==undefined&&out[key]!==null){if(typeof out[key]!=="string"||out[key].length>max)throw Object.assign(new Error("Production setting "+key+" is invalid or too long."),{status:400,code:"INVALID_PRODUCTION_SETTING"});}
  if(out.aspectRatio!==undefined&&!["16:9","9:16","1:1","4:3","3:4"].includes(out.aspectRatio))throw Object.assign(new Error("Aspect ratio is not supported."),{status:400,code:"INVALID_ASPECT_RATIO"});
  if(out.resolution!==undefined&&!["720p","1080p"].includes(out.resolution.toLowerCase()))throw Object.assign(new Error("Output resolution is not supported."),{status:400,code:"INVALID_RESOLUTION"});
  if (out.latitude!==undefined && out.latitude!==null && out.latitude!=="" && (!Number.isFinite(Number(out.latitude))||Number(out.latitude)<-90||Number(out.latitude)>90)) throw Object.assign(new Error("Latitude is invalid."),{status:400,code:"INVALID_LOCATION"});
  if (out.longitude!==undefined && out.longitude!==null && out.longitude!=="" && (!Number.isFinite(Number(out.longitude))||Number(out.longitude)<-180||Number(out.longitude)>180)) throw Object.assign(new Error("Longitude is invalid."),{status:400,code:"INVALID_LOCATION"});
  if(out.latitude!==undefined&&out.latitude!==null&&out.latitude!=="")out.latitude=Number(out.latitude);
  if(out.longitude!==undefined&&out.longitude!==null&&out.longitude!=="")out.longitude=Number(out.longitude);
  return out;
}
function validateDocxArchive(bytes) {
  if(bytes.byteLength<22)return false;
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let eocd=-1;
  for(let i=Math.max(0,bytes.byteLength-65557);i<=bytes.byteLength-22;i++)if(view.getUint32(i,true)===0x06054b50)eocd=i;
  if(eocd<0)return false;
  const entries=view.getUint16(eocd+10,true),centralSize=view.getUint32(eocd+12,true),centralOffset=view.getUint32(eocd+16,true);
  if(!entries||entries>5000||centralSize>2*1024*1024||centralOffset+centralSize>bytes.byteLength)return false;
  let offset=centralOffset,totalUncompressed=0,hasDocument=false;
  for(let index=0;index<entries;index++){
    if(offset+46>bytes.byteLength||view.getUint32(offset,true)!==0x02014b50)return false;
    const uncompressed=view.getUint32(offset+24,true),nameLength=view.getUint16(offset+28,true),extraLength=view.getUint16(offset+30,true),commentLength=view.getUint16(offset+32,true);
    if(uncompressed===0xffffffff||nameLength<1||offset+46+nameLength+extraLength+commentLength>bytes.byteLength)return false;
    const name=new TextDecoder().decode(bytes.subarray(offset+46,offset+46+nameLength));
    if(name.startsWith("/")||name.split("/").includes(".."))return false;
    if(name==="word/document.xml")hasDocument=true;
    totalUncompressed+=uncompressed;if(totalUncompressed>20*1024*1024)return false;
    offset+=46+nameLength+extraLength+commentLength;
  }
  return hasDocument;
}
function unsealPaystackCredentials(row,env) {
  const secret=env.BARKALMO_PAYMENT_CREDENTIALS_ENCRYPTION_KEY;
  if(typeof secret!=="string"||!/^[a-f0-9]{64}$/i.test(secret))throw Object.assign(new Error("Central payment credential encryption is not configured."),{status:503,code:"PAYMENT_ENCRYPTION_NOT_CONFIGURED"});
  if(!row.credentials_ciphertext||row.credential_key_version!==1)throw Object.assign(new Error("The selected Barkalmo payment account has no verified credentials."),{status:409,code:"PAYMENT_CREDENTIALS_MISSING"});
  const decipher=createDecipheriv("aes-256-gcm",Buffer.from(secret,"hex"),Buffer.from(row.credentials_iv,"base64"));
  decipher.setAuthTag(Buffer.from(row.credentials_auth_tag,"base64"));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(row.credentials_ciphertext,"base64")),decipher.final()]).toString("utf8"));
}
export function normalizeKenyanPhone(value) {
  if(!text(value))return null;
  const digits=value.replace(/\D/g,"");
  const normalized=digits.startsWith("0")?"254"+digits.slice(1):digits.startsWith("254")?digits:"254"+digits;
  return /^254(?:7|1)\d{8}$/.test(normalized)?"+"+normalized:null;
}
export function verifyPaystackSignature(raw,signature,secretKey) {
  if(!(raw instanceof Uint8Array)||typeof signature!=="string"||!/^[0-9a-f]{128}$/i.test(signature)||!text(secretKey))return false;
  const expected=createHmac("sha512",secretKey).update(raw).digest();
  let supplied;try{supplied=Buffer.from(signature,"hex");}catch{return false;}
  return supplied.length===expected.length&&timingSafeEqual(supplied,expected);
}
function providerConfigurationReady(env,productionType="video",hasReference=false) {
  const cinemaStorageKeys=["BARKALMO_CINEMA_S3_ENDPOINT","BARKALMO_CINEMA_S3_REGION","BARKALMO_CINEMA_S3_BUCKET","BARKALMO_CINEMA_S3_ACCESS_KEY_ID","BARKALMO_CINEMA_S3_SECRET_ACCESS_KEY"],sharedStorageKeys=["BARKALMO_WEBSITE_ASSET_S3_ENDPOINT","BARKALMO_WEBSITE_ASSET_S3_REGION","BARKALMO_WEBSITE_ASSET_S3_BUCKET","BARKALMO_WEBSITE_ASSET_S3_ACCESS_KEY_ID","BARKALMO_WEBSITE_ASSET_S3_SECRET_ACCESS_KEY"];
  const hasCinemaStorage=cinemaStorageKeys.some(key=>text(env[key])),storageKeys=hasCinemaStorage?cinemaStorageKeys:sharedStorageKeys,privateBucket=hasCinemaStorage?env.BARKALMO_CINEMA_S3_BUCKET_PRIVATE:env.BARKALMO_WEBSITE_ASSET_BUCKET_PRIVATE;
  let moderationUrl=null,storageUrl=null;
  try{moderationUrl=new URL(env.BARKALMO_CINEMA_MODERATION_URL||"");}catch{}
  try{storageUrl=new URL(env[storageKeys[0]]||"");}catch{}
  const modelId=productionType==="image"?(hasReference?(env.BARKALMO_CINEMA_FAL_IMAGE_REFERENCE_MODEL_ID||"fal-ai/nano-banana-2/edit"):(env.BARKALMO_CINEMA_FAL_IMAGE_MODEL_ID||"fal-ai/nano-banana-2")):(hasReference?(env.BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_MODEL_ID||"fal-ai/wan/v2.7/reference-to-video"):(env.BARKALMO_CINEMA_FAL_VIDEO_MODEL_ID||env.BARKALMO_CINEMA_FAL_MODEL_ID||"fal-ai/wan/v2.7/text-to-video"));
  const modelValid=typeof modelId==="string"&&/^([a-z0-9-]+)\/([a-z0-9._-]+)(?:\/([a-z0-9._-]+))*$/i.test(modelId);
  const moderationValid=moderationUrl?.protocol==="https:"&&!moderationUrl.username&&!moderationUrl.password;
  const storageValid=storageUrl?.protocol==="https:"&&!storageUrl.username&&!storageUrl.password;
  const optionalFields=["BARKALMO_CINEMA_FAL_PROMPT_FIELD","BARKALMO_CINEMA_FAL_DURATION_FIELD","BARKALMO_CINEMA_FAL_ASPECT_RATIO_FIELD","BARKALMO_CINEMA_FAL_REFERENCE_IMAGE_FIELD","BARKALMO_CINEMA_FAL_RESOLUTION_FIELD","BARKALMO_CINEMA_FAL_AUDIO_URL_FIELD","BARKALMO_CINEMA_FAL_GENERATE_AUDIO_FIELD","BARKALMO_CINEMA_FAL_IMAGE_PROMPT_FIELD","BARKALMO_CINEMA_FAL_IMAGE_DURATION_FIELD","BARKALMO_CINEMA_FAL_IMAGE_ASPECT_RATIO_FIELD","BARKALMO_CINEMA_FAL_IMAGE_REFERENCE_FIELD","BARKALMO_CINEMA_FAL_IMAGE_RESOLUTION_FIELD","BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_PROMPT_FIELD","BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_DURATION_FIELD","BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_ASPECT_RATIO_FIELD","BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_IMAGE_FIELD","BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_RESOLUTION_FIELD","BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_AUDIO_URL_FIELD","BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_GENERATE_AUDIO_FIELD","BARKALMO_CINEMA_FAL_IMAGE_REFERENCE_PROMPT_FIELD","BARKALMO_CINEMA_FAL_IMAGE_REFERENCE_ASPECT_RATIO_FIELD","BARKALMO_CINEMA_FAL_IMAGE_REFERENCE_FIELD","BARKALMO_CINEMA_FAL_IMAGE_REFERENCE_RESOLUTION_FIELD","BARKALMO_CINEMA_FAL_SAFETY_FIELD","BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_SAFETY_FIELD","BARKALMO_CINEMA_FAL_IMAGE_SAFETY_FIELD","BARKALMO_CINEMA_FAL_IMAGE_REFERENCE_SAFETY_FIELD"];
  const fieldsValid=optionalFields.every(key=>!text(env[key])||/^[a-z][a-z0-9_]{0,63}$/i.test(env[key]));
  return Boolean(text(env.BARKALMO_CINEMA_FAL_API_KEY)&&modelValid&&fieldsValid&&storageValid&&
    privateBucket==="true"&&storageKeys.every(key=>text(env[key]))&&
    moderationValid&&text(env.BARKALMO_CINEMA_MODERATION_TOKEN));
}
function providerReady(env,productionType="video",hasReference=false){return env.BARKALMO_CINEMA_PRODUCTION_ENABLED==="true"&&providerConfigurationReady(env,productionType,hasReference);}
async function processPaystackWebhook({pool,env,fetchImpl,req}) {
  const raw=req.body;
  if(!(raw instanceof Uint8Array)||raw.byteLength>256000)return fail(413,"WEBHOOK_PAYLOAD_TOO_LARGE","Payment notification payload is too large.");
  let event;try{event=JSON.parse(new TextDecoder().decode(raw));}catch{return fail(400,"INVALID_WEBHOOK_PAYLOAD","Payment notification payload is invalid.");}
  const reference=event?.data?.reference;
  if(!text(reference)||!text(event?.event))return fail(400,"INVALID_WEBHOOK_EVENT","Payment notification is missing its event or reference.");
  const checkoutQuery=await pool.query("select * from public.cinema_payment_checkouts where provider_reference=$1 limit 1",[reference]);
  if(!checkoutQuery.rowCount)return reply(200,{received:true});
  const checkout=checkoutQuery.rows[0];
  const accountQuery=await pool.query("select * from billing_private.platform_payment_accounts where account_id=$1 and provider='paystack'",[checkout.provider_account_id]);
  if(!accountQuery.rowCount)return fail(503,"PAYMENT_ACCOUNT_UNAVAILABLE","The Barkalmo payment account is unavailable.");
  const credentials=unsealPaystackCredentials(accountQuery.rows[0],env);
  const signature=req.headers?.get?.("x-paystack-signature");
  if(!verifyPaystackSignature(raw,signature,credentials.secretKey))return fail(401,"INVALID_WEBHOOK_SIGNATURE","Payment notification signature verification failed.");
  let verified=null;
  if(event.event==="charge.success"){
    let response;
    try{response=await fetchImpl("https://api.paystack.co/transaction/verify/"+encodeURIComponent(reference),{method:"GET",headers:{authorization:"Bearer "+credentials.secretKey,accept:"application/json"},signal:AbortSignal.timeout(15000)});}catch{return fail(503,"PAYMENT_VERIFICATION_UNAVAILABLE","The payment could not be verified right now.");}
    const data=await response.json().catch(()=>null);
    if(!response.ok||data?.status!==true||data?.data?.status!=="success")return fail(409,"PAYMENT_NOT_CONFIRMED","The payment provider has not confirmed a successful payment.");
    verified=data.data;
    if(verified.reference!==reference||Number(verified.amount)!==Number(checkout.amount_minor)||String(verified.currency).toUpperCase()!==String(checkout.currency).trim().toUpperCase())return fail(409,"PAYMENT_DETAILS_MISMATCH","The confirmed payment does not match the expected amount and currency.");
  }
  const eventId=event.event+":"+reference,payloadHash=createHash("sha256").update(raw).digest("hex"),client=await pool.connect();
  try{
    await client.query("begin");
    const inserted=await client.query("insert into public.cinema_payment_webhook_events(provider,event_id,provider_reference,payload_hash,status) values('paystack',$1,$2,$3,'received') on conflict(provider,event_id) do nothing returning id",[eventId,reference,payloadHash]);
    if(!inserted.rowCount){await client.query("commit");return reply(200,{received:true,duplicate:true});}
    const locked=await client.query("select * from public.cinema_payment_checkouts where provider_reference=$1 for update",[reference]);
    if(!locked.rowCount){await client.query("update public.cinema_payment_webhook_events set status='ignored',processed_at=now() where id=$1",[inserted.rows[0].id]);await client.query("commit");return reply(200,{received:true});}
    const current=locked.rows[0];
    if(current.status==="paid"){await client.query("update public.cinema_payment_webhook_events set status='processed',processed_at=now() where id=$1",[inserted.rows[0].id]);await client.query("commit");return reply(200,{received:true,alreadyPaid:true});}
    if(event.event==="charge.success"&&verified){
      const plan=await client.query("select billing_interval from public.cinema_plan_entitlements where plan_key=$1",[current.plan_key]);
      if(!plan.rowCount){await client.query("rollback");return fail(409,"PAYMENT_PLAN_MISSING","The purchased plan no longer exists.");}
      await client.query("update public.cinema_payment_checkouts set status='paid',paid_at=coalesce(paid_at,now()),updated_at=now(),provider_payload=$2::jsonb where id=$1",[current.id,JSON.stringify({event:event.event,channel:verified.channel,status:verified.status,paidAt:verified.paid_at||null})]);
      await client.query("insert into public.cinema_account_entitlements(account_id,plan_key,status,source,payment_reference,starts_at,ends_at,metadata,updated_at) values($1,$2,'active','payment',$3,now(),now()+case when $4='year' then interval '1 year' else interval '1 month' end,$5::jsonb,now()) on conflict(account_id) do update set plan_key=excluded.plan_key,status='active',source='payment',payment_reference=excluded.payment_reference,starts_at=case when cinema_account_entitlements.plan_key=excluded.plan_key and cinema_account_entitlements.status='active' and cinema_account_entitlements.ends_at>now() then cinema_account_entitlements.starts_at else now() end,ends_at=(case when cinema_account_entitlements.plan_key=excluded.plan_key and cinema_account_entitlements.status='active' and cinema_account_entitlements.ends_at>now() then cinema_account_entitlements.ends_at else now() end)+case when $4='year' then interval '1 year' else interval '1 month' end,metadata=excluded.metadata,updated_at=now()",[current.account_id,current.plan_key,reference,current.billing_interval,JSON.stringify({provider:"paystack",checkoutId:current.id,amountMinor:current.amount_minor,currency:current.currency})]);
      await client.query("update public.cinema_payment_webhook_events set status='processed',processed_at=now() where id=$1",[inserted.rows[0].id]);
    }else if(event.event==="charge.failed"){
      if(current.status!=="paid")await client.query("update public.cinema_payment_checkouts set status='failed',updated_at=now() where id=$1",[current.id]);
      await client.query("update public.cinema_payment_webhook_events set status='processed',processed_at=now() where id=$1",[inserted.rows[0].id]);
    }else{
      await client.query("update public.cinema_payment_webhook_events set status='ignored',processed_at=now() where id=$1",[inserted.rows[0].id]);
    }
    await client.query("commit");return reply(200,{received:true});
  }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
}

export function createCinemaStudioDispatch({pool,env=process.env,idFactory=randomUUID,resolveAccess,storage=null,scanner=null,fetchImpl=fetch}={}) {
  if (!pool || typeof pool.query!=="function" || typeof pool.connect!=="function") throw new TypeError("Cinema Studio requires the shared PostgreSQL pool.");
  if (typeof resolveAccess!=="function") throw new TypeError("Cinema Studio requires the ecosystem access resolver.");
  return async function dispatch(route, req) {
    if(route?.id==="cinema-studio-payments-webhook"&&req.pathname==="/api/v1/cinema/payments/paystack/webhook"&&req.method==="POST"){try{return await processPaystackWebhook({pool,env,fetchImpl,req});}catch(error){return fail(error.status||500,error.code||"PAYMENT_WEBHOOK_FAILED","Payment notification could not be processed.");}}
    if (route?.id!=="cinema-studio-api") return fail(404,"NOT_FOUND","The requested Cinema Studio resource was not found.");
    const actor=req.identity?.subject;
    if (!text(actor)||!UUID.test(actor)) return fail(401,"AUTHENTICATION_REQUIRED","Sign in to use Cinema Studio.");
    const path=req.pathname||"";
    try {
      const cancelMatch=path.match(/^\/api\/v1\/cinema\/jobs\/([0-9a-f-]{36})\/cancel$/i);
      if(cancelMatch&&req.method==="POST"){
        const jobId=cancelMatch[1];
        const found=await pool.query("select id,project_id,owner_id,provider_job_id,status,reserved_credits,metadata from public.cinema_generation_jobs where id=$1 and owner_id=$2",[jobId,actor]);
        if(!found.rowCount)return fail(404,"JOB_NOT_FOUND","Generation job not found.");
        const job=found.rows[0];
        if(["succeeded","failed","cancelled","refunded"].includes(job.status))return reply(200,{data:{id:job.id,status:job.status,alreadyTerminal:true}});
        if(!job.provider_job_id){
          if(job.status!=="reserved")return fail(409,"CANCELLATION_NOT_SAFE","This job is being submitted to the provider. Refresh its status before cancelling.");
          const client=await pool.connect();
          try{await client.query("begin");const locked=await client.query("select id,status,reserved_credits from public.cinema_generation_jobs where id=$1 and owner_id=$2 for update",[jobId,actor]);if(!locked.rowCount){await client.query("rollback");return fail(404,"JOB_NOT_FOUND","Generation job not found.");}if(locked.rows[0].status!=="reserved"){await client.query("rollback");return fail(409,"CANCELLATION_NOT_SAFE","The provider submission has already started.");}const credits=Number(locked.rows[0].reserved_credits||0);if(credits>0)await client.query("insert into public.cinema_credit_ledger(owner_id,job_id,entry_type,credits,metadata) values($1,$2,'release',$3,$4::jsonb)",[actor,jobId,credits,JSON.stringify({reason:"user_cancelled_before_submission"})]);await client.query("update public.cinema_generation_jobs set status='cancelled',error_code='USER_CANCELLED',updated_at=now() where id=$1",[jobId]);await client.query("update public.cinema_projects set status=case when exists(select 1 from public.cinema_generation_jobs where project_id=$1 and status in ('reserved','queued','running')) then 'generating' else 'draft' end,updated_at=now() where id=$1",[job.project_id]);await client.query("commit");return reply(200,{data:{id:jobId,status:"cancelled",creditsReleased:credits}});}catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
        }
        const cancelUrl=typeof job.metadata?.cancelUrl==="string"?job.metadata.cancelUrl.trim():"";
        let target;try{target=new URL(cancelUrl||"");}catch{return fail(409,"CANCEL_URL_MISSING","The provider did not return a safe cancellation URL for this job.");}
        if(target.protocol!=="https:"||target.hostname!=="queue.fal.run"||target.username||target.password)return fail(409,"CANCEL_URL_UNTRUSTED","The provider cancellation URL is not trusted.");
        const cancelResponse=await fetchImpl(target.toString(),{method:"PUT",headers:{authorization:"Key "+env.BARKALMO_CINEMA_FAL_API_KEY,accept:"application/json"},signal:AbortSignal.timeout(15000)});
        const cancelData=await cancelResponse.json().catch(()=>null);
        if(cancelData?.status==="ALREADY_COMPLETED")return fail(409,"JOB_ALREADY_COMPLETED","The provider has already completed this job. Refresh its status.");
        if(cancelData?.status==="NOT_FOUND")return fail(409,"PROVIDER_JOB_NOT_FOUND","The provider could not find this job. It has not been marked cancelled.");
        if(!cancelResponse.ok||!["OK","CANCELLATION_REQUESTED"].includes(cancelData?.status))return fail(502,"PROVIDER_CANCEL_FAILED","The provider did not confirm cancellation.");
        const client=await pool.connect();
        try{await client.query("begin");const locked=await client.query("select id,project_id,status,reserved_credits from public.cinema_generation_jobs where id=$1 and owner_id=$2 for update",[jobId,actor]);if(!locked.rowCount){await client.query("rollback");return fail(404,"JOB_NOT_FOUND","Generation job not found.");}if(["succeeded","failed","cancelled","refunded"].includes(locked.rows[0].status)){await client.query("rollback");return reply(200,{data:{id:jobId,status:locked.rows[0].status,alreadyTerminal:true}});}if(cancelData.status==="OK"){const credits=Number(locked.rows[0].reserved_credits||0);if(credits>0)await client.query("insert into public.cinema_credit_ledger(owner_id,job_id,entry_type,credits,metadata) values($1,$2,'release',$3,$4::jsonb)",[actor,jobId,credits,JSON.stringify({reason:"provider_cancelled_before_execution"})]);await client.query("update public.cinema_generation_jobs set status='cancelled',error_code='USER_CANCELLED',updated_at=now() where id=$1",[jobId]);await client.query("update public.cinema_projects set status=case when exists(select 1 from public.cinema_generation_jobs where project_id=$1 and status in ('reserved','queued','running')) then 'generating' else 'draft' end,updated_at=now() where id=$1",[locked.rows[0].project_id]);await client.query("commit");return reply(200,{data:{id:jobId,status:"cancelled",creditsReleased:credits}});}await client.query("update public.cinema_generation_jobs set metadata=metadata||jsonb_build_object('cancelRequested',true),updated_at=now() where id=$1",[jobId]);await client.query("commit");return reply(202,{data:{id:jobId,status:"cancellation_requested",message:"Cancellation was requested. Credits remain reserved until the provider confirms the final outcome."}});}catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
      }
      if(path==="/api/v1/cinema/checkout"&&req.method==="POST"){
        if(!providerReady(env))return fail(503,"GENERATION_NOT_READY","Premium checkout is paused until Cinema Studio generation is enabled and production-tested.");
        const body=parseBody(req,24000);
        if(!body||!text(body.planKey)||!text(body.idempotencyKey)||!/^[a-zA-Z0-9_-]{8,80}$/.test(body.idempotencyKey))return fail(400,"INVALID_CHECKOUT_REQUEST","Choose a plan and provide a valid checkout idempotency key.");
        const plan=await pool.query("select * from public.cinema_plan_entitlements where plan_key=$1 and enabled=true",[body.planKey]);
        if(!plan.rowCount||Number(plan.rows[0].price_amount)<=0)return fail(409,"PLAN_NOT_PURCHASABLE","The selected plan is not available for purchase.");
        const planRow=plan.rows[0],currency=String(planRow.currency).trim().toUpperCase();
        if(currency!=="KES")return fail(409,"UNSUPPORTED_PLAN_CURRENCY","Cinema Studio checkout currently supports KES plans only.");
        const account=await pool.query("select * from billing_private.platform_payment_accounts where provider='paystack' and enabled=true and is_default=true and verification_status='verified' limit 1");
        if(!account.rowCount)return fail(503,"PAYMENT_ACCOUNT_NOT_READY","Barkalmo secure payment collection is not configured yet.");
        const paymentAccount=account.rows[0];
        if(String(paymentAccount.currency).trim().toUpperCase()!==currency)return fail(409,"PAYMENT_CURRENCY_MISMATCH","The configured Barkalmo payment account does not support this plan currency.");
        const existing=await pool.query("select id,provider_reference,status,checkout_url,display_text,amount_minor,currency,plan_key from public.cinema_payment_checkouts where account_id=$1 and idempotency_key=$2",[actor,body.idempotencyKey]);
        if(existing.rowCount){const row=existing.rows[0];return reply(200,{data:{id:row.id,reference:row.provider_reference,status:row.status,checkoutUrl:row.checkout_url,displayText:row.display_text,amount:Number(row.amount_minor)/100,currency:String(row.currency).trim(),planKey:row.plan_key}});}
        const user=await pool.query("select email,email_confirmed_at from auth.users where id=$1",[actor]);
        if(!text(user.rows?.[0]?.email)||!user.rows?.[0]?.email_confirmed_at)return fail(409,"ACCOUNT_EMAIL_REQUIRED","Confirm your Barkalmo account email before checkout.");
        const useMpesa=body.paymentMethod==="mpesa"||paymentAccount.method==="mpesa_till_stk";
        const phone=useMpesa?normalizeKenyanPhone(body.phone):null;
        if(useMpesa&&!phone)return fail(400,"INVALID_MPESA_PHONE","Enter a valid Kenyan Safaricom M-PESA number.");
        const amountMinor=Math.round(Number(planRow.price_amount)*100);
        if(!Number.isSafeInteger(amountMinor)||amountMinor<100)return fail(400,"INVALID_PLAN_PRICE","The configured plan price is invalid.");
        const reference="barkalmo_cinema_"+idFactory().replace(/-/g,"");
        const inserted=await pool.query("insert into public.cinema_payment_checkouts(account_id,plan_key,billing_interval,provider,provider_account_id,provider_reference,idempotency_key,amount_minor,currency,mobile_money_phone,status,expires_at) values($1,$2,$3,'paystack',$4,$5,$6,$7,$8,$9,'initiating',now()+$10::interval) on conflict(account_id,idempotency_key) do nothing returning id",[actor,planRow.plan_key,planRow.billing_interval,paymentAccount.account_id,reference,body.idempotencyKey,amountMinor,currency,phone,useMpesa?"5 minutes":"30 minutes"]);
        if(!inserted.rowCount){const prior=await pool.query("select id,provider_reference,status,checkout_url,display_text,amount_minor,currency,plan_key from public.cinema_payment_checkouts where account_id=$1 and idempotency_key=$2",[actor,body.idempotencyKey]);const row=prior.rows[0];return reply(200,{data:{id:row.id,reference:row.provider_reference,status:row.status,checkoutUrl:row.checkout_url,displayText:row.display_text,amount:Number(row.amount_minor)/100,currency:String(row.currency).trim(),planKey:row.plan_key}});}
        let credentials,paystackResponse,paystackData;
        try{
          credentials=unsealPaystackCredentials(paymentAccount,env);
          const chargeBody=useMpesa?{email:user.rows[0].email,amount:amountMinor,currency,reference,mobile_money:{phone,provider:"mpesa"},metadata:{cinema_account_id:actor,cinema_plan_key:planRow.plan_key,cinema_checkout_id:inserted.rows[0].id}}:{email:user.rows[0].email,amount:amountMinor,currency,reference,callback_url:env.BARKALMO_CINEMA_PAYSTACK_CALLBACK_URL||"https://barkalmo.co.ke/digital/cinema-studio/",channels:["card"],metadata:{cinema_account_id:actor,cinema_plan_key:planRow.plan_key,cinema_checkout_id:inserted.rows[0].id}};
          const endpoint=useMpesa?"https://api.paystack.co/charge":"https://api.paystack.co/transaction/initialize";
          paystackResponse=await fetchImpl(endpoint,{method:"POST",headers:{authorization:"Bearer "+credentials.secretKey,"content-type":"application/json",accept:"application/json"},body:JSON.stringify(chargeBody),signal:AbortSignal.timeout(20000)});
          paystackData=await paystackResponse.json().catch(()=>null);
          if(!paystackResponse.ok||paystackData?.status!==true)throw Object.assign(new Error("Barkalmo could not start the secure payment request."),{status:502,code:"PAYMENT_INITIALIZATION_FAILED"});
        }catch(error){
          await pool.query("update public.cinema_payment_checkouts set status='failed',updated_at=now(),provider_payload=$2::jsonb where id=$1",[inserted.rows[0].id,JSON.stringify({errorCode:error.code||"PAYMENT_INITIALIZATION_FAILED"})]);
          throw error;
        }
        const data=paystackData.data||{},checkoutUrl=text(data.authorization_url)?data.authorization_url:null,displayText=text(data.display_text)?data.display_text:null;
        if(!useMpesa&&!checkoutUrl){await pool.query("update public.cinema_payment_checkouts set status='failed',updated_at=now() where id=$1",[inserted.rows[0].id]);return fail(502,"PAYMENT_LINK_MISSING","Secure checkout did not return a payment link.");}
        await pool.query("update public.cinema_payment_checkouts set status='pending',checkout_url=$2,display_text=$3,provider_payload=$4::jsonb,updated_at=now() where id=$1",[inserted.rows[0].id,checkoutUrl,displayText,JSON.stringify({status:data.status||"pending",channel:data.channel||null})]);
        return reply(200,{data:{id:inserted.rows[0].id,reference,status:"pending",checkoutUrl,displayText,amount:amountMinor/100,currency,planKey:planRow.plan_key,paymentMethod:useMpesa?"mobile_money":"hosted_checkout"}});
      }
      const checkoutStatus=/^\/api\/v1\/cinema\/checkout\/([a-zA-Z0-9_-]{8,100})$/.exec(path);
      if(checkoutStatus&&req.method==="GET"){
        const q=await pool.query("select id,account_id,provider_account_id,provider_reference as reference,status,checkout_url as \"checkoutUrl\",display_text as \"displayText\",amount_minor as \"amountMinor\",currency,plan_key as \"planKey\",billing_interval as \"billingInterval\",created_at as \"createdAt\",paid_at as \"paidAt\" from public.cinema_payment_checkouts where provider_reference=$1 and account_id=$2",[checkoutStatus[1],actor]);
        if(!q.rowCount)return fail(404,"CHECKOUT_NOT_FOUND","Payment checkout not found.");
        let row=q.rows[0];
        if(row.status==="pending"&&Date.now()-new Date(row.createdAt).getTime()>180000){
          const account=await pool.query("select * from billing_private.platform_payment_accounts where account_id=$1 and provider='paystack'",[row.provider_account_id]);
          if(account.rowCount){
            const credentials=unsealPaystackCredentials(account.rows[0],env);
            try{
              const response=await fetchImpl("https://api.paystack.co/transaction/verify/"+encodeURIComponent(row.reference),{headers:{authorization:"Bearer "+credentials.secretKey,accept:"application/json"},signal:AbortSignal.timeout(15000)});
              const verified=await response.json().catch(()=>null);
              if(response.ok&&verified?.status===true&&verified.data?.status==="success"&&verified.data.reference===row.reference&&Number(verified.data.amount)===Number(row.amountMinor)&&String(verified.data.currency).toUpperCase()===String(row.currency).trim().toUpperCase()){
                const client=await pool.connect();
                try{
                  await client.query("begin");
                  const locked=await client.query("select * from public.cinema_payment_checkouts where id=$1 for update",[row.id]);
                  if(locked.rowCount&&locked.rows[0].status!=="paid"){
                    const current=locked.rows[0];
                    await client.query("update public.cinema_payment_checkouts set status='paid',paid_at=coalesce(paid_at,now()),updated_at=now(),provider_payload=$2::jsonb where id=$1",[current.id,JSON.stringify({verification:"poll",status:verified.data.status,channel:verified.data.channel||null})]);
                    await client.query("insert into public.cinema_account_entitlements(account_id,plan_key,status,source,payment_reference,starts_at,ends_at,metadata,updated_at) values($1,$2,'active','payment',$3,now(),now()+case when $4='year' then interval '1 year' else interval '1 month' end,$5::jsonb,now()) on conflict(account_id) do update set plan_key=excluded.plan_key,status='active',source='payment',payment_reference=excluded.payment_reference,starts_at=case when cinema_account_entitlements.plan_key=excluded.plan_key and cinema_account_entitlements.status='active' and cinema_account_entitlements.ends_at>now() then cinema_account_entitlements.starts_at else now() end,ends_at=(case when cinema_account_entitlements.plan_key=excluded.plan_key and cinema_account_entitlements.status='active' and cinema_account_entitlements.ends_at>now() then cinema_account_entitlements.ends_at else now() end)+case when $4='year' then interval '1 year' else interval '1 month' end,metadata=excluded.metadata,updated_at=now()",[current.account_id,current.plan_key,current.provider_reference,current.billing_interval,JSON.stringify({provider:"paystack",checkoutId:current.id,amountMinor:current.amount_minor,currency:current.currency,verification:"poll"})]);
                  }
                  await client.query("commit");
                }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
              }else if(response.ok&&verified?.status===true&&["failed","abandoned","reversed"].includes(verified.data?.status)){
                await pool.query("update public.cinema_payment_checkouts set status='failed',updated_at=now() where id=$1 and status='pending'",[row.id]);
              }
            }catch{}
          }
          const refreshed=await pool.query("select status,paid_at as \"paidAt\" from public.cinema_payment_checkouts where id=$1",[row.id]);
          row={...row,...refreshed.rows?.[0]};
        }
        return reply(200,{data:{...row,amount:Number(row.amountMinor)/100,currency:String(row.currency).trim()}});
      }
      if(path==="/api/v1/cinema/plans"&&req.method==="GET"){
        const q=await pool.query("select plan_key as \"planKey\",enabled,max_video_seconds as \"maxVideoSeconds\",monthly_credits as \"monthlyCredits\",max_resolution as \"maxResolution\",storage_limit_bytes as \"storageLimitBytes\",allow_long_form as \"allowLongForm\",price_amount as \"priceAmount\",currency,billing_interval as \"billingInterval\" from public.cinema_plan_entitlements where enabled=true order by price_amount,plan_key");
        return reply(200,{data:q.rows});
      }
      if(path==="/api/v1/cinema/account/entitlement"&&req.method==="GET"){
        const q=await pool.query("select p.plan_key as \"planKey\",p.enabled,p.max_video_seconds as \"maxVideoSeconds\",p.monthly_credits as \"monthlyCredits\",p.max_resolution as \"maxResolution\",p.storage_limit_bytes as \"storageLimitBytes\",p.allow_long_form as \"allowLongForm\",p.price_amount as \"priceAmount\",p.currency,p.billing_interval as \"billingInterval\",a.status,a.ends_at as \"endsAt\" from public.cinema_plan_entitlements p left join public.cinema_account_entitlements a on a.account_id=$1 and a.status='active' and (a.ends_at is null or a.ends_at>now()) where p.plan_key=coalesce(a.plan_key,'free') limit 1",[actor]);
        const plan=q.rows?.[0];
        if(!plan||!plan.enabled)return fail(503,"PLAN_CONFIGURATION_UNAVAILABLE","Your Cinema Studio plan is not configured.");
        const planPeriod=new Date().toISOString().slice(0,7);
        await pool.query("insert into public.cinema_credit_ledger(owner_id,entry_type,credits,metadata) values($1,'grant',$2,$3::jsonb) on conflict do nothing",[actor,Number(plan.monthlyCredits||0),JSON.stringify({source:"monthly_plan_entitlement",planKey:plan.planKey,planPeriod})]);
        const balance=await pool.query("select coalesce(sum(credits),0)::bigint as balance from public.cinema_credit_ledger where owner_id=$1",[actor]);
        return reply(200,{data:{...plan,balance:Number(balance.rows?.[0]?.balance||0)}});
      }
      if(path==="/api/v1/cinema/admin/plans"&&req.method==="GET"){
        const access=await resolveAccess({accountId:actor});
        if(!(access?.capabilities||[]).includes("admin:products:manage"))return fail(404,"NOT_FOUND","The requested resource was not found.");
        const q=await pool.query("select plan_key as \"planKey\",enabled,max_video_seconds as \"maxVideoSeconds\",monthly_credits as \"monthlyCredits\",max_resolution as \"maxResolution\",storage_limit_bytes as \"storageLimitBytes\",allow_long_form as \"allowLongForm\",price_amount as \"priceAmount\",currency,billing_interval as \"billingInterval\",policy,updated_at as \"updatedAt\" from public.cinema_plan_entitlements order by plan_key");
        return reply(200,{data:q.rows});
      }
      const planMatch=/^\/api\/v1\/cinema\/admin\/plans\/([a-z0-9_-]{2,40})$/.exec(path);
      if(planMatch&&req.method==="PATCH"){
        const access=await resolveAccess({accountId:actor});
        if(!(access?.capabilities||[]).includes("admin:products:manage"))return fail(404,"NOT_FOUND","The requested resource was not found.");
        const body=parseBody(req),maxResolutions=new Set(["720p","1080p"]);
        if(planMatch[1]!=="free"&&body?.enabled===true&&!providerReady(env))return fail(409,"GENERATION_NOT_READY","Do not enable a paid plan until Cinema Studio generation is enabled and production-tested.");
        if(!body||typeof body.enabled!=="boolean"||(planMatch[1]==="premium"&&body.enabled&&Number(body.priceAmount)<=0)||!Number.isInteger(body.maxVideoSeconds)||body.maxVideoSeconds<0||body.maxVideoSeconds>7200||!Number.isInteger(body.monthlyCredits)||body.monthlyCredits<0||body.monthlyCredits>10000000||!maxResolutions.has(body.maxResolution)||!Number.isSafeInteger(body.storageLimitBytes)||body.storageLimitBytes<0||body.storageLimitBytes>1000000000000||typeof body.allowLongForm!=="boolean"||!Number.isFinite(Number(body.priceAmount))||Number(body.priceAmount)<0||Number(body.priceAmount)>1000000000||! /^[A-Z]{3}$/.test(String(body.currency||"").toUpperCase())||!["month","year"].includes(body.billingInterval)||!text(body.reason)||body.reason.trim().length<3||body.reason.trim().length>300)return fail(400,"INVALID_PLAN_UPDATE","Plan limits, price, currency, interval and an audit reason are required.");
        const client=await pool.connect();
        try{
          await client.query("begin");
          const before=await client.query("select * from public.cinema_plan_entitlements where plan_key=$1 for update",[planMatch[1]]);
          if(!before.rowCount){await client.query("rollback");return fail(404,"PLAN_NOT_FOUND","Cinema Studio plan not found.");}
          const updated=await client.query("update public.cinema_plan_entitlements set enabled=$2,max_video_seconds=$3,monthly_credits=$4,max_resolution=$5,storage_limit_bytes=$6,allow_long_form=$7,price_amount=$8,currency=$9,billing_interval=$10,updated_at=now() where plan_key=$1 returning plan_key as \"planKey\",enabled,max_video_seconds as \"maxVideoSeconds\",monthly_credits as \"monthlyCredits\",max_resolution as \"maxResolution\",storage_limit_bytes as \"storageLimitBytes\",allow_long_form as \"allowLongForm\",price_amount as \"priceAmount\",currency,billing_interval as \"billingInterval\",policy,updated_at as \"updatedAt\"",[planMatch[1],body.enabled,body.maxVideoSeconds,body.monthlyCredits,body.maxResolution,body.storageLimitBytes,body.allowLongForm,Number(body.priceAmount),String(body.currency).toUpperCase(),body.billingInterval]);
          await client.query("insert into public.cinema_plan_entitlement_audit(plan_key,actor_id,before_state,after_state,reason) values($1,$2,$3::jsonb,$4::jsonb,$5)",[planMatch[1],actor,JSON.stringify(before.rows[0]),JSON.stringify(updated.rows[0]),body.reason.trim()]);
          await client.query("commit");return reply(200,{data:updated.rows[0]});
        }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
      }
      const entitlementMatch=/^\/api\/v1\/cinema\/admin\/entitlements\/([0-9a-f-]{36})$/.exec(path);
      if(entitlementMatch&&req.method==="PATCH"){
        const access=await resolveAccess({accountId:actor});
        if(!(access?.capabilities||[]).includes("admin:products:manage"))return fail(404,"NOT_FOUND","The requested resource was not found.");
        const body=parseBody(req);
        if(!UUID.test(entitlementMatch[1])||!body||!text(body.planKey)||!["active","pending","past_due","cancelled","expired"].includes(body.status||"active")||!text(body.reason)||body.reason.trim().length<3||body.reason.trim().length>300||(body.endsAt!==undefined&&body.endsAt!==null&&!Number.isFinite(Date.parse(body.endsAt))))return fail(400,"INVALID_ACCOUNT_ENTITLEMENT","Provide a valid plan, status, expiry and audit reason.");
        const plan=await pool.query("select plan_key,enabled from public.cinema_plan_entitlements where plan_key=$1",[body.planKey]);
        if(!plan.rowCount||!plan.rows[0].enabled)return fail(409,"PLAN_NOT_AVAILABLE","The selected Cinema Studio plan is not enabled.");
        const q=await pool.query("insert into public.cinema_account_entitlements(account_id,plan_key,status,source,payment_reference,ends_at,metadata,updated_at) values($1,$2,$3,$4,$5,$6,$7::jsonb,now()) on conflict(account_id) do update set plan_key=excluded.plan_key,status=excluded.status,source=excluded.source,payment_reference=excluded.payment_reference,starts_at=now(),ends_at=excluded.ends_at,metadata=excluded.metadata,updated_at=now() returning account_id as \"accountId\",plan_key as \"planKey\",status,source,payment_reference as \"paymentReference\",starts_at as \"startsAt\",ends_at as \"endsAt\"",[entitlementMatch[1],body.planKey,body.status||"active","admin",text(body.paymentReference)?body.paymentReference:null,body.endsAt||null,JSON.stringify({actor,reason:body.reason.trim()})]);
        return reply(200,{data:q.rows[0]});
      }
      if (path==="/api/v1/cinema/readiness" && req.method==="GET") {
        const schema=await pool.query("select to_regclass('public.cinema_projects') as projects,to_regclass('public.cinema_generation_jobs') as jobs,to_regclass('public.cinema_scenes') as scenes,to_regclass('public.cinema_assets') as assets,to_regclass('public.cinema_project_files') as files,to_regclass('public.cinema_credit_ledger') as ledger,to_regclass('public.cinema_plan_entitlements') as plans,to_regclass('public.cinema_account_entitlements') as entitlements,to_regclass('public.cinema_payment_checkouts') as checkouts,to_regclass('public.cinema_payment_webhook_events') as webhook_events,to_regclass('public.cinema_plan_entitlement_audit') as plan_audit");
        return reply(200,{data:{databaseReady:Boolean(schema.rows?.[0]?.projects&&schema.rows?.[0]?.jobs&&schema.rows?.[0]?.scenes&&schema.rows?.[0]?.assets&&schema.rows?.[0]?.files&&schema.rows?.[0]?.ledger&&schema.rows?.[0]?.plans&&schema.rows?.[0]?.entitlements&&schema.rows?.[0]?.checkouts&&schema.rows?.[0]?.webhook_events&&schema.rows?.[0]?.plan_audit),providerReady:providerReady(env),imageModelReady:/^([a-z0-9-]+)\/([a-z0-9._-]+)(?:\/([a-z0-9._-]+))*$/i.test(env.BARKALMO_CINEMA_FAL_IMAGE_MODEL_ID||"fal-ai/nano-banana-2"),imageProviderReady:providerReady(env,"image"),imageReferenceModelReady:/^([a-z0-9-]+)\/([a-z0-9._-]+)(?:\/([a-z0-9._-]+))*$/i.test(env.BARKALMO_CINEMA_FAL_IMAGE_REFERENCE_MODEL_ID||"fal-ai/nano-banana-2/edit"),referenceVideoModelReady:/^([a-z0-9-]+)\/([a-z0-9._-]+)(?:\/([a-z0-9._-]+))*$/i.test(env.BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_MODEL_ID||"fal-ai/wan/v2.7/reference-to-video"),creditsPerSecond:Number(env.BARKALMO_CINEMA_CREDITS_PER_SECOND||100),creditsPerImage:Number(env.BARKALMO_CINEMA_CREDITS_PER_IMAGE||100),highResolutionMultiplier:Number(env.BARKALMO_CINEMA_1080P_CREDIT_MULTIPLIER||1.5)}});
      }
      if (path==="/api/v1/cinema/admin/readiness" && req.method==="GET") {
        const access=await resolveAccess({accountId:actor});
        if (!(access?.capabilities||[]).includes("admin:products:manage")) return fail(404,"NOT_FOUND","The requested resource was not found.");
        const schema=await pool.query("select to_regclass('public.cinema_projects') as projects,to_regclass('public.cinema_generation_jobs') as jobs,to_regclass('public.cinema_scenes') as scenes,to_regclass('public.cinema_assets') as assets,to_regclass('public.cinema_project_files') as files,to_regclass('public.cinema_credit_ledger') as ledger,to_regclass('public.cinema_plan_entitlements') as plans,to_regclass('public.cinema_account_entitlements') as entitlements,to_regclass('public.cinema_payment_checkouts') as checkouts,to_regclass('public.cinema_payment_webhook_events') as webhook_events,to_regclass('public.cinema_plan_entitlement_audit') as plan_audit");
        const row=schema.rows?.[0]||{};
        let paymentReady=false;try{const payment=await pool.query("select count(*)::int as count from billing_private.platform_payment_accounts where provider='paystack' and enabled=true and is_default=true and verification_status='verified'");paymentReady=Number(payment.rows?.[0]?.count||0)>0;}catch{}
        return reply(200,{data:{database:{ready:Boolean(row.projects&&row.jobs&&row.scenes&&row.assets&&row.files&&row.ledger&&row.plans&&row.entitlements&&row.checkouts&&row.webhook_events&&row.plan_audit)},payments:{configured:paymentReady},provider:{name:"fal",configured:providerConfigurationReady(env),modelConfigured:/^([a-z0-9-]+)\/([a-z0-9._-]+)(?:\/([a-z0-9._-]+))*$/i.test(env.BARKALMO_CINEMA_FAL_VIDEO_MODEL_ID||env.BARKALMO_CINEMA_FAL_MODEL_ID||"fal-ai/wan/v2.7/text-to-video"),imageModelConfigured:/^([a-z0-9-]+)\/([a-z0-9._-]+)(?:\/([a-z0-9._-]+))*$/i.test(env.BARKALMO_CINEMA_FAL_IMAGE_MODEL_ID||"fal-ai/nano-banana-2"),imageReferenceModelConfigured:/^([a-z0-9-]+)\/([a-z0-9._-]+)(?:\/([a-z0-9._-]+))*$/i.test(env.BARKALMO_CINEMA_FAL_IMAGE_REFERENCE_MODEL_ID||"fal-ai/nano-banana-2/edit"),referenceVideoModelConfigured:/^([a-z0-9-]+)\/([a-z0-9._-]+)(?:\/([a-z0-9._-]+))*$/i.test(env.BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_MODEL_ID||"fal-ai/wan/v2.7/reference-to-video"),credentialsConfigured:Boolean(env.BARKALMO_CINEMA_FAL_API_KEY)},storage:{configured:Boolean(env.BARKALMO_CINEMA_S3_BUCKET||env.BARKALMO_WEBSITE_ASSET_S3_BUCKET)},scanner:{configured:Boolean(env.BARKALMO_WEBSITE_ASSET_SCANNER_URL&&env.BARKALMO_WEBSITE_ASSET_SCANNER_TOKEN)},moderation:{configured:Boolean(env.BARKALMO_CINEMA_MODERATION_URL&&env.BARKALMO_CINEMA_MODERATION_TOKEN)},productionEnabled:env.BARKALMO_CINEMA_PRODUCTION_ENABLED==="true",reason:env.BARKALMO_CINEMA_PRODUCTION_ENABLED==="true"?"Production switch is enabled; complete the remaining live provider, storage, moderation, payment and safety tests before accepting customer traffic.":"Production switch is disabled. Set BARKALMO_CINEMA_PRODUCTION_ENABLED=true only after all release gates are signed off."}});
      }
      const adminCreditMatch=/^\/api\/v1\/cinema\/admin\/credits\/([0-9a-f-]{36})$/.exec(path);
      if(adminCreditMatch&&req.method==="PATCH"){
        const access=await resolveAccess({accountId:actor});
        if(!(access?.capabilities||[]).includes("admin:products:manage"))return fail(404,"NOT_FOUND","The requested resource was not found.");
        const targetId=adminCreditMatch[1],body=parseBody(req);
        if(!UUID.test(targetId)||!body||!Number.isInteger(body.credits)||body.credits<1||body.credits>1000000||!text(body.reason)||body.reason.trim().length<3||body.reason.trim().length>300)return fail(400,"INVALID_CREDIT_GRANT","Provide a target account, 1–1,000,000 credits and an audit reason.");
        const q=await pool.query("insert into public.cinema_credit_ledger(owner_id,entry_type,credits,metadata) values($1,'grant',$2,$3::jsonb) returning id,credits,created_at as \"createdAt\"",[targetId,body.credits,JSON.stringify({actor,reason:body.reason.trim()})]);
        return reply(201,{data:q.rows[0]});
      }
      const assetMatch=/^\/api\/v1\/cinema\/assets\/([0-9a-f-]{36})$/.exec(path);
      if(assetMatch&&req.method==="GET"){
        if(!storage?.configured)return fail(503,"CINEMA_STORAGE_NOT_CONFIGURED","Private production storage is not configured.");
        const q=await pool.query("select storage_key,metadata,media_type from public.cinema_assets where id=$1 and owner_id=$2",[assetMatch[1],actor]);
        if(!q.rowCount)return fail(404,"ASSET_NOT_FOUND","Production asset not found.");
        const contentType=q.rows[0].metadata?.contentType||"application/octet-stream";
        const signed=await storage.createReadUrl({storageKey:q.rows[0].storage_key,contentType,fileName:"barkalmo-cinema-export"});
        return reply(200,{data:{url:signed.url,expiresInSeconds:signed.expiresInSeconds,mediaType:q.rows[0].media_type}});
      }
      if (path==="/api/v1/cinema/projects" && req.method==="GET") {
        const q=await pool.query(`select id,title,production_type as "productionType",guidance,settings,status,created_at as "createdAt",updated_at as "updatedAt" from public.cinema_projects where owner_id=$1 order by updated_at desc limit 100`,[actor]);
        return reply(200,{data:q.rows});
      }
      if (path==="/api/v1/cinema/projects" && req.method==="POST") {
        const body=parseBody(req);
        if (!body || !text(body.title)||body.title.trim().length>160||!TYPES.has(body.productionType)||typeof body.guidance!=="string"||body.guidance.trim().length>MAX_GUIDANCE) return fail(400,"INVALID_PROJECT","Provide a title, valid production type and production brief.");
        const settings=cleanSettings(body.settings||{durationSeconds:60});
        const id=idFactory();
        const q=await pool.query(`insert into public.cinema_projects(id,owner_id,title,production_type,guidance,settings) values($1,$2,$3,$4,$5,$6::jsonb) returning id,title,production_type as "productionType",guidance,settings,status,created_at as "createdAt",updated_at as "updatedAt"`,[id,actor,body.title.trim(),body.productionType,body.guidance.trim(),JSON.stringify(settings)]);
        return reply(201,{data:q.rows[0]});
      }
      const projectJobs=/^\/api\/v1\/cinema\/projects\/([0-9a-f-]{36})\/jobs$/.exec(path);
      if(projectJobs&&req.method==="GET"){
        const q=await pool.query("select id,scene_id as \"sceneId\",status,progress,error_code as \"errorCode\",created_at as \"createdAt\",updated_at as \"updatedAt\" from public.cinema_generation_jobs where project_id=$1 and owner_id=$2 order by created_at desc limit 1000",[projectJobs[1],actor]);
        return reply(200,{data:q.rows});
      }
      const projectAssets=/^\/api\/v1\/cinema\/projects\/([0-9a-f-]{36})\/assets$/.exec(path);
      if(projectAssets&&req.method==="GET"){
        if(!storage?.configured)return fail(503,"CINEMA_STORAGE_NOT_CONFIGURED","Private production storage is not configured.");
        const q=await pool.query("select id,storage_key,media_type as \"mediaType\",duration_seconds as \"durationSeconds\",file_size_bytes as \"fileSizeBytes\",metadata,created_at as \"createdAt\" from public.cinema_assets where project_id=$1 and owner_id=$2 order by created_at",[projectAssets[1],actor]);
        const assets=[];
        for(const row of q.rows){const signed=await storage.createReadUrl({storageKey:row.storage_key,contentType:row.metadata?.contentType||"application/octet-stream",fileName:row.metadata?.isFinal?"barkalmo-cinema-final":"barkalmo-cinema-scene"});assets.push({id:row.id,mediaType:row.mediaType,durationSeconds:row.durationSeconds,fileSizeBytes:row.fileSizeBytes,isFinal:row.metadata?.isFinal===true,url:signed.url,expiresInSeconds:signed.expiresInSeconds,createdAt:row.createdAt});}
        return reply(200,{data:assets});
      }
      const projectMatch=/^\/api\/v1\/cinema\/projects\/([0-9a-f-]{36})$/.exec(path);
      if (projectMatch) {
        const projectId=projectMatch[1];
        if (!UUID.test(projectId)) return fail(400,"INVALID_PROJECT_ID","Project identifier is invalid.");
        if (req.method==="GET") {
          const q=await pool.query(`select id,title,production_type as "productionType",guidance,settings,status,created_at as "createdAt",updated_at as "updatedAt" from public.cinema_projects where id=$1 and owner_id=$2`,[projectId,actor]);
          return q.rowCount?reply(200,{data:q.rows[0]}):fail(404,"PROJECT_NOT_FOUND","Production not found.");
        }
        if (req.method==="PATCH") {
          const body=parseBody(req);
          if (!body || !text(body.title)||body.title.trim().length>160||!TYPES.has(body.productionType)||typeof body.guidance!=="string"||body.guidance.trim().length>MAX_GUIDANCE) return fail(400,"INVALID_PROJECT","Provide a title, valid production type and production brief.");
          const settings=cleanSettings(body.settings||{durationSeconds:60});
          const q=await pool.query(`update public.cinema_projects set title=$3,production_type=$4,guidance=$5,settings=$6::jsonb,updated_at=now() where id=$1 and owner_id=$2 returning id,title,production_type as "productionType",guidance,settings,status,updated_at as "updatedAt"`,[projectId,actor,body.title.trim(),body.productionType,body.guidance.trim(),JSON.stringify(settings)]);
          return q.rowCount?reply(200,{data:q.rows[0]}):fail(404,"PROJECT_NOT_FOUND","Production not found.");
        }
        if (req.method==="DELETE") {
          const q=await pool.query("delete from public.cinema_projects where id=$1 and owner_id=$2 returning id",[projectId,actor]);
          return q.rowCount?reply(200,{data:{deleted:true}}):fail(404,"PROJECT_NOT_FOUND","Production not found.");
        }
      }
      const filesMatch=/^\/api\/v1\/cinema\/projects\/([0-9a-f-]{36})\/files$/.exec(path);
      if(filesMatch&&req.method==="GET"){
        const q=await pool.query("select id,original_name as \"originalName\",mime_type as \"mimeType\",file_role as \"fileRole\",scan_status as \"scanStatus\",metadata,created_at as \"createdAt\" from public.cinema_project_files where project_id=$1 and owner_id=$2 order by created_at desc",[filesMatch[1],actor]);
        return reply(200,{data:q.rows});
      }
      if(filesMatch&&req.method==="POST"){
        const projectId=filesMatch[1],bytes=req.body;
        if(!UUID.test(projectId)||!(bytes instanceof Uint8Array)||bytes.byteLength<1||bytes.byteLength>8*1024*1024)return fail(400,"INVALID_UPLOAD","Upload a supported file no larger than 8 MiB.");
        if(!storage?.configured||typeof storage.putUpload!=="function"||!scanner?.scan)return fail(503,"CINEMA_UPLOADS_NOT_CONFIGURED","Private file storage and malware scanning must be configured before uploads are accepted.");
        const owned=await pool.query("select id from public.cinema_projects where id=$1 and owner_id=$2",[projectId,actor]);
        if(!owned.rowCount)return fail(404,"PROJECT_NOT_FOUND","Production not found.");
        const plan=await pool.query("select p.storage_limit_bytes from public.cinema_plan_entitlements p left join public.cinema_account_entitlements a on a.account_id=$1 and a.status='active' and (a.ends_at is null or a.ends_at>now()) where p.plan_key=coalesce(a.plan_key,'free') and p.enabled=true limit 1",[actor]);
        if(!plan.rowCount)return fail(503,"PLAN_CONFIGURATION_UNAVAILABLE","Your Cinema Studio plan is not configured.");
        const usage=await pool.query("select (select coalesce(sum(file_size_bytes),0) from public.cinema_assets where owner_id=$1)+(select coalesce(sum((metadata->>'sizeBytes')::bigint),0) from public.cinema_project_files where owner_id=$1) as used",[actor]);
        if(Number(usage.rows?.[0]?.used||0)+bytes.byteLength>Number(plan.rows[0].storage_limit_bytes))return fail(413,"STORAGE_QUOTA_EXCEEDED","This upload would exceed your Cinema Studio storage allowance.");
        const contentType=String(req.headers?.get?.("content-type")||"").split(";")[0].trim().toLowerCase();
        const role=new URLSearchParams(req.search||"").get("role")||"brief";
        const fileName=String(req.headers?.get?.("x-file-name")||"upload").normalize("NFKC").replace(/[^a-z0-9._-]/gi,"_").slice(0,120);
        const allowedTypes=new Set(["application/pdf","text/plain","text/markdown","application/vnd.openxmlformats-officedocument.wordprocessingml.document","image/png","image/jpeg","image/webp"]);
        if(!allowedTypes.has(contentType)||!["brief","script","reference_image"].includes(role)||!fileName||fileName==="upload"&&req.headers?.get?.("x-file-name")===null)return fail(400,"UNSUPPORTED_UPLOAD","Choose a PDF, DOCX, text, Markdown, PNG, JPEG or WebP file and a valid upload role.");
        const signature=bytes.subarray(0,12);
        const validSignature=contentType==="application/pdf"?new TextDecoder().decode(signature).startsWith("%PDF-"):contentType==="image/png"?signature[0]===137&&signature[1]===80&&signature[2]===78&&signature[3]===71:contentType==="image/jpeg"?signature[0]===255&&signature[1]===216&&signature[2]===255:contentType==="image/webp"?new TextDecoder().decode(signature.subarray(0,4))==="RIFF"&&new TextDecoder().decode(signature.subarray(8,12))==="WEBP":contentType==="application/vnd.openxmlformats-officedocument.wordprocessingml.document"?signature[0]===80&&signature[1]===75&&signature[2]===3&&signature[3]===4:true;
        if(!validSignature)return fail(400,"FILE_SIGNATURE_MISMATCH","The uploaded file content does not match its declared file type.");
        if(contentType==="application/vnd.openxmlformats-officedocument.wordprocessingml.document"&&!validateDocxArchive(bytes))return fail(400,"INVALID_DOCX_ARCHIVE","The DOCX archive is invalid or exceeds the safe extraction limit.");
        const fileId=idFactory(),extension=(fileName.split(".").pop()||"bin").toLowerCase();
        let uploaded=null;
        try{
          uploaded=await storage.putUpload({ownerId:actor,projectId,fileId,bytes,contentType,extension});
          const scan=await scanner.scan({objectKey:uploaded.storageKey,contentType,sizeBytes:bytes.byteLength,bytes});
          if(scan?.clean!==true){await storage.deleteObject({storageKey:uploaded.storageKey});return fail(422,"UPLOAD_REJECTED_BY_SCANNER","The uploaded file did not pass the malware scan.");}
          let extractedText="";
          if(role!=="reference_image"){
            if(contentType==="application/pdf"){const mod=await import("pdf-parse");const parse=mod.default||mod;const parsed=await parse(Buffer.from(bytes));if(Number(parsed.numpages||0)>200)throw Object.assign(new Error("PDF files are limited to 200 pages."),{status:413,code:"PDF_PAGE_LIMIT"});extractedText=String(parsed.text||"");}
            else if(contentType==="application/vnd.openxmlformats-officedocument.wordprocessingml.document"){const mod=await import("mammoth");const result=await (mod.extractRawText||mod.default?.extractRawText)({buffer:Buffer.from(bytes)});extractedText=String(result.value||"");}
            else extractedText=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
            extractedText=extractedText.replace(/\u0000/g,"").trim().slice(0,24000);
          }
          const metadata={sizeBytes:bytes.byteLength,scanner:"bouncer",scanReason:scan.reason||"clean",extractedText:extractedText||null};
          const saved=await pool.query("insert into public.cinema_project_files(id,project_id,owner_id,storage_key,original_name,mime_type,file_role,scan_status,metadata) values($1,$2,$3,$4,$5,$6,$7,'clean',$8::jsonb) returning id,original_name as \"originalName\",mime_type as \"mimeType\",file_role as \"fileRole\",scan_status as \"scanStatus\",created_at as \"createdAt\"",[fileId,projectId,actor,uploaded.storageKey,fileName,contentType,role,JSON.stringify(metadata)]);
          if(extractedText){await pool.query("update public.cinema_projects set guidance=left(case when guidance='' then $3 else guidance||E'\\n\\n[Attached '||$4||': '||$5||']\\n'||$3 end,24000),updated_at=now() where id=$1 and owner_id=$2",[projectId,actor,extractedText,role,fileName]);}
          return reply(201,{data:{...saved.rows[0],extractedCharacters:extractedText.length}});
        }catch(error){if(uploaded?.storageKey)await storage.deleteObject({storageKey:uploaded.storageKey}).catch(()=>{});throw error;}
      }
      const scenesMatch=/^\/api\/v1\/cinema\/projects\/([0-9a-f-]{36})\/scenes$/.exec(path);
      if (scenesMatch && req.method==="PUT") {
        const projectId=scenesMatch[1],body=parseBody(req,2*1024*1024);
        if (!UUID.test(projectId)||!Array.isArray(body?.scenes)||body.scenes.length>1000) return fail(400,"INVALID_SCENES","A valid scene list of up to 1,000 scenes is required.");
        const client=await pool.connect();
        try {
          await client.query("begin");
          const owned=await client.query("select id from public.cinema_projects where id=$1 and owner_id=$2 for update",[projectId,actor]);
          if (!owned.rowCount) {await client.query("rollback");return fail(404,"PROJECT_NOT_FOUND","Production not found.");}
          await client.query("delete from public.cinema_scenes where project_id=$1 and owner_id=$2",[projectId,actor]);
          const saved=[];
          for (const [index,scene] of body.scenes.entries()) {
            if (!isObject(scene)||!text(scene.title)||scene.title.length>160||!text(scene.prompt)||scene.prompt.length>12000) throw Object.assign(new Error("Each scene needs a title and prompt."),{status:400,code:"INVALID_SCENE"});
            const seconds=Number(scene.durationSeconds);
            if (!Number.isInteger(seconds)||seconds<1||seconds>7200) throw Object.assign(new Error("Scene duration must be between 1 and 7,200 seconds."),{status:400,code:"INVALID_SCENE_DURATION"});
            const q=await client.query(`insert into public.cinema_scenes(id,project_id,owner_id,scene_number,title,prompt,duration_seconds,settings,continuity_key) values($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9) returning id,scene_number as "sceneNumber",title,prompt,duration_seconds as "durationSeconds",settings,continuity_key as "continuityKey"`,[idFactory(),projectId,actor,index+1,scene.title.trim(),scene.prompt.trim(),seconds,JSON.stringify(isObject(scene.settings)?scene.settings:{}),text(scene.continuityKey)?scene.continuityKey.slice(0,120):null]);
            saved.push(q.rows[0]);
          }
          await client.query("update public.cinema_projects set status='planning',updated_at=now() where id=$1 and owner_id=$2",[projectId,actor]);
          await client.query("commit");
          return reply(200,{data:saved});
        } catch(error) {await client.query("rollback").catch(()=>{});throw error;} finally {client.release();}
      }
      const scenesRead=/^\/api\/v1\/cinema\/projects\/([0-9a-f-]{36})\/scenes$/.exec(path);
      if (scenesRead && req.method==="GET") {
        const projectId=scenesRead[1];
        const q=await pool.query(`select s.id,s.scene_number as "sceneNumber",s.title,s.prompt,s.duration_seconds as "durationSeconds",s.settings,s.continuity_key as "continuityKey" from public.cinema_scenes s join public.cinema_projects p on p.id=s.project_id and p.owner_id=s.owner_id where s.project_id=$1 and s.owner_id=$2 order by s.scene_number`,[projectId,actor]);
        return reply(200,{data:q.rows});
      }
      const jobsMatch=/^\/api\/v1\/cinema\/jobs\/([0-9a-f-]{36})$/.exec(path);
      if (jobsMatch && req.method==="GET") {
        const q=await pool.query(`select id,project_id as "projectId",scene_id as "sceneId",status,progress,error_code as "errorCode",created_at as "createdAt",updated_at as "updatedAt" from public.cinema_generation_jobs where id=$1 and owner_id=$2`,[jobsMatch[1],actor]);
        return q.rowCount?reply(200,{data:q.rows[0]}):fail(404,"JOB_NOT_FOUND","Generation job not found.");
      }
      const generateMatch=/^\/api\/v1\/cinema\/projects\/([0-9a-f-]{36})\/generations$/.exec(path);
      if (generateMatch && req.method==="POST") {
        const body=parseBody(req),projectId=generateMatch[1];
        if (!UUID.test(projectId)||!body||!text(body.idempotencyKey)||body.idempotencyKey.length>80||body.consent!==true||!Array.isArray(body.sceneIds)||body.sceneIds.length<1||body.sceneIds.length>1000||new Set(body.sceneIds).size!==body.sceneIds.length||body.sceneIds.some(id=>!UUID.test(id))||(body.referenceFileId!==undefined&&body.referenceFileId!==null&&!UUID.test(body.referenceFileId))) return fail(400,"INVALID_GENERATION_REQUEST","A valid project, unique storyboard scene IDs and confirmation of generation consent are required.");
        if (!providerReady(env)&&!providerReady(env,"image")) return fail(503,"GENERATION_PROVIDER_NOT_CONFIGURED","Cinema Studio rendering is not enabled. The administrator must configure a model, private storage and output moderation first.");
        const client=await pool.connect();
        try {
          await client.query("begin");
          const project=await client.query("select id,settings,production_type from public.cinema_projects where id=$1 and owner_id=$2 for update",[projectId,actor]);
          if (!project.rowCount) {await client.query("rollback");return fail(404,"PROJECT_NOT_FOUND","Production not found.");}
          const imageProduction=["image","poster"].includes(project.rows[0].production_type),hasReference=Boolean(body.referenceFileId);
          if(!providerReady(env,imageProduction?"image":"video",hasReference)){await client.query("rollback");return fail(503,"GENERATION_PROVIDER_NOT_CONFIGURED",imageProduction?"The image model, private storage or output moderation is not configured.":"The video model, private storage or output moderation is not configured.");}
          const providerKey=imageProduction?(hasReference?"fal-image-reference":"fal-image"):hasReference?"fal-video-reference":"fal-video";
          const modelId=imageProduction?(hasReference?(env.BARKALMO_CINEMA_FAL_IMAGE_REFERENCE_MODEL_ID||"fal-ai/nano-banana-2/edit"):(env.BARKALMO_CINEMA_FAL_IMAGE_MODEL_ID||"fal-ai/nano-banana-2")):hasReference?(env.BARKALMO_CINEMA_FAL_VIDEO_REFERENCE_MODEL_ID||"fal-ai/wan/v2.7/reference-to-video"):(env.BARKALMO_CINEMA_FAL_VIDEO_MODEL_ID||env.BARKALMO_CINEMA_FAL_MODEL_ID||"fal-ai/wan/v2.7/text-to-video");
          if(!text(modelId)||!/^([a-z0-9-]+)\/([a-z0-9._-]+)(?:\/([a-z0-9._-]+))*$/i.test(modelId)){await client.query("rollback");return fail(503,"GENERATION_MODEL_NOT_CONFIGURED",imageProduction?"A valid image-generation model is not configured yet.":hasReference?"A valid image-guided video model is not configured yet.":"A valid text-to-video model is not configured yet.");}
          const prior=await client.query("select id,status,progress,created_at from public.cinema_generation_jobs where project_id=$1 and owner_id=$2 and metadata->>'batchKey'=$3 order by created_at",[projectId,actor,body.idempotencyKey]);
          if(prior.rowCount){await client.query("rollback");return reply(200,{data:{jobs:prior.rows,idempotent:true}});}
          const scenes=await client.query("select id,duration_seconds,prompt from public.cinema_scenes where project_id=$1 and owner_id=$2 and id=any($3::uuid[]) order by scene_number",[projectId,actor,body.sceneIds]);
          if(scenes.rowCount!==body.sceneIds.length){await client.query("rollback");return fail(404,"SCENE_NOT_FOUND","One or more storyboard scenes were not found in this production.");}
          if(body.referenceFileId){const ref=await client.query("select id from public.cinema_project_files where id=$1 and project_id=$2 and owner_id=$3 and file_role=$4 and scan_status=$5",[body.referenceFileId,projectId,actor,"reference_image","clean"]);if(!ref.rowCount){await client.query("rollback");return fail(404,"REFERENCE_IMAGE_NOT_FOUND","The selected scanned reference image was not found.");}}
          const plan=await client.query("select p.plan_key,p.enabled,p.max_video_seconds,p.monthly_credits,p.max_resolution,p.storage_limit_bytes,p.allow_long_form from public.cinema_plan_entitlements p left join public.cinema_account_entitlements a on a.account_id=$1 and a.status='active' and (a.ends_at is null or a.ends_at>now()) where p.plan_key=coalesce(a.plan_key,'free') limit 1",[actor]);
          if(!plan.rowCount||!plan.rows[0].enabled){await client.query("rollback");return fail(503,"PLAN_CONFIGURATION_UNAVAILABLE","Your Cinema Studio plan is not configured.");}
          const settings=project.rows[0].settings||{};
          const totalDuration=scenes.rows.reduce((sum,scene)=>sum+Number(scene.duration_seconds),0);
          const resolutionRank={"480p":1,"720p":2,"1080p":3,"1440p":4,"4k":5};
          if(!imageProduction&&(resolutionRank[String(settings.resolution||"720p").toLowerCase()]||99)>(resolutionRank[String(plan.rows[0].max_resolution).toLowerCase()]||0)){await client.query("rollback");return fail(403,"PLAN_RESOLUTION_LIMIT","Your current plan does not include the selected export resolution.");}
          if(totalDuration>Number(plan.rows[0].max_video_seconds)||(!plan.rows[0].allow_long_form&&totalDuration>60)){await client.query("rollback");return fail(403,"PLAN_DURATION_LIMIT","Your current Cinema Studio plan does not include this production length. Upgrade or shorten the production.");}

          if(String(settings.humanStyle||"").toLowerCase().includes("real-world")&&body.likenessAuthorization!==true){await client.query("rollback");return fail(400,"LIKENESS_AUTHORIZATION_REQUIRED","Documentary-style real-world likeness generation requires confirmation that you have authorization from each person represented.");}
          const minSceneSeconds=Number(env.BARKALMO_CINEMA_MIN_SCENE_SECONDS||2),maxSceneSeconds=Number(env.BARKALMO_CINEMA_MAX_SCENE_SECONDS||10);
          if(!Number.isInteger(minSceneSeconds)||minSceneSeconds<1||minSceneSeconds>15||!Number.isInteger(maxSceneSeconds)||maxSceneSeconds<minSceneSeconds||maxSceneSeconds>120){await client.query("rollback");return fail(503,"SCENE_LIMIT_INVALID","The administrator's maximum scene duration is not configured safely.");}
          if(scenes.rows.some(scene=>Number(scene.duration_seconds)<(imageProduction?1:minSceneSeconds)||Number(scene.duration_seconds)>maxSceneSeconds)){await client.query("rollback");return fail(400,"SCENE_DURATION_EXCEEDS_MODEL_LIMIT","One or more scenes exceed the configured maximum clip duration. Shorten the scenes or ask the administrator to configure a model with a higher limit.");}
          const creditsPerSecond=Number(env.BARKALMO_CINEMA_CREDITS_PER_SECOND||100),creditsPerImage=Number(env.BARKALMO_CINEMA_CREDITS_PER_IMAGE||100),highResolutionMultiplier=Number(env.BARKALMO_CINEMA_1080P_CREDIT_MULTIPLIER||1.5);
          if(!Number.isFinite(creditsPerSecond)||creditsPerSecond<=0||creditsPerSecond>1000||!Number.isFinite(creditsPerImage)||creditsPerImage<=0||creditsPerImage>1000000||!Number.isFinite(highResolutionMultiplier)||highResolutionMultiplier<1||highResolutionMultiplier>10){await client.query("rollback");return fail(503,"CREDIT_POLICY_INVALID","The generation credit policy is not configured safely.");}
          const creditRows=scenes.rows.map(scene=>{const resolutionMultiplier=!imageProduction&&String(settings.resolution||"720p").toLowerCase()==="1080p"?highResolutionMultiplier:1;const credits=Math.max(1,imageProduction?Math.ceil(creditsPerImage):Math.ceil(Number(scene.duration_seconds)*creditsPerSecond*resolutionMultiplier));return{sceneId:scene.id,duration:Number(scene.duration_seconds),credits};});
          const totalCredits=creditRows.reduce((sum,row)=>sum+row.credits,0);
          await client.query("select pg_advisory_xact_lock(hashtext($1))",[actor]);
          const planPeriod=new Date().toISOString().slice(0,7);
          const monthlyGrant=await client.query("select id from public.cinema_credit_ledger where owner_id=$1 and entry_type='grant' and metadata->>'source'='monthly_plan_entitlement' and metadata->>'planPeriod'=$2 limit 1",[actor,planPeriod]);
          if(!monthlyGrant.rowCount&&Number(plan.rows[0].monthly_credits)>0)await client.query("insert into public.cinema_credit_ledger(owner_id,entry_type,credits,metadata) values($1,'grant',$2,$3::jsonb) on conflict do nothing",[actor,Number(plan.rows[0].monthly_credits),JSON.stringify({source:"monthly_plan_entitlement",planKey:plan.rows[0].plan_key,planPeriod})]);
          const balance=await client.query("select coalesce(sum(credits),0)::bigint as balance from public.cinema_credit_ledger where owner_id=$1",[actor]);
          if(Number(balance.rows?.[0]?.balance||0)<totalCredits){await client.query("rollback");return fail(402,"INSUFFICIENT_CREDITS","This production needs more generation credits. No scenes have been submitted.");}
          const jobs=[];
          for(const item of creditRows){
            const jobId=idFactory(),key=body.idempotencyKey+":"+item.sceneId;
            const metadata={batchKey:body.idempotencyKey,durationSeconds:item.duration,sceneId:item.sceneId,referenceFileId:body.referenceFileId||null,consent:true,likenessAuthorization:body.likenessAuthorization===true,consentRecordedAt:new Date().toISOString()};
            const inserted=await client.query("insert into public.cinema_generation_jobs(id,project_id,scene_id,owner_id,provider_key,model_key,idempotency_key,status,reserved_credits,metadata) values($1,$2,$3,$4,$5,$6,$7,'reserved',$8,$9::jsonb) returning id,scene_id as \"sceneId\",status,progress,created_at as \"createdAt\"",[jobId,projectId,item.sceneId,actor,providerKey,modelId,key,item.credits,JSON.stringify(metadata)]);
            await client.query("insert into public.cinema_credit_ledger(owner_id,job_id,entry_type,credits,metadata) values($1,$2,'reserve',$3,$4::jsonb)",[actor,jobId,-item.credits,JSON.stringify({reason:"generation_reservation",batchKey:body.idempotencyKey})]);
            jobs.push({...inserted.rows[0],reservedCredits:item.credits});
          }
          await client.query("update public.cinema_projects set status='queued',updated_at=now() where id=$1 and owner_id=$2",[projectId,actor]);
          await client.query("commit");
          return reply(202,{data:{jobs,totalCredits,status:"queued"}});
        } catch(error) {await client.query("rollback").catch(()=>{});throw error;} finally {client.release();}
      }
      return fail(404,"NOT_FOUND","The requested Cinema Studio resource was not found.");
    } catch(error) {
      const status=Number.isInteger(error?.status)?error.status:500;
      return fail(status,error?.code||"CINEMA_STUDIO_ERROR",status>=500?"Cinema Studio could not complete this request.":error.message);
    }
  };
}
