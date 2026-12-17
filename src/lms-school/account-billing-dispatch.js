const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"}});
const fail=(status,code,message)=>reply(status,{error:{code,message}});
const text=v=>typeof v==="string"?v.trim():"";
const datePlus=(start,days)=>new Date(new Date(start).getTime()+days*86400000).toISOString();
const safePlan=row=>({plan_code:row.plan_code,name:row.name,description:row.description,currency:row.currency,
 monthly_price_kes:Number(row.monthly_price_minor)/100,annual_price_kes:Number(row.annual_price_minor)/100,
 features:row.features||[],quotas:row.quotas||{},active:row.active,updated_at:row.updated_at});
export function createLmsSchoolAccountBillingDispatch({pool,env=process.env,fetchImpl=fetch}={}){
 if(!pool||typeof pool.query!=="function")throw new TypeError("A PostgreSQL pool is required.");
 async function syncOutbox({outboxId,accountId,payload,actorId}){
  const base=String(env.BARKALMO_LMS_ADMIN_URL||"").replace(/\/+$/,""),secret=env.BARKALMO_LMS_ADMIN_BRIDGE_SECRET;
  if(!base||!/^https:\/\//.test(base)||typeof secret!=="string"||secret.length<32||!UUID.test(String(actorId||"")))
   return {status:"pending",error:"The LMS entitlement bridge is not configured with a valid administrator identity."};
  try{
   const response=await fetchImpl(base+"/api/internal/platform/account-entitlements/sync",{method:"POST",headers:{
    "content-type":"application/json","accept":"application/json","x-barkalmo-lms-bridge-secret":secret,"x-barkalmo-actor-id":actorId
   },body:JSON.stringify(payload),signal:AbortSignal.timeout(12000)});
   const body=await response.json().catch(()=>({}));
   if(!response.ok||body.ok!==true)throw new Error(body.error||"LMS entitlement synchronization failed.");
   await pool.query("update billing_private.lms_school_entitlement_outbox set status='synced',attempts=attempts+1,last_error=null,sent_at=now() where id=$1",[outboxId]);
   return {status:"synced",entitlement:body.entitlement||null};
  }catch(error){
   await pool.query("update billing_private.lms_school_entitlement_outbox set status='failed',attempts=attempts+1,last_error=$2 where id=$1",[outboxId,String(error.message||"sync failed").slice(0,240)]);
   return {status:"failed",error:"The subscription is saved in Barkalmo, but LMS access synchronization failed. Retry the sync from this dashboard."};
  }
 }
 return async function dispatch(route,req){
  const actorId=String(req.identity?.subject||"");
  if(!UUID.test(actorId))return fail(401,"AUTHENTICATION_REQUIRED","A verified Barkalmo administrator account is required.");
  try{
   if(route.id==="lms-school-billing-plans"&&req.method==="GET"){
    const result=await pool.query("select * from billing_private.lms_school_subscription_plans order by active desc,name");
    return reply(200,{plans:result.rows.map(safePlan)});
   }
   if(route.id==="lms-school-billing-plans"&&req.method==="POST"){
    const b=req.body||{},code=text(b.plan_code).toLowerCase(),name=text(b.name),description=text(b.description);
    const hasMonthly=Object.hasOwn(b,"monthly_price_kes")&&b.monthly_price_kes!==null&&!(typeof b.monthly_price_kes==="string"&&b.monthly_price_kes.trim()==="")&&(typeof b.monthly_price_kes==="number"||typeof b.monthly_price_kes==="string");\n    const hasAnnual=Object.hasOwn(b,"annual_price_kes")&&b.annual_price_kes!==null&&!(typeof b.annual_price_kes==="string"&&b.annual_price_kes.trim()==="")&&(typeof b.annual_price_kes==="number"||typeof b.annual_price_kes==="string");\n    const monthly=Number(b.monthly_price_kes),annual=Number(b.annual_price_kes);
    const features=Array.isArray(b.features)?b.features.map(x=>text(x).slice(0,80)).filter(Boolean).slice(0,40):[];
    const quotas=b.quotas&&typeof b.quotas==="object"&&!Array.isArray(b.quotas)?b.quotas:{};
    if(!/^[a-z0-9][a-z0-9-]{1,39}$/.test(code)||name.length<2||name.length>100||
       !hasMonthly||!hasAnnual||!Number.isFinite(monthly)||monthly<0||monthly>10000000||!Number.isFinite(annual)||annual<0||annual>10000000)
     return fail(400,"INVALID_PLAN","Provide a valid plan code, name and non-negative monthly/annual KES prices.");
    if(Object.keys(quotas).length>50||JSON.stringify(quotas).length>8000)return fail(400,"INVALID_QUOTAS","Plan quotas are too large.");
    for(const value of Object.values(quotas))if(value!==null&&(!Number.isSafeInteger(value)||value<0))return fail(400,"INVALID_QUOTAS","Plan quotas must be non-negative integers or null.");
    const result=await pool.query("insert into billing_private.lms_school_subscription_plans (plan_code,name,description,currency,monthly_price_minor,annual_price_minor,features,quotas,active,created_by,updated_by,updated_at) values($1,$2,$3,'KES',$4,$5,$6::jsonb,$7::jsonb,$8,$9,$9,now()) on conflict(plan_code) do update set name=excluded.name,description=excluded.description,currency=excluded.currency,monthly_price_minor=excluded.monthly_price_minor,annual_price_minor=excluded.annual_price_minor,features=excluded.features,quotas=excluded.quotas,active=excluded.active,updated_by=excluded.updated_by,updated_at=now() returning *",
     [code,name,description,Math.round(monthly*100),Math.round(annual*100),JSON.stringify(features),JSON.stringify(quotas),b.active!==false,actorId]);
    return reply(200,{ok:true,plan:safePlan(result.rows[0])});
   }
   if(route.id==="lms-school-billing-subscriptions"&&req.method==="GET"){
    const result=await pool.query("select s.account_id,a.email,a.display_name,s.plan_code,p.name as plan_name,s.status,s.billing_interval,s.source,s.current_period_start,s.current_period_end,s.grace_ends_at,s.payment_reference,s.notes,s.source_version,s.updated_at,coalesce(o.status,'not_queued') as sync_status from billing_private.lms_school_account_subscriptions s join identity_private.accounts a on a.id=s.account_id join billing_private.lms_school_subscription_plans p on p.plan_code=s.plan_code left join lateral(select status from billing_private.lms_school_entitlement_outbox x where x.account_id=s.account_id order by x.source_version desc limit 1)o on true order by s.updated_at desc limit 200");
    return reply(200,{subscriptions:result.rows});
   }
   if(route.id==="lms-school-billing-subscriptions"&&req.method==="POST"){
    const b=req.body||{},email=text(b.account_email).toLowerCase(),planCode=text(b.plan_code).toLowerCase();
    const interval=b.billing_interval==="year"?"year":b.billing_interval==="month"?"month":"",source=b.source==="gift"?"gift":b.source==="manual"?"manual":"";
    const reason=text(b.reason),days=Number(b.duration_days||(interval==="year"?365:30));
    if(!EMAIL.test(email)||!planCode||!interval||!source||reason.length<4||reason.length>500||!Number.isInteger(days)||days<1||days>3650)
     return fail(400,"INVALID_ASSIGNMENT","Provide an active account email, plan, interval, gift/manual source, reason and valid duration (1–3650 days).");
    const client=await pool.connect();let accountId,subscription,payload,outboxId;
    try{
     await client.query("begin");
     const account=await client.query("select id from identity_private.accounts where lower(email)=lower($1) and status='active' for share",[email]);
     if(!account.rows[0]){await client.query("rollback");return fail(404,"ACCOUNT_NOT_FOUND","No active Barkalmo ecosystem account uses that email.");}
     accountId=String(account.rows[0].id);
     await client.query("select pg_advisory_xact_lock(hashtextextended($1,0))",[accountId]);
     const plan=await client.query("select plan_code from billing_private.lms_school_subscription_plans where plan_code=$1 and active=true for share",[planCode]);
     if(!plan.rows[0]){await client.query("rollback");return fail(404,"PLAN_NOT_FOUND","The selected LMS subscription plan is not active.");}
     const current=await client.query("select * from billing_private.lms_school_account_subscriptions where account_id=$1 for update",[accountId]);
     const before=current.rows[0]||null,version=Number(before?.source_version||0)+1,starts=new Date().toISOString(),ends=datePlus(starts,days);
     const up=await client.query("insert into billing_private.lms_school_account_subscriptions (account_id,plan_code,status,billing_interval,source,current_period_start,current_period_end,grace_ends_at,payment_reference,notes,source_version,assigned_by,updated_at) values($1,$2,'active',$3,$4,$5,$6,null,null,$7,$8,$9,now()) on conflict(account_id) do update set plan_code=excluded.plan_code,status='active',billing_interval=excluded.billing_interval,source=excluded.source,current_period_start=excluded.current_period_start,current_period_end=excluded.current_period_end,grace_ends_at=null,payment_reference=null,notes=excluded.notes,source_version=excluded.source_version,assigned_by=excluded.assigned_by,updated_at=now() returning *",
      [accountId,planCode,interval,source,starts,ends,reason,version,actorId]);
     subscription=up.rows[0];
     const after={account_id:accountId,plan_code:planCode,status:"active",billing_interval:interval,source,current_period_start:starts,current_period_end:ends,source_version:version};
     await client.query("insert into billing_private.lms_school_subscription_audit(account_id,actor_account_id,action,before_state,after_state,reason) values($1,$2,$3,$4::jsonb,$5::jsonb,$6)",
      [accountId,actorId,before?"update_subscription":"assign_subscription",before?JSON.stringify(before):null,JSON.stringify(after),reason]);
     payload={account_id:accountId,plan_id:planCode,status:"active",current_period_start:starts,current_period_end:ends,grace_ends_at:null,source_version:version};
     const out=await client.query("insert into billing_private.lms_school_entitlement_outbox(account_id,source_version,payload) values($1,$2,$3::jsonb) returning id",[accountId,version,JSON.stringify(payload)]);
     outboxId=out.rows[0].id;
     await client.query("commit");
    }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
    const sync=await syncOutbox({outboxId,accountId,payload,actorId});
    return reply(200,{ok:true,subscription,sync_status:sync.status,sync_error:sync.error||null});
   }
   if(route.id==="lms-school-billing-sync"&&req.method==="POST"){
    const accountId=text(req.body?.account_id);
    if(accountId.length<8||accountId.length>160)return fail(400,"INVALID_ACCOUNT","A valid Barkalmo account ID is required.");
    const result=await pool.query("select id,account_id,payload from billing_private.lms_school_entitlement_outbox where account_id=$1 and status<>'synced' order by source_version desc limit 1",[accountId]);
    if(!result.rows[0])return fail(404,"OUTBOX_NOT_FOUND","There is no pending LMS entitlement update for this account.");
    const row=result.rows[0],sync=await syncOutbox({outboxId:row.id,accountId,payload:row.payload,actorId});
    return reply(sync.status==="synced"?200:503,{ok:sync.status==="synced",sync_status:sync.status,error:sync.error||null});
   }
   return fail(404,"NOT_FOUND","The LMS subscription billing route was not found.");
  }catch(error){
   console.error("LMS account billing dispatch failed",{message:error?.message||"unknown"});
   return fail(500,"LMS_BILLING_FAILED","The LMS subscription billing request could not be completed.");
  }
 };
}
