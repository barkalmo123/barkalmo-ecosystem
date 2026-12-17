import {createHmac,timingSafeEqual,randomUUID} from "node:crypto";
import {createCentralPaystackAccountResolver} from "../billing/central-paystack-account.js";
const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const send=(s,d)=>new Response(JSON.stringify(d),{status:s,headers:H});
const fail=(s,c,m)=>send(s,{error:{code:c,message:m}});
const obj=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const str=v=>typeof v==="string"&&v.trim().length>0;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function parse(req){if(!(req.body instanceof Uint8Array)||req.body.length>32768)return null;try{const v=JSON.parse(new TextDecoder().decode(req.body));return obj(v)?v:null;}catch{return null;}}
const cents=v=>Math.round(Number(v)*100);
async function ensureBilling(pool,actor){
 const settings=await pool.query("select amount,currency,pricing_mode from billing_private.service_pricing where service_key='academy.activation' and active=true");
 const enrolled=await pool.query("select count(*)::int as count from academy_private.enrollments where learner_account_id=$1 and status not in ('cancelled','refunded')",[actor]);
 if(!enrolled.rows[0]?.count)return null;
 const pending=await pool.query("select exists(select 1 from academy_private.enrollments where learner_account_id=$1 and status in ('awaiting_quote','awaiting_payment')) as has_pending",[actor]);
 const account=await pool.query("insert into academy_private.learner_billing_accounts(learner_account_id,currency) values($1,'KES') on conflict(learner_account_id,currency) do update set updated_at=now() returning id,learner_account_id as \"learnerAccountId\",currency",[actor]);
 const id=account.rows[0].id;
 if(pending.rows[0]?.has_pending&&settings.rows[0]?.pricing_mode==="fixed"&&settings.rows[0]?.amount!==null&&settings.rows[0]?.amount!==undefined){
  await pool.query("insert into academy_private.billing_items(billing_account_id,learner_account_id,item_type,description,amount,currency) values($1,$2,'activation_fee','Academy learner activation fee',$3,'KES') on conflict do nothing",[id,actor,settings.rows[0].amount]);
 }
 await pool.query(`insert into academy_private.billing_items(billing_account_id,learner_account_id,enrollment_id,item_type,description,amount,currency)
 select $1,e.learner_account_id,e.id,'course_fee','Course fee · '||c.title,coalesce(e.quoted_amount,e.fee_amount,c.price_amount),coalesce(e.quoted_currency,e.fee_currency,c.currency)
 from academy_private.enrollments e join academy_private.courses c on c.id=e.course_id
 where e.learner_account_id=$2 and e.status not in ('cancelled','refunded') and coalesce(e.quoted_amount,e.fee_amount,c.price_amount) is not null
 on conflict(enrollment_id,item_type) do nothing`,[id,actor]);
 return account.rows[0];
}
async function billingData(pool,actor){
 const account=await ensureBilling(pool,actor);if(!account)return {account:null,summary:{totalFee:0,paid:0,arrears:0,currency:"KES"},items:[],payments:[]};
 const items=await pool.query(`select i.id,i.item_type as "itemType",i.description,i.amount,i.currency,i.created_at as "createdAt",i.enrollment_id as "enrollmentId",coalesce(sum(a.amount),0)::numeric(12,2) as paid,(i.amount-coalesce(sum(a.amount),0))::numeric(12,2) as arrears
 from academy_private.billing_items i left join academy_private.billing_allocations a on a.billing_item_id=i.id
 where i.billing_account_id=$1 group by i.id order by case when i.item_type='activation_fee' then 0 else 1 end,i.created_at,i.id`,[account.id]);
 const total=items.rows.reduce((s,x)=>s+Number(x.amount),0),paid=items.rows.reduce((s,x)=>s+Number(x.paid),0);
 const payments=await pool.query(`select p.id,p.reference,p.amount,p.currency,p.status,p.provider,p.channel,p.paid_at as "paidAt",p.created_at as "createdAt",
 coalesce((select json_agg(json_build_object('description',i.description,'amount',a.amount,'itemType',i.item_type,'enrollmentId',i.enrollment_id) order by i.created_at,i.id) from academy_private.billing_allocations a join academy_private.billing_items i on i.id=a.billing_item_id where a.payment_id=p.id),'[]'::json) as allocations
 from academy_private.billing_payments p where p.billing_account_id=$1 order by p.created_at desc`,[account.id]);
 return {account,summary:{totalFee:Number(total.toFixed(2)),paid:Number(paid.toFixed(2)),arrears:Number((total-paid).toFixed(2)),currency:account.currency.trim()},items:items.rows,payments:payments.rows};
}
async function settlePayment({pool,reference,providerData,actor=null}){
 const client=await pool.connect();
 try{
  await client.query("begin");
  const q=await client.query("select * from academy_private.billing_payments where reference=$1 for update",[reference]);
  if(!q.rowCount){await client.query("rollback");return {ok:false,status:404,code:"PAYMENT_NOT_FOUND",message:"Academy payment reference was not found."};}
  const p=q.rows[0];
  if(p.status==="paid"){await client.query("commit");return {ok:true,alreadyPaid:true,paymentId:p.id};}
  if(!providerData||providerData.status!=="success"||String(providerData.reference)!==p.reference||Number(providerData.amount)!==cents(p.amount)||String(providerData.currency).toUpperCase()!==String(p.currency).trim()){
   await client.query("rollback");return {ok:false,status:409,code:"PAYSTACK_VERIFICATION_MISMATCH",message:"Paystack's verified payment status, reference, amount or currency did not match the Academy invoice."};
  }
  const items=await client.query(`select i.id,i.amount-coalesce((select sum(a.amount) from academy_private.billing_allocations a where a.billing_item_id=i.id),0) as remaining,i.created_at,i.item_type
   from academy_private.billing_items i
   where i.billing_account_id=$1 and i.amount>coalesce((select sum(a.amount) from academy_private.billing_allocations a where a.billing_item_id=i.id),0)
   order by case when i.item_type='activation_fee' then 0 else 1 end,i.created_at,i.id for update of i`,[p.billing_account_id]);
  let remaining=Number(p.amount);
  for(const item of items.rows){
   if(remaining<=0)break;
   const allocation=Math.min(remaining,Number(item.remaining));
   if(allocation>0){await client.query("insert into academy_private.billing_allocations(payment_id,billing_item_id,amount) values($1,$2,$3) on conflict(payment_id,billing_item_id) do nothing",[p.id,item.id,allocation]);remaining=Number((remaining-allocation).toFixed(2));}
  }
  if(remaining>0){await client.query("rollback");return {ok:false,status:409,code:"PAYMENT_EXCEEDS_BALANCE",message:"The verified Paystack amount exceeds the learner's outstanding Academy balance. The payment requires finance reconciliation."};}
  await client.query("update academy_private.billing_payments set status='paid',provider_transaction_id=$2,channel=$3,paid_at=coalesce($4::timestamptz,now()),updated_at=now() where id=$1",[p.id,String(providerData.id??""),String(providerData.channel??""),providerData.paid_at??null]);
  await client.query("insert into academy_private.billing_events(billing_account_id,payment_id,actor_account_id,event_type,note,metadata) values($1,$2,$3,'payment_verified','Paystack payment verified and allocated to Academy fees.',$4::jsonb)",[p.billing_account_id,p.id,actor,JSON.stringify({reference:p.reference,amount:Number(p.amount),currency:String(p.currency).trim(),channel:providerData.channel??null})]);
  await client.query(`update academy_private.enrollments e set status='active',activated_at=coalesce(e.activated_at,now()),payment_verified_at=coalesce(e.payment_verified_at,now())
   where e.learner_account_id=$1 and e.status='awaiting_payment'
   and (not exists(select 1 from academy_private.billing_items activation where activation.learner_account_id=e.learner_account_id and activation.item_type='activation_fee') or exists(select 1 from academy_private.billing_items activation where activation.learner_account_id=e.learner_account_id and activation.item_type='activation_fee' and activation.amount<=coalesce((select sum(a.amount) from academy_private.billing_allocations a where a.billing_item_id=activation.id),0)))
   and exists(select 1 from academy_private.billing_items course where course.enrollment_id=e.id and course.item_type='course_fee' and (course.amount=0 or coalesce((select sum(a.amount) from academy_private.billing_allocations a where a.billing_item_id=course.id),0)>0))`,[p.learner_account_id]);
  await client.query("commit");return {ok:true,paymentId:p.id};
 }catch(e){await client.query("rollback").catch(()=>{});throw e;}finally{client.release();}
}
export function createAcademyBillingDispatch({pool,resolveAccess,resolveCentralPaystackAccount:resolveAccount=null,env=process.env,fetchImpl=fetch}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function"||typeof resolveAccess!=="function")throw new TypeError("Academy billing requires the shared database and trusted access resolver.");
 const resolveCentralPaystackAccount=resolveAccount||createCentralPaystackAccountResolver({pool,env});
 const appUrl=(env.BARKALMO_ACADEMY_PUBLIC_URL||"https://barkalmo-ecosystem-preview.onrender.com").replace(/\/$/,"");
 async function paystack(path,paymentAccount,init={}){const secret=paymentAccount?.credentials?.secretKey;if(!secret)throw Object.assign(new Error("The central Barkalmo Paystack account is unavailable."),{status:503,code:"PAYSTACK_NOT_CONFIGURED"});const r=await fetchImpl("https://api.paystack.co"+path,{...init,headers:{authorization:"Bearer "+secret,"content-type":"application/json",...(init.headers||{})}});const j=await r.json().catch(()=>null);if(!r.ok||!j?.status)throw Object.assign(new Error(j?.message||"Paystack request failed."),{status:502,code:"PAYSTACK_UPSTREAM_ERROR"});return j.data;}
 async function requirePaystackEnabled({accountId=null}={}){const q=await pool.query("select enabled from billing_private.payment_provider_settings where provider_key='paystack'");if(!q.rows[0]?.enabled)throw Object.assign(new Error("Paystack is currently inactive. The Ecosystem administrator must enable it in shared payment settings before Academy checkout can begin."),{status:409,code:"PAYSTACK_DISABLED"});return resolveCentralPaystackAccount({currency:"KES",accountId});}
 return async function dispatch(route,req){
  const actor=req.identity?.subject;
  try{
   if(route.id==="academy-admin-billing-settings"){
    if(!str(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in to manage Academy billing settings.");
    const access=await resolveAccess({accountId:actor}),caps=access?.capabilities||[];
    if(!caps.includes("admin:academy:courses:manage"))return fail(403,"FORBIDDEN","Academy course-management permission is required.");
    if(req.method==="GET"){const q=await pool.query("select amount as \"activationFeeAmount\",currency,pricing_mode as \"pricingMode\",updated_at as \"updatedAt\" from billing_private.service_pricing where service_key='academy.activation'");return send(200,{data:q.rows[0]||{activationFeeAmount:null,currency:"KES",pricingMode:"unset"}});}
    if(req.method==="PATCH"){const b=parse(req);if(!b||!(b.activationFeeAmount===null||Number.isFinite(Number(b.activationFeeAmount))&&Number(b.activationFeeAmount)>=0&&Number(b.activationFeeAmount)<=1000000))return fail(400,"INVALID_ACTIVATION_FEE","Set a non-negative activation fee in KES, or null to leave it unset.");
     const client=await pool.connect();try{await client.query("begin");
      const before=await client.query("select service_key,pricing_mode,amount,currency,billing_unit,active,version from billing_private.service_pricing where service_key='academy.activation' for update");
      if(!before.rowCount){await client.query("rollback");return fail(409,"ACTIVATION_PRICING_MISSING","The Academy activation pricing record is not initialized.");}
      const updated=await client.query("update billing_private.service_pricing set pricing_mode=$1,amount=$2,updated_by_account_id=$3,updated_at=now(),version=version+1 where service_key='academy.activation' returning service_key,pricing_mode,amount,currency,billing_unit,active,version,updated_at as \"updatedAt\"",[b.activationFeeAmount===null?"unset":"fixed",b.activationFeeAmount===null?null:Number(b.activationFeeAmount),actor]);
      await client.query("insert into billing_private.service_pricing_audit(service_key,actor_account_id,before_state,after_state,reason) values('academy.activation',$1,$2::jsonb,$3::jsonb,$4)",[actor,JSON.stringify(before.rows[0]),JSON.stringify(updated.rows[0]),"Academy activation fee updated through Academy billing settings"]);
      await client.query("commit");return send(200,{data:{activationFeeAmount:updated.rows[0].amount,currency:updated.rows[0].currency,pricingMode:updated.rows[0].pricing_mode,updatedAt:updated.rows[0].updatedAt},message:"Academy activation fee saved and audited in central service pricing. Existing invoices and paid amounts remain unchanged."});
     }catch(e){await client.query("rollback").catch(()=>{});throw e;}finally{client.release();}
    }
   }
   if(route.id==="academy-learner-billing"&&req.method==="GET"){
    if(!str(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in to view your Academy fee account.");
    return send(200,{data:await billingData(pool,actor)});
   }
   if(route.id==="academy-admin-billing-payments"&&req.method==="GET"){
    if(!str(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in to review Academy payments.");
    const access=await resolveAccess({accountId:actor}),caps=access?.capabilities||[];
    if(!caps.includes("admin:academy:courses:manage"))return fail(403,"FORBIDDEN","Academy course-management permission is required.");
    const rows=await pool.query(`select p.id,p.learner_account_id as "learnerAccountId",p.reference,p.amount,p.currency,p.status,p.provider,p.channel,p.provider_transaction_id as "providerTransactionId",p.created_at as "createdAt",p.paid_at as "paidAt",
     coalesce((select json_agg(json_build_object('description',i.description,'amount',a.amount,'itemType',i.item_type) order by i.created_at,i.id) from academy_private.billing_allocations a join academy_private.billing_items i on i.id=a.billing_item_id where a.payment_id=p.id),'[]'::json) as allocations
     from academy_private.billing_payments p order by case when p.status='pending' then 0 when p.status='failed' then 1 else 2 end,p.created_at desc limit 200`);
    const totals=await pool.query(`select count(*)::int as "paymentCount",count(*) filter(where status='pending')::int as "pendingCount",count(*) filter(where status='paid')::int as "paidCount",count(*) filter(where status='failed')::int as "failedCount",coalesce(sum(amount) filter(where status='paid'),0)::numeric(12,2) as "paidAmount" from academy_private.billing_payments`);
    const learners=await pool.query(`select a.learner_account_id as "learnerAccountId",coalesce(x.email,'') as email,a.currency,
      coalesce(sum(i.amount),0)::numeric(12,2) as "totalFees",
      coalesce(sum(coalesce(paid.amount,0)),0)::numeric(12,2) as "paidAmount",
      greatest(coalesce(sum(i.amount),0)-coalesce(sum(coalesce(paid.amount,0)),0),0)::numeric(12,2) as balance,
      count(distinct i.enrollment_id)::int as "courseCount",
      (select max(p.created_at) from academy_private.billing_payments p where p.billing_account_id=a.id) as "lastActivity"
     from academy_private.learner_billing_accounts a
     left join identity_private.accounts x on x.id=a.learner_account_id
     left join academy_private.billing_items i on i.billing_account_id=a.id
     left join (select billing_item_id,sum(amount) as amount from academy_private.billing_allocations group by billing_item_id) paid on paid.billing_item_id=i.id
     group by a.id,a.learner_account_id,a.currency,x.email order by balance desc,a.created_at desc limit 500`);
    return send(200,{data:{payments:rows.rows,learners:learners.rows,summary:totals.rows[0]||{paymentCount:0,pendingCount:0,paidCount:0,failedCount:0,paidAmount:0}},message:"Academy payment reconciliation and learner balances loaded. Balances are derived from invoice items and verified allocations."});
   }
   if(route.id==="academy-payment-initialize"&&req.method==="POST"){
    if(!str(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in before paying Academy fees.");
    const paymentAccount=await requirePaystackEnabled();
    const bill=await billingData(pool,actor);if(!bill.account)return fail(409,"NO_ACADEMY_BILLING","Request at least one Academy course before making a payment.");
     const activation=await pool.query("select pricing_mode from billing_private.service_pricing where service_key='academy.activation' and active=true");
     const hasPending=await pool.query("select exists(select 1 from academy_private.enrollments where learner_account_id=$1 and status in ('awaiting_quote','awaiting_payment')) as pending",[actor]);
     if(hasPending.rows[0]?.pending&&(!activation.rowCount||activation.rows[0].pricing_mode==="unset"))return fail(409,"ACTIVATION_PRICING_NOT_CONFIGURED","The Academy administrator must configure the learner activation fee as fixed or free before checkout.");
    const account=await pool.query("select email from identity_private.accounts where id=$1",[actor]);if(!account.rowCount)return fail(404,"LEARNER_ACCOUNT_NOT_FOUND","Learner account email was not found.");
    const requested=parse(req)?.amount,reference="BKAACAD"+randomUUID().replace(/-/g,"").toUpperCase();
    const client=await pool.connect();let saved,amount;
    try{
     await client.query("begin");
     await client.query("select id from academy_private.learner_billing_accounts where id=$1 for update",[bill.account.id]);
     const balance=await client.query(`select coalesce(sum(i.amount),0)::numeric(12,2) as total,coalesce(sum(a.paid),0)::numeric(12,2) as paid
      from academy_private.billing_items i left join (select billing_item_id,sum(amount) as paid from academy_private.billing_allocations group by billing_item_id) a on a.billing_item_id=i.id
      where i.billing_account_id=$1`,[bill.account.id]);
     const pending=await client.query("select coalesce(sum(amount),0)::numeric(12,2) as amount from academy_private.billing_payments where billing_account_id=$1 and status='pending'",[bill.account.id]);
     const available=Number((Number(balance.rows[0]?.total||0)-Number(balance.rows[0]?.paid||0)).toFixed(2));
     if(Number(pending.rows[0]?.amount||0)>0){await client.query("rollback");return fail(409,"PAYMENT_ALREADY_PENDING","A Paystack checkout is already pending. Complete it or verify its status before starting another instalment.");}
     amount=requested===undefined?available:Number(requested);
     if(available<=0){await client.query("rollback");return fail(409,"NO_BALANCE_DUE","Your Academy fees are fully paid.");}
     if(!Number.isFinite(amount)||amount<1||amount>available||Math.abs(amount*100-Math.round(amount*100))>0.0001){await client.query("rollback");return fail(400,"INVALID_PAYMENT_AMOUNT","Enter an instalment of at least KSh 1.00 that does not exceed your outstanding balance.");}
     saved=await client.query("insert into academy_private.billing_payments(billing_account_id,learner_account_id,reference,amount,currency,provider_account_id) values($1,$2,$3,$4,'KES',$5) returning id",[bill.account.id,actor,reference,amount,paymentAccount.accountId]);
     await client.query("insert into academy_private.billing_events(billing_account_id,payment_id,event_type,note,metadata) values($1,$2,'payment_initialized','Academy Paystack instalment initialized.',$3::jsonb)",[bill.account.id,saved.rows[0].id,JSON.stringify({amount,currency:"KES"})]);
     await client.query("commit");
    }catch(e){await client.query("rollback").catch(()=>{});throw e;}finally{client.release();}
    try{
     const checkout=await paystack("/transaction/initialize",paymentAccount,{method:"POST",body:JSON.stringify({email:account.rows[0].email,amount:cents(amount),currency:"KES",reference,callback_url:appUrl+"/academy-billing.html?reference="+encodeURIComponent(reference),metadata:{source:"barkalmo_academy",billing_payment_id:saved.rows[0].id,billing_account_id:bill.account.id,learner_account_id:actor,provider_account_id:paymentAccount.accountId}})});
     await pool.query("update academy_private.billing_payments set authorization_url=$2,access_code=$3,updated_at=now() where id=$1",[saved.rows[0].id,checkout.authorization_url,checkout.access_code]);
     return send(201,{data:{paymentId:saved.rows[0].id,reference,amount,currency:"KES",authorizationUrl:checkout.authorization_url,accessCode:checkout.access_code},message:"Paystack checkout is ready. Your fee balance updates after Paystack confirms payment."});
    }catch(e){await pool.query("update academy_private.billing_payments set status='failed',updated_at=now() where id=$1",[saved.rows[0].id]);await pool.query("insert into academy_private.billing_events(billing_account_id,payment_id,event_type,note,metadata) values($1,$2,'payment_failed','Paystack checkout initialization failed.',$3::jsonb)",[bill.account.id,saved.rows[0].id,JSON.stringify({reference,code:e.code||"PAYSTACK_UPSTREAM_ERROR"})]);throw e;}
   }
   if(route.id==="academy-payment-verify"&&req.method==="POST"){
    if(!str(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in to verify your Academy payment.");
    const b=parse(req);if(!b||!str(b.reference)||b.reference.length>120)return fail(400,"INVALID_REFERENCE","Provide your Paystack payment reference.");
    const own=await pool.query("select id,provider_account_id from academy_private.billing_payments where reference=$1 and learner_account_id=$2",[b.reference,actor]);if(!own.rowCount)return fail(404,"PAYMENT_NOT_FOUND","That Academy payment was not found on your account.");
    if(!own.rows[0].provider_account_id)return fail(409,"PAYMENT_ACCOUNT_REFERENCE_MISSING","This older payment has no recorded provider-account reference and requires finance reconciliation; it will not be checked against the current default account.");
    const paymentAccount=await requirePaystackEnabled({accountId:own.rows[0].provider_account_id});
    const data=await paystack("/transaction/verify/"+encodeURIComponent(b.reference),paymentAccount,{method:"GET"});
    if(["failed","abandoned","reversed"].includes(data.status)){await pool.query("update academy_private.billing_payments set status='failed',updated_at=now() where reference=$1 and learner_account_id=$2 and status='pending'",[b.reference,actor]);return fail(409,"PAYMENT_NOT_SUCCESSFUL","Paystack reports that this payment was not successful. You can try another instalment.");}
    const result=await settlePayment({pool,reference:b.reference,providerData:data,actor});
    if(!result.ok)return fail(result.status,result.code,result.message);
    return send(200,{data:{reference:b.reference,verified:true},message:"Paystack payment verified. Your consolidated Academy fee account has been updated."});
   }
   if(route.id==="academy-paystack-webhook"&&req.method==="POST"){
    const event=parse(req);if(!event||event.event!=="charge.success"||!str(event.data?.reference))return send(200,{received:true,ignored:true});
    const payment=await pool.query("select provider_account_id from academy_private.billing_payments where reference=$1",[event.data.reference]);
    if(!payment.rowCount)return send(200,{received:true,processed:false});
    if(!payment.rows[0].provider_account_id)return fail(409,"PAYMENT_ACCOUNT_REFERENCE_MISSING","This older payment has no recorded provider-account reference and requires finance reconciliation.");
    const paymentAccount=await requirePaystackEnabled({accountId:payment.rows[0].provider_account_id});
    const signature=req.headers?.get?.("x-paystack-signature")||"";
    const expected=createHmac("sha512",paymentAccount.credentials.secretKey).update(req.body||new Uint8Array()).digest("hex");
    const a=Buffer.from(signature),b=Buffer.from(expected);
    if(a.length!==b.length||!timingSafeEqual(a,b))return fail(401,"INVALID_WEBHOOK_SIGNATURE","Paystack webhook signature is invalid.");
    const result=await settlePayment({pool,reference:event.data.reference,providerData:event.data});
    if(!result.ok&&result.status!==404)return fail(result.status,result.code,result.message);
    return send(200,{received:true,processed:result.ok});
   }
   if(route.id==="academy-learner-billing"&&req.method==="GET")return fail(405,"METHOD_NOT_ALLOWED","Use GET to view your billing account.");
   return fail(404,"ROUTE_NOT_FOUND","Academy billing operation not found.");
  }catch(e){return fail(e.status||503,e.code||"ACADEMY_BILLING_UNAVAILABLE",e.status?e.message:"Academy billing is temporarily unavailable.");}
 };
}
