import {randomBytes,createHash,randomUUID,createHmac,timingSafeEqual} from "node:crypto";
const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:HEADERS});
const fail=(status,code,message)=>reply(status,{error:{code,message}});
const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const text=v=>typeof v==="string"&&v.trim().length>0;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const hash=v=>createHash("sha256").update(v).digest("hex");
function bodyOf(bytes){if(!(bytes instanceof Uint8Array))return null;try{const v=JSON.parse(new TextDecoder().decode(bytes));return object(v)?v:null;}catch{return null;}}
function clean(v,max){return text(v)?v.trim().slice(0,max):null;}
export function createHybridCyberDispatch({pool,resolveAccess,resolveCentralPaystackAccount=null,recordDepartmentServicePayment=null,env=process.env,fetchImpl=fetch}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function")throw new TypeError("Hybrid Cyber requires a transaction-capable database pool.");
 if(typeof resolveAccess!=="function")throw new TypeError("Hybrid Cyber requires the trusted access resolver.");
 return async function dispatch(route,req){
  const actor=req.identity?.subject;
  const syncDepartmentPayment=async(p,providerReference,paidAt)=>{
   if(!p.assigned_operator_id)return false;
   if(typeof recordDepartmentServicePayment!=="function")return false;
   try{
    const result=await recordDepartmentServicePayment({employeeAccountId:p.assigned_operator_id,providerReference:String(providerReference||p.reference||""),serviceKey:p.service_key,serviceName:p.service_name,sourceReference:"hybrid-cyber:"+p.request_id,amountMinor:Math.round(Number(p.amount)*100),currency:String(p.currency||"KES").toUpperCase(),paidAt:paidAt||p.paid_at||new Date().toISOString(),customerAccountId:p.customer_account_id||null,metadata:{requestReference:p.service_reference||null}});
    return result?.recorded===true;
   }catch{return false;}
  };
  const adminRoute=route.id.startsWith("hybrid-cyber-admin-")||route.id.startsWith("hybrid-cyber-operations-");
  const careRoute=route.id==="hybrid-cyber-care-queue"||route.id==="hybrid-cyber-care-update"||route.id==="hybrid-cyber-care-admin-thread"||route.id==="hybrid-cyber-care-admin-message";
  try{
   if(adminRoute||careRoute){
    if(!text(actor))return fail(401,"AUTH_REQUIRED","A verified staff account is required.");
    const access=await resolveAccess({accountId:actor}),caps=Array.isArray(access?.capabilities)?access.capabilities:[];
    const needed=careRoute?"cyber:care:manage":"cyber:operations:use";
    if(!caps.includes(needed)&&!caps.includes("admin:cyber:manage"))return fail(403,"FORBIDDEN","You do not have permission to use this Hybrid Cyber workspace.");
   }
   if(route.id==="hybrid-cyber-public-catalogue"&&req.method==="GET"){
    const q=await pool.query("select s.service_key as id,s.name,s.description,s.delivery_modes as modes,s.estimated_turnaround as turnaround,p.pricing_mode as \"pricingMode\",p.amount as \"priceAmount\",p.currency,p.billing_unit as \"billingUnit\" from cyber_private.service_catalogue s left join billing_private.service_pricing p on p.service_key='cyber.'||s.service_key where s.active=true order by s.sort_order,s.name");
    return reply(200,{data:q.rows});
   }
   if(route.id==="hybrid-cyber-public-updates"&&req.method==="GET"){
    const q=await pool.query("select id,title,body,category,starts_at as \"startsAt\",ends_at as \"endsAt\",created_at as \"createdAt\" from cyber_private.public_updates where status='published' and (starts_at is null or starts_at<=now()) and (ends_at is null or ends_at>now()) order by created_at desc limit 30");
    return reply(200,{data:q.rows});
   }
   if(route.id==="hybrid-cyber-public-contacts"&&req.method==="GET"){
    const q=await pool.query("select display_name as \"displayName\",role_title as \"roleTitle\",email,phone,whatsapp,is_primary as \"isPrimary\" from cyber_private.official_contacts where active=true order by is_primary desc,sort_order,display_name");
    return reply(200,{data:q.rows});
   }
   if(route.id==="hybrid-cyber-deliverable-download"&&req.method==="POST"){
    const b=bodyOf(req.body);if(!b||!UUID.test(b.requestId)||(!actor&&!text(b.guestTrackingToken)))return fail(400,"DOWNLOAD_ACCESS_REQUIRED","Provide the request and its private guest tracking token where applicable.");
    const q=await pool.query("select r.id,r.reference,r.customer_account_id,r.guest_token_hash,r.payment_status,r.status,r.output_storage_key,r.output_file_name,o.fulfilment_type from cyber_private.service_requests r join cyber_private.service_options o on o.id=r.service_option_id where r.id=$1",[b.requestId]);
    if(!q.rowCount)return fail(404,"REQUEST_NOT_FOUND","Cyber request not found.");
    const x=q.rows[0];if(actor?x.customer_account_id!==actor:(!x.guest_token_hash||x.guest_token_hash!==hash(b.guestTrackingToken)))return fail(403,"DOWNLOAD_ACCESS_DENIED","You cannot access this deliverable.");
    if(x.fulfilment_type!=="downloadable_output")return fail(409,"DOWNLOAD_NOT_APPLICABLE","This service is completed through an online application or assisted workflow, not a downloadable file.");
    if(x.payment_status==="awaiting_payment")return fail(402,"PAYMENT_REQUIRED","Payment is required before this download can be unlocked. Use the Pay now option on your request.");
    if(x.payment_status!=="paid"&&x.payment_status!=="not_required")return fail(409,"PAYMENT_NOT_VERIFIED","The payment must be verified before downloading.");
    if(!["ready_for_review","completed"].includes(x.status)||!x.output_storage_key)return fail(409,"DELIVERABLE_NOT_READY","The Cyber team has not uploaded the completed output yet.");
    const storageUrl=env.SUPABASE_URL||env.VITE_SUPABASE_URL,storageKey=env.SUPABASE_SERVICE_ROLE_KEY;
    if(!storageUrl||!storageKey)return fail(503,"DOWNLOAD_STORAGE_NOT_CONFIGURED","Secure deliverable storage is not configured on the API.");
    const key=x.output_storage_key.split("/").map(encodeURIComponent).join("/");
    const storageBase=storageUrl.endsWith("/")?storageUrl.slice(0,-1):storageUrl;const signed=await fetchImpl(storageBase+"/storage/v1/object/sign/cyber-deliverables/"+key,{method:"POST",headers:{apikey:storageKey,authorization:"Bearer "+storageKey,"content-type":"application/json"},body:JSON.stringify({expiresIn:300,download:x.output_file_name||true})});
    const payload=await signed.json().catch(()=>null);if(!signed.ok||!payload?.signedURL)return fail(502,"DOWNLOAD_SIGNING_FAILED","Could not create a secure download link.");
    const url=payload.signedURL.startsWith("http")?payload.signedURL:storageBase+"/storage/v1"+payload.signedURL;
    return reply(200,{data:{downloadUrl:url,fileName:x.output_file_name||"Barkalmo-service-output"},message:"Secure download unlocked. This link expires in five minutes."});
   }
   if(route.id==="hybrid-cyber-payment-initialize"&&req.method==="POST"){
    const b=bodyOf(req.body);if(!b||!UUID.test(b.requestId)||(!actor&&!text(b.guestTrackingToken)))return fail(400,"PAYMENT_REQUEST_REQUIRED","Provide the request and its private guest tracking token where applicable.");
    const phone=String(b.phone||"").replace(/[\s()-]/g,"");const normalizedPhone=/^0[17]\d{8}$/.test(phone)?"+254"+phone.slice(1):/^254[17]\d{8}$/.test(phone)?"+"+phone:/^\+254[17]\d{8}$/.test(phone)?phone:null;
    if(!normalizedPhone)return fail(400,"MPESA_PHONE_INVALID","Enter a valid Kenyan Safaricom number, for example 0712345678.");
    const owned=await pool.query("select r.id,r.reference,r.customer_account_id,r.guest_email,r.guest_token_hash,r.payment_status,r.payment_amount,r.payment_currency,o.fulfilment_type,o.name as option_name from cyber_private.service_requests r join cyber_private.service_options o on o.id=r.service_option_id where r.id=$1",[b.requestId]);
    if(!owned.rowCount)return fail(404,"REQUEST_NOT_FOUND","Cyber service request not found.");
    const x=owned.rows[0];if(actor?x.customer_account_id!==actor:(!x.guest_token_hash||x.guest_token_hash!==hash(b.guestTrackingToken)))return fail(403,"REQUEST_ACCESS_DENIED","You cannot pay for this service request.");let chargeId=null,chargeStage=null;if(b.chargeId){const charge=await pool.query("select id,charge_stage,amount,currency,status from cyber_private.service_request_charges where id=$1 and request_id=$2",[b.chargeId,x.id]);if(!charge.rowCount)return fail(404,"CHARGE_NOT_FOUND","This payment item was not found.");if(!["awaiting_payment","failed"].includes(charge.rows[0].status))return fail(409,"CHARGE_NOT_DUE","This charge is not awaiting payment.");chargeId=charge.rows[0].id;chargeStage=charge.rows[0].charge_stage;x.payment_amount=charge.rows[0].amount;x.payment_currency=charge.rows[0].currency;}
    if(!chargeId&&x.payment_status==="paid")return reply(200,{data:{alreadyPaid:true,reference:x.reference,accountName:"Barkalmo account"},message:"This service is already paid."});
    if((!chargeId&&x.payment_status!=="awaiting_payment")||!Number(x.payment_amount)||Number(x.payment_amount)<=0)return fail(409,"PAYMENT_NOT_REQUIRED","This service does not currently have an outstanding fixed fee.");
    if(String(x.payment_currency||"KES").toUpperCase()!=="KES")return fail(409,"PAYMENT_CURRENCY_UNSUPPORTED","Direct M-Pesa PIN confirmation is currently available for KES payments only.");
    const setting=await pool.query("select enabled,configuration from billing_private.payment_provider_settings where provider_key='paystack'");
    if(!setting.rows[0]?.enabled)return fail(409,"PAYMENT_UNAVAILABLE","Barkalmo payments are not active yet. Please contact customer care.");
    if(typeof resolveCentralPaystackAccount!=="function")return fail(503,"PAYMENT_NOT_CONFIGURED","Barkalmo's central payment account is not configured yet. No payment has been taken.");
    let centralAccount;try{centralAccount=await resolveCentralPaystackAccount({currency:x.payment_currency||"KES"});}catch{return fail(503,"PAYMENT_ACCOUNT_UNAVAILABLE","Barkalmo's verified payment account is unavailable. Please contact customer care.");}
    const secret=centralAccount?.credentials?.secretKey;if(!text(secret)||!text(centralAccount?.accountId))return fail(503,"PAYMENT_NOT_CONFIGURED","Barkalmo's central payment account is not configured yet. No payment has been taken.");
    const reference="BKCYB"+randomUUID().replace(/-/g,"").toUpperCase();
    const payment=await pool.query("insert into cyber_private.service_payments(request_id,reference,amount,currency,provider,provider_account_id,status,charge_id) values($1,$2,$3,$4,'paystack',$5,'pending',$6) returning id",[x.id,reference,x.payment_amount,x.payment_currency||"KES",centralAccount.accountId,chargeId]);
    const email=x.customer_account_id?(await pool.query("select email from identity_private.accounts where id=$1",[x.customer_account_id])).rows[0]?.email:x.guest_email;
    if(!email){await pool.query("update cyber_private.service_payments set status='failed',updated_at=now() where id=$1",[payment.rows[0].id]);return fail(400,"PAYMENT_EMAIL_REQUIRED","A valid email is required to initialize secure M-Pesa payment.");}
    const response=await fetchImpl("https://api.paystack.co/charge",{method:"POST",headers:{authorization:"Bearer "+secret,"content-type":"application/json"},body:JSON.stringify({email,amount:Math.round(Number(x.payment_amount)*100),currency:"KES",reference,mobile_money:{phone:normalizedPhone,provider:"mpesa"},metadata:{source:"barkalmo_hybrid_cyber",cyber_request_id:x.id,service_reference:x.reference,service_option:x.option_name,charge_id:chargeId,charge_stage:chargeStage}})});
    const payload=await response.json().catch(()=>null);if(!response.ok||!payload?.status||!payload.data?.reference){await pool.query("update cyber_private.service_payments set status='failed',updated_at=now() where id=$1",[payment.rows[0].id]);return fail(502,"PAYMENT_PROMPT_FAILED","Could not send the M-Pesa prompt. Check the number and try again.");}
    await pool.query("update cyber_private.service_payments set provider_transaction_id=$2,access_code=$3,updated_at=now() where id=$1",[payment.rows[0].id,String(payload.data.id||""),clean(payload.data.status,80)]);
    const accountName=clean(centralAccount.displayName,100)||clean(setting.rows[0]?.configuration?.accountName,100)||"Barkalmo account";
    return reply(201,{data:{reference,amount:x.payment_amount,currency:"KES",accountName,promptStatus:payload.data.status||"pending",displayText:"Check your phone and enter your M-Pesa PIN on the handset to approve the payment. Never share your PIN with Barkalmo.",expiresInSeconds:180},message:"Payment prompt sent for "+accountName+". Enter your M-Pesa PIN on your phone to approve."});
   }
   if(route.id==="hybrid-cyber-payment-verify"&&req.method==="POST"){
    const b=bodyOf(req.body);if(!b||!text(b.reference))return fail(400,"PAYMENT_REFERENCE_REQUIRED","Provide your payment reference.");
    const q=await pool.query("select p.id,p.request_id,p.amount,p.currency,p.status,p.provider_account_id,p.provider_transaction_id,p.paid_at,p.charge_id,c.charge_stage,r.customer_account_id,r.guest_token_hash,r.payment_status,r.assigned_operator_id,r.service_key,r.reference as service_reference,s.name as service_name from cyber_private.service_payments p left join cyber_private.service_request_charges c on c.id=p.charge_id join cyber_private.service_requests r on r.id=p.request_id join cyber_private.service_catalogue s on s.service_key=r.service_key where p.reference=$1",[b.reference]);
    if(!q.rowCount)return fail(404,"PAYMENT_NOT_FOUND","Payment reference not found.");
    const p=q.rows[0];if(actor?p.customer_account_id!==actor:(!text(b.guestTrackingToken)||p.guest_token_hash!==hash(b.guestTrackingToken)))return fail(403,"PAYMENT_ACCESS_DENIED","You cannot verify this payment.");
    if(p.status==="paid"){const synced=await syncDepartmentPayment(p,p.provider_transaction_id,p.paid_at);if(!synced)return fail(503,"DEPARTMENT_PAYMENT_SYNC_PENDING","Payment is verified, but the HR service-payment ledger could not be updated yet. Retry verification shortly.");return reply(200,{data:{verified:true,reference:b.reference},message:"Payment already verified."});}
    if(!text(p.provider_account_id))return fail(409,"PAYMENT_ACCOUNT_UNLINKED","This historical payment is not linked to its original provider account and cannot be safely verified automatically. Please contact customer care for reconciliation.");
     if(typeof resolveCentralPaystackAccount!=="function")return fail(503,"PAYMENT_NOT_CONFIGURED","Central payment verification is not configured yet.");
     let centralAccount;try{centralAccount=await resolveCentralPaystackAccount({currency:p.currency,accountId:p.provider_account_id});}catch{return fail(503,"PAYMENT_ACCOUNT_UNAVAILABLE","The original payment account is unavailable. Please contact customer care.");}
     const secret=centralAccount?.credentials?.secretKey;if(!text(secret))return fail(503,"PAYMENT_NOT_CONFIGURED","Central payment verification is not configured yet.");
    const response=await fetchImpl("https://api.paystack.co/transaction/verify/"+encodeURIComponent(b.reference),{headers:{authorization:"Bearer "+secret}});
    const payload=await response.json().catch(()=>null),d=payload?.data;
    if(!response.ok||!payload?.status||!d)return fail(502,"PAYMENT_VERIFICATION_FAILED","Could not verify this payment right now.");
    if(d.status!=="success"||d.reference!==b.reference||Number(d.amount)!==Math.round(Number(p.amount)*100)||String(d.currency).toUpperCase()!==String(p.currency).trim())return fail(409,"PAYMENT_NOT_CONFIRMED","The payment has not been confirmed for the exact amount and currency.");
    const client=await pool.connect();try{await client.query("begin");await client.query("update cyber_private.service_payments set status='paid',provider_transaction_id=$2,paid_at=now(),updated_at=now() where id=$1",[p.id,String(d.id||"")]);if(p.charge_id){await client.query("update cyber_private.service_request_charges set status='paid',provider_transaction_id=$2,paid_at=now(),updated_at=now() where id=$1",[p.charge_id,String(d.id||"")]);if(p.charge_stage==="service_start")await client.query("update cyber_private.service_requests set payment_status='paid',updated_at=now(),version=version+1 where id=$1",[p.request_id]);}else await client.query("update cyber_private.service_requests set payment_status='paid',updated_at=now(),version=version+1 where id=$1",[p.request_id]);await client.query("commit");const synced=p.charge_id&&p.charge_stage!=="service_start"?true:await syncDepartmentPayment(p,d.id,d.paid_at||d.transaction_date);if(!synced&&p.assigned_operator_id)return fail(503,"DEPARTMENT_PAYMENT_SYNC_PENDING","Payment is verified, but the HR service-payment ledger could not be updated yet. Retry verification shortly.");return reply(200,{data:{verified:true,reference:b.reference,departmentPaymentRecorded:synced},message:"Payment verified. The Cyber team can now proceed or release the paid deliverable."});}catch(e){await client.query("rollback").catch(()=>{});throw e;}finally{client.release();}
   }
   if(route.id==="hybrid-cyber-paystack-webhook"&&req.method==="POST"){
    const event=bodyOf(req.body);if(event?.event!=="charge.success"||!text(event.data?.reference))return reply(200,{received:true,ignored:true});
    const p=await pool.query("select p.id,p.request_id,p.amount,p.currency,p.status,p.provider_account_id,p.provider_transaction_id,p.paid_at,p.charge_id,c.charge_stage,r.assigned_operator_id,r.service_key,r.reference as service_reference,r.customer_account_id,s.name as service_name from cyber_private.service_payments p left join cyber_private.service_request_charges c on c.id=p.charge_id join cyber_private.service_requests r on r.id=p.request_id join cyber_private.service_catalogue s on s.service_key=r.service_key where p.reference=$1",[event.data.reference]);if(!p.rowCount)return reply(200,{received:true,processed:false});
    const payment=p.rows[0];if(!text(payment.provider_account_id))return reply(200,{received:true,processed:false,reason:"original_account_unavailable"});
    if(typeof resolveCentralPaystackAccount!=="function")return fail(503,"PAYSTACK_NOT_CONFIGURED","Central payment webhook verification is not configured.");
    let centralAccount;try{centralAccount=await resolveCentralPaystackAccount({currency:payment.currency,accountId:payment.provider_account_id});}catch{return fail(503,"PAYMENT_ACCOUNT_UNAVAILABLE","The original payment account is unavailable for webhook verification.");}
    const secret=centralAccount?.credentials?.secretKey;if(!text(secret))return fail(503,"PAYSTACK_NOT_CONFIGURED","Central payment webhook verification is not configured.");
    const signature=req.headers?.get?.("x-paystack-signature")||"",expected=createHmac("sha512",secret).update(req.body||new Uint8Array()).digest("hex"),a=Buffer.from(signature),z=Buffer.from(expected);
    if(a.length!==z.length||!timingSafeEqual(a,z))return fail(401,"INVALID_WEBHOOK_SIGNATURE","Invalid payment notification signature.");
    if(event.data.status!=="success"||Number(event.data.amount)!==Math.round(Number(payment.amount)*100)||String(event.data.currency).toUpperCase()!==String(payment.currency).trim())return fail(409,"PAYMENT_MISMATCH","Payment webhook amount or currency did not match.");
    const client=await pool.connect();try{await client.query("begin");await client.query("update cyber_private.service_payments set status='paid',provider_transaction_id=$2,paid_at=now(),updated_at=now() where id=$1",[payment.id,String(event.data.id||"")]);if(payment.charge_id){await client.query("update cyber_private.service_request_charges set status='paid',provider_transaction_id=$2,paid_at=now(),updated_at=now() where id=$1",[payment.charge_id,String(event.data.id||"")]);if(payment.charge_stage==="service_start")await client.query("update cyber_private.service_requests set payment_status='paid',updated_at=now(),version=version+1 where id=$1",[payment.request_id]);}else await client.query("update cyber_private.service_requests set payment_status='paid',updated_at=now(),version=version+1 where id=$1",[payment.request_id]);await client.query("commit");const synced=payment.charge_id&&payment.charge_stage!=="service_start"?true:await syncDepartmentPayment(payment,event.data.id,event.data.paid_at||event.data.transaction_date);if(!synced&&payment.assigned_operator_id)return fail(503,"DEPARTMENT_PAYMENT_SYNC_PENDING","Payment is verified, but the HR service-payment ledger could not be updated yet. Paystack may retry this notification.");return reply(200,{received:true,processed:true,departmentPaymentRecorded:synced});}catch(e){await client.query("rollback").catch(()=>{});throw e;}finally{client.release();}
   }
   if(route.id==="hybrid-cyber-public-options"&&req.method==="GET"){
    const serviceKey=clean(new URLSearchParams(req.search||"").get("service"),64);
    const q=await pool.query("select id,service_key as \"serviceId\",option_key as \"optionKey\",name,description,fulfilment_type as \"fulfilmentType\",pricing_mode as \"pricingMode\",amount,currency,output_label as \"outputLabel\",customer_instructions as \"customerInstructions\",required_documents as \"requiredDocuments\",questionnaire_schema as \"questionnaireSchema\",start_payment_required as \"startPaymentRequired\",unlock_payment_required as \"unlockPaymentRequired\",official_service as \"officialService\",official_portal_url as \"officialPortalUrl\" from cyber_private.service_options where active=true and ($1::text is null or service_key=$1) order by service_key,sort_order,name",[serviceKey]);
    return reply(200,{data:q.rows});
   }
   if(route.id==="hybrid-cyber-admin-options"&&req.method==="GET"){
    const q=await pool.query("select id,service_key as \"serviceId\",option_key as \"optionKey\",name,description,fulfilment_type as \"fulfilmentType\",pricing_mode as \"pricingMode\",amount,currency,output_label as \"outputLabel\",customer_instructions as \"customerInstructions\",required_documents as \"requiredDocuments\",questionnaire_schema as \"questionnaireSchema\",start_payment_required as \"startPaymentRequired\",unlock_payment_required as \"unlockPaymentRequired\",official_service as \"officialService\",official_portal_url as \"officialPortalUrl\",active,sort_order as \"sortOrder\" from cyber_private.service_options order by service_key,sort_order,name");
    return reply(200,{data:q.rows});
   }
   if(route.id==="hybrid-cyber-admin-options"){
    const b=bodyOf(req.body),parts=req.pathname.split("/"),m=parts.length===5?[null,null]:parts.length===6&&UUID.test(parts[5])?[null,parts[5]]:null;
    if(!m)return fail(404,"OPTION_NOT_FOUND","Service option not found.");
    if(req.method==="POST"||req.method==="PATCH"){
     if(!b||!text(b.serviceId)||!text(b.optionKey)||!/^[a-z0-9][a-z0-9-]{1,60}$/.test(b.optionKey)||!text(b.name)||b.name.length>120||typeof b.description!=="string"||b.description.length>1200||!(b.customerInstructions===undefined||typeof b.customerInstructions==="string"&&b.customerInstructions.length<=2000)||!(b.requiredDocuments===undefined||Array.isArray(b.requiredDocuments)&&b.requiredDocuments.length<=30&&b.requiredDocuments.every(x=>typeof x==="string"&&x.trim().length>0&&x.length<=160))||!["online_application","downloadable_output","assisted_service"].includes(b.fulfilmentType)||!["unset","free","fixed","quote_required"].includes(b.pricingMode)||! /^[A-Z]{3}$/.test(b.currency||"KES")||typeof (b.active??true)!=="boolean"||!(b.questionnaireSchema===undefined||Array.isArray(b.questionnaireSchema)&&b.questionnaireSchema.length<=40&&b.questionnaireSchema.every(f=>object(f)&&text(f.key)&&text(f.label)&&["text","textarea","select","date"].includes(f.type)&&typeof f.required==="boolean"&&(f.type!=="select"||Array.isArray(f.options)&&f.options.length<=50)))||typeof (b.startPaymentRequired??true)!=="boolean"||typeof (b.unlockPaymentRequired??false)!=="boolean"||typeof (b.officialService??false)!=="boolean"||!(b.officialPortalUrl===undefined||b.officialPortalUrl===null||typeof b.officialPortalUrl==="string"&&b.officialPortalUrl.length<=500&&/^https:\/\//.test(b.officialPortalUrl)))return fail(400,"INVALID_OPTION","Check service, option key, name, fulfilment and pricing fields.");
     const amount=b.pricingMode==="fixed"?Number(b.amount):null;if(b.pricingMode==="fixed"&&(!Number.isFinite(amount)||amount<0))return fail(400,"INVALID_PRICE","Enter a valid amount for a fixed price.");
     const v=[b.serviceId,b.optionKey,b.name.trim(),b.description.trim(),b.fulfilmentType,b.pricingMode,amount,b.currency||"KES",clean(b.outputLabel,160),b.active??true,Number.isInteger(b.sortOrder)?b.sortOrder:100,actor,clean(b.customerInstructions,2000),JSON.stringify((b.requiredDocuments||[]).map(x=>x.trim())),JSON.stringify(b.questionnaireSchema||[]),b.startPaymentRequired??true,b.unlockPaymentRequired??false,b.officialService??false,clean(b.officialPortalUrl,500)];
     if(req.method==="POST"){const q=await pool.query("insert into cyber_private.service_options(service_key,option_key,name,description,fulfilment_type,pricing_mode,amount,currency,output_label,active,sort_order,updated_by,customer_instructions,required_documents,questionnaire_schema,start_payment_required,unlock_payment_required,official_service,official_portal_url) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb,$15::jsonb,$16,$17,$18,$19) returning id,name",[...v]);return reply(201,{data:q.rows[0]});}
     if(!m[1]||!UUID.test(m[1]))return fail(404,"OPTION_NOT_FOUND","Service option not found.");
     const q=await pool.query("update cyber_private.service_options set service_key=$2,option_key=$3,name=$4,description=$5,fulfilment_type=$6,pricing_mode=$7,amount=$8,currency=$9,output_label=$10,active=$11,sort_order=$12,updated_by=$13,customer_instructions=$14,required_documents=$15::jsonb,questionnaire_schema=$16::jsonb,start_payment_required=$17,unlock_payment_required=$18,official_service=$19,official_portal_url=$20,updated_at=now() where id=$1 returning id,name",[m[1],...v]);return q.rowCount?reply(200,{data:q.rows[0]}):fail(404,"OPTION_NOT_FOUND","Service option not found.");
    }
    if(req.method==="DELETE"){if(!m[1]||!UUID.test(m[1]))return fail(404,"OPTION_NOT_FOUND","Service option not found.");const q=await pool.query("update cyber_private.service_options set active=false,updated_by=$2,updated_at=now() where id=$1 returning id",[m[1],actor]);return q.rowCount?reply(200,{data:{deactivated:true}}):fail(404,"OPTION_NOT_FOUND","Service option not found.");}
   }
   if(route.id==="hybrid-cyber-customer-create"&&req.method==="POST"){
    const b=bodyOf(req.body);
    if(!b||!text(b.serviceId)||!["remote","onsite"].includes(b.deliveryMode)||!text(b.summary)||b.summary.trim().length<8||b.summary.length>180||!(b.details===undefined||typeof b.details==="string")||(b.details||"").length>5000||!["ecosystem","phone","email"].includes(b.preferredContact||"ecosystem"))return fail(400,"INVALID_REQUEST","Select a service, delivery mode and provide a request summary.");
    if(!actor&&(!text(b.customerName)||b.customerName.trim().length>120||!text(b.contactEmail)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.contactEmail)||b.contactEmail.length>254))return fail(400,"GUEST_CONTACT_REQUIRED","Guest applications require your name and a valid email address.");
    if(!actor&&!text(b.contactPhone))return fail(400,"GUEST_PHONE_REQUIRED","Please provide a phone number so the service team can reach you.");
    if(actor){const access=await resolveAccess({accountId:actor});if(!access?.capabilities?.includes("cyber:request:create")&&!access?.capabilities?.includes("cyber:operations:use")&&!access?.capabilities?.includes("admin:cyber:manage"))return fail(403,"FORBIDDEN","Your account cannot submit Hybrid Cyber requests.");}
    const service=await pool.query("select s.service_key,s.delivery_modes from cyber_private.service_catalogue s where s.service_key=$1 and s.active=true",[b.serviceId]);
    if(!service.rowCount||!service.rows[0].delivery_modes.includes(b.deliveryMode))return fail(400,"SERVICE_UNAVAILABLE","That service or delivery mode is not currently available.");
    if(!text(b.optionId))return fail(400,"SERVICE_OPTION_REQUIRED","Choose the specific service you need, such as KRA, eCitizen, NTSA or HELB.");
    const option=await pool.query("select id,service_key,fulfilment_type,pricing_mode,amount,currency,name,questionnaire_schema,start_payment_required,unlock_payment_required,official_service,official_portal_url from cyber_private.service_options where id=$1 and service_key=$2 and active=true",[b.optionId,b.serviceId]);
    if(!option.rowCount)return fail(400,"SERVICE_OPTION_UNAVAILABLE","That specific service option is unavailable.");
    const chosen=option.rows[0];
    const schema=Array.isArray(chosen.questionnaire_schema)?chosen.questionnaire_schema:[];
    const answers=b.intakeAnswers&&typeof b.intakeAnswers==="object"&&!Array.isArray(b.intakeAnswers)?b.intakeAnswers:{};
    for(const field of schema){
     if(!field||typeof field.key!=="string"||typeof field.label!=="string")return fail(503,"INVALID_INTAKE_CONFIGURATION","This service questionnaire is not configured correctly.");
     const value=answers[field.key];
     if(field.required&&(value===undefined||value===null||String(value).trim()===""))return fail(400,"INTAKE_ANSWER_REQUIRED","Please complete: "+field.label);
     if(value!==undefined&&String(value).length>2000)return fail(400,"INTAKE_ANSWER_TOO_LONG","One of your answers is too long.");
     if(field.type==="select"&&value!==undefined&&(!Array.isArray(field.options)||!field.options.includes(value)))return fail(400,"INTAKE_ANSWER_INVALID","Choose a valid answer for: "+field.label);
    }
    const charge=chosen.pricing_mode==="fixed"?Number(chosen.amount):0;
    const paymentStatus=chosen.pricing_mode==="fixed"&&charge>0&&chosen.start_payment_required!==false?"awaiting_payment":"not_required";
    const guestToken=actor?null:randomBytes(32).toString("base64url"),client=await pool.connect();
    try{
     await client.query("begin");
     const q=await client.query("insert into cyber_private.service_requests(customer_account_id,service_key,service_option_id,delivery_mode,contact_phone,contact_email,preferred_contact,preferred_time,summary,details,guest_name,guest_email,guest_token_hash,guest_token_expires_at,payment_status,payment_amount,payment_currency,intake_answers) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,case when $13::text is null then null else now()+interval '30 days' end,$14,$15,$16,$17::jsonb) returning id,reference,service_key as \"serviceId\",service_option_id as \"serviceOptionId\",delivery_mode as \"deliveryMode\",status,payment_status as \"paymentStatus\",payment_amount as \"paymentAmount\",payment_currency as \"paymentCurrency\",version,created_at as \"createdAt\"",[actor||null,b.serviceId,chosen.id,b.deliveryMode,clean(b.contactPhone,30),clean(b.contactEmail,254)?.toLowerCase()||null,b.preferredContact||"ecosystem",clean(b.preferredTime,120),b.summary.trim(),clean(b.details,5000)||"",actor?null:b.customerName.trim(),actor?null:b.contactEmail.trim().toLowerCase(),guestToken?hash(guestToken):null,paymentStatus,charge,chosen.currency,JSON.stringify(answers)]);
     if(paymentStatus==="awaiting_payment")await client.query("insert into cyber_private.service_request_charges(request_id,charge_stage,description,amount,currency,created_by) values($1,'service_start',$2,$3,$4,$5)",[q.rows[0].id,"Barkalmo service-start charge · "+chosen.name,charge,chosen.currency||"KES",actor||null]);await client.query("insert into cyber_private.service_request_events(request_id,actor_account_id,event_type,to_status,note) values($1,$2,'request_created','received',$3)",[q.rows[0].id,actor||null,actor?"Customer submitted a service request.":"Guest submitted a service request."]);
     await client.query("commit");return reply(201,{data:{...q.rows[0],serviceOptionName:chosen.name,fulfilmentType:chosen.fulfilment_type,guestTrackingToken:guestToken||undefined},message:paymentStatus==="awaiting_payment"?"Application recorded. Payment is required before online processing or download unlock.": "Application recorded."});
    }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
   }
   if(route.id==="hybrid-cyber-customer-list"&&req.method==="GET"){
    if(!text(actor))return fail(401,"AUTH_REQUIRED","Sign in to view requests linked to your account.");
    const q=await pool.query("select r.id,r.reference,r.service_key as \"serviceId\",s.name as \"serviceName\",r.delivery_mode as \"deliveryMode\",r.summary,r.status,r.payment_status as \"paymentStatus\",r.payment_amount as \"paymentAmount\",r.payment_currency as \"paymentCurrency\",r.version,r.created_at as \"createdAt\",r.updated_at as \"updatedAt\" from cyber_private.service_requests r join cyber_private.service_catalogue s on s.service_key=r.service_key where r.customer_account_id=$1 order by r.created_at desc limit 100",[actor]);
    return reply(200,{data:q.rows});
   }
   if(route.id==="hybrid-cyber-guest-track"&&req.method==="POST"){
    const b=bodyOf(req.body);if(!b||!text(b.reference)||!text(b.token))return fail(400,"INVALID_TRACKING_DETAILS","Enter your request reference and private tracking token.");
    const q=await pool.query("select r.id,r.reference,s.name as \"serviceName\",r.delivery_mode as \"deliveryMode\",r.summary,r.status,r.payment_status as \"paymentStatus\",r.payment_amount as \"paymentAmount\",r.payment_currency as \"paymentCurrency\",r.created_at as \"createdAt\",r.updated_at as \"updatedAt\" from cyber_private.service_requests r join cyber_private.service_catalogue s on s.service_key=r.service_key where r.reference=$1 and r.guest_token_hash=$2 and r.guest_token_expires_at>now() and r.customer_account_id is null",[b.reference.trim().toUpperCase(),hash(b.token)]);
    if(!q.rowCount)return fail(404,"TRACKING_NOT_FOUND","No matching guest request was found. Check the reference and token.");
    return reply(200,{data:q.rows[0]});
   }
   if(route.id==="hybrid-cyber-admin-catalogue"&&req.method==="GET"){
    const q=await pool.query("select s.service_key as id,s.name,s.description,s.delivery_modes as modes,s.estimated_turnaround as turnaround,s.active,s.sort_order,p.pricing_mode as \"pricingMode\",p.amount as \"priceAmount\",p.currency,p.billing_unit as \"billingUnit\",p.version as \"pricingVersion\" from cyber_private.service_catalogue s left join billing_private.service_pricing p on p.service_key='cyber.'||s.service_key order by s.sort_order,s.name");return reply(200,{data:q.rows});
   }
   if(route.id==="hybrid-cyber-admin-catalogue-update"&&req.method==="PATCH"){
    const m=/^\/api\/admin\/hybrid-cyber\/services\/([a-z][a-z0-9-]{2,60})$/.exec(req.pathname),b=bodyOf(req.body);
    if(!m)return fail(404,"SERVICE_NOT_FOUND","The service was not found.");
    if(!b||!text(b.name)||b.name.trim().length<2||b.name.trim().length>120||typeof b.description!=="string"||b.description.length>1200||!Array.isArray(b.modes)||!b.modes.length||b.modes.some(x=>!["remote","onsite"].includes(x))||new Set(b.modes).size!==b.modes.length||typeof b.active!=="boolean"||!["unset","free","fixed","quote_required","usage_based","rule_based"].includes(b.pricingMode)||! /^[A-Z]{3}$/.test(b.currency||"KES")||!Number.isInteger(b.sortOrder??100))return fail(400,"INVALID_SERVICE","Check the service name, description, delivery, pricing and display order.");
    const amount=b.pricingMode==="fixed"?Number(b.priceAmount):null;if(b.pricingMode==="fixed"&&(!Number.isFinite(amount)||amount<0))return fail(400,"INVALID_PRICE","A fixed price must be a non-negative amount.");
    const c=await pool.connect();try{await c.query("begin");const current=await c.query("select service_key from cyber_private.service_catalogue where service_key=$1 for update",[m[1]]);if(!current.rowCount){await c.query("rollback");return fail(404,"SERVICE_NOT_FOUND","The service was not found.");}
     await c.query("update cyber_private.service_catalogue set name=$2,description=$3,delivery_modes=$4,estimated_turnaround=$5,active=$6,sort_order=$7,updated_at=now() where service_key=$1",[m[1],b.name.trim(),b.description.trim(),b.modes,clean(b.turnaround,120)||"To be confirmed",b.active,b.sortOrder??100]);
     await c.query("insert into billing_private.service_pricing(service_key,product_area,service_name,description,pricing_mode,amount,currency,billing_unit,active,updated_by_account_id) values($1,'cyber',$2,$3,$4,$5,$6,$7,true,$8) on conflict(service_key) do update set service_name=excluded.service_name,description=excluded.description,pricing_mode=excluded.pricing_mode,amount=excluded.amount,currency=excluded.currency,billing_unit=excluded.billing_unit,active=true,version=billing_private.service_pricing.version+1,updated_by_account_id=excluded.updated_by_account_id,updated_at=now()",["cyber."+m[1],b.name.trim(),b.description.trim(),b.pricingMode,amount,b.currency,clean(b.billingUnit,80),actor]);await c.query("commit");return reply(200,{data:{id:m[1],updated:true}});
    }catch(e){await c.query("rollback").catch(()=>{});throw e;}finally{c.release();}
   }
   if(route.id==="hybrid-cyber-operations-queue"&&req.method==="GET"){
    const q=await pool.query("select r.id,r.reference,r.customer_account_id as \"customerAccountId\",r.guest_name as \"guestName\",r.guest_email as \"guestEmail\",r.service_key as \"serviceId\",s.name as \"serviceName\",r.delivery_mode as \"deliveryMode\",r.contact_phone as \"contactPhone\",r.contact_email as \"contactEmail\",r.preferred_contact as \"preferredContact\",r.summary,r.details,r.status,r.payment_status as \"paymentStatus\",r.payment_amount as \"paymentAmount\",r.payment_currency as \"paymentCurrency\",o.name as \"serviceOptionName\",r.assigned_operator_id as \"assignedOperatorId\",r.quoted_amount as \"quotedAmount\",r.quote_currency as \"quoteCurrency\",r.version,r.created_at as \"createdAt\",r.updated_at as \"updatedAt\" from cyber_private.service_requests r join cyber_private.service_catalogue s on s.service_key=r.service_key left join cyber_private.service_options o on o.id=r.service_option_id order by case when r.status in ('received','triaged','awaiting_customer','quoted','in_progress','ready_for_review') then 0 else 1 end,r.created_at asc limit 250");return reply(200,{data:q.rows});
   }
   if(route.id==="hybrid-cyber-operations-update"&&req.method==="PATCH"){
    const m=/^\/api\/admin\/hybrid-cyber\/requests\/([0-9a-f-]{36})$/.exec(req.pathname),b=bodyOf(req.body),allowed=new Set(["received","triaged","awaiting_customer","quoted","in_progress","ready_for_review","completed","cancelled"]);
    if(!m||!UUID.test(m[1]))return fail(404,"REQUEST_NOT_FOUND","The service request was not found.");
    if(!b||!Number.isSafeInteger(b.expectedVersion)||!allowed.has(b.status)||!(b.note===undefined||typeof b.note==="string")||(b.note||"").length>2000||!(b.outputStorageKey===undefined||b.outputStorageKey===null||typeof b.outputStorageKey==="string"&&b.outputStorageKey.length<=500&&b.outputStorageKey.startsWith("requests/"))||!(b.outputFileName===undefined||b.outputFileName===null||typeof b.outputFileName==="string"&&b.outputFileName.length<=180))return fail(400,"INVALID_UPDATE","Provide the next status, current version, note and valid deliverable details.");
    const c=await pool.connect();try{await c.query("begin");const current=await c.query("select r.status,r.version,r.payment_status,o.fulfilment_type from cyber_private.service_requests r join cyber_private.service_options o on o.id=r.service_option_id where r.id=$1 for update",[m[1]]);if(!current.rowCount){await c.query("rollback");return fail(404,"REQUEST_NOT_FOUND","The service request was not found.");}if(current.rows[0].version!==b.expectedVersion){await c.query("rollback");return fail(409,"STALE_REQUEST","The request changed. Reload the queue before updating.");}
     if(current.rows[0].fulfilment_type==="online_application"&&["in_progress","ready_for_review","completed"].includes(b.status)&&current.rows[0].payment_status==="awaiting_payment"){await c.query("rollback");return fail(409,"PAYMENT_REQUIRED","This service cannot be processed or released until its required payment is verified.");}
     const from=current.rows[0].status,transitions={received:["triaged","cancelled"],triaged:["awaiting_customer","quoted","in_progress","cancelled"],awaiting_customer:["triaged","quoted","cancelled"],quoted:["in_progress","cancelled"],in_progress:["awaiting_customer","ready_for_review","completed","cancelled"],ready_for_review:["in_progress","completed"],completed:[],cancelled:[]};if(!transitions[from]?.includes(b.status)){await c.query("rollback");return fail(409,"INVALID_STATUS_TRANSITION","That status change is not allowed.");}
     const amount=b.quotedAmount===undefined?null:Number(b.quotedAmount);if(b.status==="quoted"&&(!Number.isFinite(amount)||amount<0)){await c.query("rollback");return fail(400,"INVALID_QUOTE","A valid quote amount is required.");}
     const q=await c.query("update cyber_private.service_requests set status=$2,assigned_operator_id=coalesce($3,assigned_operator_id),quoted_amount=case when $4::numeric is null then quoted_amount else $4::numeric end,version=version+1,updated_at=now() where id=$1 and version=$5 returning id,reference,status,version,assigned_operator_id as \"assignedOperatorId\",quoted_amount as \"quotedAmount\",quote_currency as \"quoteCurrency\",updated_at as \"updatedAt\"",[m[1],b.status,clean(b.assignedOperatorId,128)||actor,b.quotedAmount===undefined?null:amount,b.expectedVersion]);
     if(b.outputStorageKey!==undefined||b.outputFileName!==undefined)await c.query("update cyber_private.service_requests set output_storage_key=coalesce($2,output_storage_key),output_file_name=coalesce($3,output_file_name) where id=$1",[m[1],b.outputStorageKey===null?null:clean(b.outputStorageKey,500),b.outputFileName===null?null:clean(b.outputFileName,180)]);
     await c.query("insert into cyber_private.service_request_events(request_id,actor_account_id,event_type,from_status,to_status,note) values($1,$2,'status_changed',$3,$4,$5)",[m[1],actor,from,b.status,clean(b.note,2000)]);await c.query("commit");return reply(200,{data:q.rows[0]});
    }catch(e){await c.query("rollback").catch(()=>{});throw e;}finally{c.release();}
   }
   if(route.id==="hybrid-cyber-admin-updates"){
    if(req.method==="GET"){const q=await pool.query("select id,title,body,category,status,starts_at as \"startsAt\",ends_at as \"endsAt\",created_at as \"createdAt\" from cyber_private.public_updates order by created_at desc limit 100");return reply(200,{data:q.rows});}
    const b=bodyOf(req.body),m=/^\/api\/admin\/hybrid-cyber\/updates(?:\/([0-9a-f-]{36}))?$/.exec(req.pathname);
    if(!m)return fail(404,"UPDATE_NOT_FOUND","Update not found.");
    if(req.method==="POST"||req.method==="PATCH"){
     if(!b||!text(b.title)||b.title.length>140||!text(b.body)||b.body.length>3000||!["announcement","offer","service_change","notice"].includes(b.category||"announcement")||!["draft","published","archived"].includes(b.status||"draft"))return fail(400,"INVALID_UPDATE","Enter a title, update text, category and publication status.");
     const values=[b.title.trim(),b.body.trim(),b.category||"announcement",b.status||"draft",b.startsAt||null,b.endsAt||null,actor];
     if(req.method==="POST"){const q=await pool.query("insert into cyber_private.public_updates(title,body,category,status,starts_at,ends_at,created_by) values($1,$2,$3,$4,$5,$6,$7) returning id,title,status",[...values]);return reply(201,{data:q.rows[0]});}
     if(!m[1]||!UUID.test(m[1]))return fail(404,"UPDATE_NOT_FOUND","Update not found.");const q=await pool.query("update cyber_private.public_updates set title=$2,body=$3,category=$4,status=$5,starts_at=$6,ends_at=$7,updated_at=now() where id=$1 returning id,title,status",[m[1],...values.slice(0,6)]);return q.rowCount?reply(200,{data:q.rows[0]}):fail(404,"UPDATE_NOT_FOUND","Update not found.");
    }
    if(req.method==="DELETE"){if(!m[1]||!UUID.test(m[1]))return fail(404,"UPDATE_NOT_FOUND","Update not found.");const q=await pool.query("delete from cyber_private.public_updates where id=$1 returning id",[m[1]]);return q.rowCount?reply(200,{data:{deleted:true}}):fail(404,"UPDATE_NOT_FOUND","Update not found.");}
   }
   if(route.id==="hybrid-cyber-admin-contacts"){
    if(req.method==="GET"){const q=await pool.query("select id,display_name as \"displayName\",role_title as \"roleTitle\",email,phone,whatsapp,is_primary as \"isPrimary\",active,sort_order as \"sortOrder\" from cyber_private.official_contacts order by active desc,is_primary desc,sort_order");return reply(200,{data:q.rows});}
    const b=bodyOf(req.body),m=/^\/api\/admin\/hybrid-cyber\/contacts(?:\/([0-9a-f-]{36}))?$/.exec(req.pathname);
    if(!m)return fail(404,"CONTACT_NOT_FOUND","Contact not found.");
    if(req.method==="POST"||req.method==="PATCH"){
     if(!b||!text(b.displayName)||b.displayName.length>120||!text(b.roleTitle)||b.roleTitle.length>120||![b.email,b.phone,b.whatsapp].some(text)||!(b.email===undefined||b.email===null||b.email===""||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email))||typeof (b.active??true)!=="boolean")return fail(400,"INVALID_CONTACT","Provide a name, role and at least one valid contact method.");
     const v=[b.displayName.trim(),b.roleTitle.trim(),clean(b.email,254),clean(b.phone,30),clean(b.whatsapp,30),b.isPrimary===true,b.active??true,Number.isInteger(b.sortOrder)?b.sortOrder:100,actor];
     if(req.method==="POST"){const q=await pool.query("insert into cyber_private.official_contacts(display_name,role_title,email,phone,whatsapp,is_primary,active,sort_order,updated_by) values($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id,display_name as \"displayName\"",[...v]);return reply(201,{data:q.rows[0]});}
     if(!m[1]||!UUID.test(m[1]))return fail(404,"CONTACT_NOT_FOUND","Contact not found.");const q=await pool.query("update cyber_private.official_contacts set display_name=$2,role_title=$3,email=$4,phone=$5,whatsapp=$6,is_primary=$7,active=$8,sort_order=$9,updated_by=$10,updated_at=now() where id=$1 returning id,display_name as \"displayName\"",[m[1],...v]);return q.rowCount?reply(200,{data:q.rows[0]}):fail(404,"CONTACT_NOT_FOUND","Contact not found.");
    }
    if(req.method==="DELETE"){if(!m[1]||!UUID.test(m[1]))return fail(404,"CONTACT_NOT_FOUND","Contact not found.");const q=await pool.query("update cyber_private.official_contacts set active=false,updated_by=$2,updated_at=now() where id=$1 returning id",[m[1],actor]);return q.rowCount?reply(200,{data:{deactivated:true}}):fail(404,"CONTACT_NOT_FOUND","Contact not found.");}
   }
   if(route.id==="hybrid-cyber-care-create"&&req.method==="POST"){
    const b=bodyOf(req.body);if(!b||!text(b.subject)||b.subject.length>160||!text(b.message)||b.message.length>4000||!["chat","call","email","web"].includes(b.channel||"web"))return fail(400,"INVALID_CASE","Provide a subject and message.");
    if(!actor&&(!text(b.customerName)||b.customerName.length>120||(!text(b.email)&&!text(b.phone))))return fail(400,"GUEST_CONTACT_REQUIRED","Please provide your name and an email address or phone number.");
    const guestToken=actor?null:randomBytes(32).toString("base64url");
    const q=await pool.query("insert into cyber_private.customer_care_cases(customer_account_id,guest_name,guest_email,guest_phone,guest_token_hash,guest_token_expires_at,channel,subject,message) values($1,$2,$3,$4,$5,case when $5::text is null then null else now()+interval '30 days' end,$6,$7,$8) returning id,reference,status,created_at as \"createdAt\"",[actor||null,actor?null:b.customerName.trim(),actor?null:clean(b.email,254),actor?null:clean(b.phone,30),guestToken?hash(guestToken):null,b.channel||"web",b.subject.trim(),b.message.trim()]);
    await pool.query("insert into cyber_private.customer_care_messages(case_id,author_type,author_account_id,message) values($1,'customer',$2,$3)",[q.rows[0].id,actor||null,b.message.trim()]);
    await pool.query("insert into cyber_private.customer_care_events(case_id,actor_account_id,event_type,note) values($1,$2,'case_created','Customer care enquiry received.')",[q.rows[0].id,actor||null]);return reply(201,{data:{...q.rows[0],guestTrackingToken:guestToken||undefined}});
   }
   if(route.id==="hybrid-cyber-care-thread"&&req.method==="POST"){
    const b=bodyOf(req.body);if(!b)return fail(400,"INVALID_THREAD_REQUEST","Provide a case reference and guest token, or sign in to view your case.");
    let q;if(actor&&text(b.caseId)&&UUID.test(b.caseId))q=await pool.query("select id,reference,status from cyber_private.customer_care_cases where id=$1 and customer_account_id=$2",[b.caseId,actor]);
    else if(actor&&text(b.reference))q=await pool.query("select id,reference,status from cyber_private.customer_care_cases where reference=$1 and customer_account_id=$2",[b.reference.trim().toUpperCase(),actor]);
    else if(text(b.reference)&&text(b.token))q=await pool.query("select id,reference,status from cyber_private.customer_care_cases where reference=$1 and guest_token_hash=$2 and guest_token_expires_at>now() and customer_account_id is null",[b.reference.trim().toUpperCase(),hash(b.token)]);
    else return fail(400,"THREAD_ACCESS_REQUIRED","A valid guest token or linked account is required.");
    if(!q.rowCount)return fail(404,"CASE_NOT_FOUND","Customer care case not found.");
    const messages=await pool.query("select id,author_type as \"authorType\",message,created_at as \"createdAt\" from cyber_private.customer_care_messages where case_id=$1 order by created_at asc limit 300",[q.rows[0].id]);
    return reply(200,{data:{case:q.rows[0],messages:messages.rows}});
   }
   if(route.id==="hybrid-cyber-care-message"&&req.method==="POST"){
    const b=bodyOf(req.body);if(!b||!text(b.message)||b.message.trim().length>4000)return fail(400,"INVALID_MESSAGE","Enter a message of up to 4,000 characters.");
    let q;if(actor&&text(b.caseId)&&UUID.test(b.caseId))q=await pool.query("select id from cyber_private.customer_care_cases where id=$1 and customer_account_id=$2 and status not in ('closed','resolved')",[b.caseId,actor]);
    else if(actor&&text(b.reference))q=await pool.query("select id from cyber_private.customer_care_cases where reference=$1 and customer_account_id=$2 and status not in ('closed','resolved')",[b.reference.trim().toUpperCase(),actor]);
    else if(text(b.reference)&&text(b.token))q=await pool.query("select id from cyber_private.customer_care_cases where reference=$1 and guest_token_hash=$2 and guest_token_expires_at>now() and customer_account_id is null and status not in ('closed','resolved')",[b.reference.trim().toUpperCase(),hash(b.token)]);
    else return fail(400,"THREAD_ACCESS_REQUIRED","A valid guest token or linked account is required.");
    if(!q.rowCount)return fail(404,"CASE_NOT_FOUND","Open customer care case not found.");
    const saved=await pool.query("insert into cyber_private.customer_care_messages(case_id,author_type,author_account_id,message) values($1,'customer',$2,$3) returning id,author_type as \"authorType\",message,created_at as \"createdAt\"",[q.rows[0].id,actor||null,b.message.trim()]);
    await pool.query("update cyber_private.customer_care_cases set status='open',version=version+1,updated_at=now() where id=$1",[q.rows[0].id]);
    return reply(201,{data:saved.rows[0]});
   }
   if(route.id==="hybrid-cyber-care-admin-thread"&&req.method==="GET"){
    const m=/^\/api\/admin\/hybrid-cyber\/customer-care-cases\/([0-9a-f-]{36})\/messages$/.exec(req.pathname);if(!m||!UUID.test(m[1]))return fail(404,"CASE_NOT_FOUND","Customer care case not found.");
    const q=await pool.query("select id,reference,status from cyber_private.customer_care_cases where id=$1",[m[1]]);if(!q.rowCount)return fail(404,"CASE_NOT_FOUND","Customer care case not found.");
    const messages=await pool.query("select id,author_type as \"authorType\",author_account_id as \"authorAccountId\",message,created_at as \"createdAt\" from cyber_private.customer_care_messages where case_id=$1 order by created_at asc limit 300",[m[1]]);
    return reply(200,{data:{case:q.rows[0],messages:messages.rows}});
   }
   if(route.id==="hybrid-cyber-care-admin-message"&&req.method==="POST"){
    const m=/^\/api\/admin\/hybrid-cyber\/customer-care-cases\/([0-9a-f-]{36})\/messages$/.exec(req.pathname),b=bodyOf(req.body);if(!m||!UUID.test(m[1]))return fail(404,"CASE_NOT_FOUND","Customer care case not found.");
    if(!b||!text(b.message)||b.message.trim().length>4000)return fail(400,"INVALID_MESSAGE","Enter a message of up to 4,000 characters.");
    const q=await pool.query("select id from cyber_private.customer_care_cases where id=$1 and status<>'closed'",[m[1]]);if(!q.rowCount)return fail(404,"CASE_NOT_FOUND","Open customer care case not found.");
    const saved=await pool.query("insert into cyber_private.customer_care_messages(case_id,author_type,author_account_id,message) values($1,'staff',$2,$3) returning id,author_type as \"authorType\",author_account_id as \"authorAccountId\",message,created_at as \"createdAt\"",[m[1],actor,b.message.trim()]);
    await pool.query("update cyber_private.customer_care_cases set status='assigned',version=version+1,updated_at=now() where id=$1",[m[1]]);
    await pool.query("insert into cyber_private.customer_care_events(case_id,actor_account_id,event_type,note) values($1,$2,'staff_reply','Staff replied to customer care conversation.')",[m[1],actor]);
    return reply(201,{data:saved.rows[0]});
   }
   if(route.id==="hybrid-cyber-care-queue"&&req.method==="GET"){
    const q=await pool.query("select id,reference,customer_account_id as \"customerAccountId\",guest_name as \"guestName\",guest_email as \"guestEmail\",guest_phone as \"guestPhone\",channel,subject,message,status,assigned_to as \"assignedTo\",internal_note as \"internalNote\",version,created_at as \"createdAt\",updated_at as \"updatedAt\" from cyber_private.customer_care_cases order by case when status in ('open','assigned','waiting_customer') then 0 else 1 end,created_at asc limit 300");return reply(200,{data:q.rows});
   }
   if(route.id==="hybrid-cyber-care-update"&&req.method==="PATCH"){
    const m=/^\/api\/admin\/hybrid-cyber\/customer-care\/([0-9a-f-]{36})$/.exec(req.pathname),b=bodyOf(req.body);if(!m||!UUID.test(m[1]))return fail(404,"CASE_NOT_FOUND","Customer care case not found.");
    if(!b||!Number.isInteger(b.expectedVersion)||!["open","assigned","waiting_customer","resolved","closed"].includes(b.status)||!(b.internalNote===undefined||typeof b.internalNote==="string"))return fail(400,"INVALID_CASE_UPDATE","Provide a valid status and version.");
    const q=await pool.query("update cyber_private.customer_care_cases set status=$2,assigned_to=$3,internal_note=$4,version=version+1,updated_at=now() where id=$1 and version=$5 returning id,reference,status,version,updated_at as \"updatedAt\"",[m[1],b.status,clean(b.assignedTo,128),clean(b.internalNote,2000),b.expectedVersion]);
    if(!q.rowCount)return fail(409,"STALE_CASE","Case changed or no longer exists. Refresh the queue.");await pool.query("insert into cyber_private.customer_care_events(case_id,actor_account_id,event_type,note) values($1,$2,'case_updated',$3)",[m[1],actor,clean(b.internalNote,2000)||("Status changed to "+b.status)]);return reply(200,{data:q.rows[0]});
   }
   return fail(404,"ROUTE_NOT_FOUND","The requested Hybrid Cyber route was not found.");
  }catch(error){return fail(503,"HYBRID_CYBER_UNAVAILABLE","Hybrid Cyber services are temporarily unavailable.");}
 };
}
