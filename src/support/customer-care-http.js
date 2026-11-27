import {randomBytes,createHash} from "node:crypto";
const headers={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,data)=>new Response(JSON.stringify(data),{status,headers});
const fail=(status,code,message)=>reply(status,{error:{code,message}});
const hash=v=>createHash("sha256").update(v).digest("hex");
const text=v=>typeof v==="string"&&v.trim().length>0;
const object=v=>v&&typeof v==="object"&&!Array.isArray(v);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function bodyOf(bytes){if(!(bytes instanceof Uint8Array))return null;try{const v=JSON.parse(new TextDecoder().decode(bytes));return object(v)?v:null}catch{return null}}
const clean=(v,n)=>text(v)?v.trim().slice(0,n):null;
export function createCustomerCareDispatch({pool,resolveAccess}={}){
 if(!pool||typeof pool.query!=="function"||typeof resolveAccess!=="function")throw new TypeError("Customer Care requires a database pool and trusted access resolver.");
 return async function dispatch(route,req){
  const actor=req.identity?.subject;
  try{
   if(route.id==="customer-care-public-settings"&&req.method==="GET"){
    const q=await pool.query("select support_email as \"email\",support_phone as \"phone\",support_whatsapp as \"whatsapp\" from support_private.settings where singleton=true");
    return reply(200,{data:q.rows[0]||{email:"cyber@barkalmo.co.ke",phone:null,whatsapp:null}});
   }
   if(route.id==="customer-care-admin-settings"&&req.method==="GET"){
    const q=await pool.query("select support_email as \"email\",support_phone as \"phone\",support_whatsapp as \"whatsapp\",updated_at as \"updatedAt\" from support_private.settings where singleton=true");
    return reply(200,{data:q.rows[0]||{email:"cyber@barkalmo.co.ke",phone:null,whatsapp:null}});
   }
   if(route.id==="customer-care-admin-settings"&&req.method==="PUT"){
    const b=bodyOf(req.body);if(!b||!text(b.email)||b.email.trim().length>254||!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(b.email.trim()))return fail(400,"INVALID_CONTACT","Provide a valid support email address.");
    const q=await pool.query("insert into support_private.settings(singleton,support_email,support_phone,support_whatsapp,updated_by,updated_at) values(true,$1,$2,$3,$4,now()) on conflict(singleton) do update set support_email=excluded.support_email,support_phone=excluded.support_phone,support_whatsapp=excluded.support_whatsapp,updated_by=excluded.updated_by,updated_at=now() returning support_email as \"email\",support_phone as \"phone\",support_whatsapp as \"whatsapp\",updated_at as \"updatedAt\"",[b.email.trim(),clean(b.phone,30),clean(b.whatsapp,30),actor]);
    return reply(200,{data:q.rows[0]});
   }
   if(route.id==="customer-care-case-create"&&req.method==="POST"){
    const b=bodyOf(req.body);if(!b||!text(b.subject)||!text(b.message)||b.subject.trim().length>160||b.message.trim().length>4000)return fail(400,"INVALID_CASE","Provide a subject and message.");
    if(!actor&&(!text(b.customerName)||b.customerName.trim().length>120||(!text(b.email)&&!text(b.phone))))return fail(400,"CONTACT_REQUIRED","Guests must provide a name and an email address or phone number.");
    if(actor&&!uuid.test(actor))return fail(401,"INVALID_ACCOUNT","Your account session could not be verified.");
    const token=actor?null:randomBytes(32).toString("base64url");
    const moduleKey=(clean(b.moduleKey,64)||"general").toLowerCase();
    if(!/^[a-z0-9][a-z0-9._-]*$/.test(moduleKey))return fail(400,"INVALID_MODULE","The service area is invalid.");
    const q=await pool.query("insert into support_private.cases(customer_account_id,guest_name,guest_email,guest_phone,guest_token_hash,guest_token_expires_at,module_key,category,channel,subject,initial_message) values($1,$2,$3,$4,$5,case when $5::text is null then null else now()+interval '30 days' end,$6,$7,$8,$9,$10) returning id,reference,status,module_key as \"moduleKey\",created_at as \"createdAt\"",[actor||null,actor?null:clean(b.customerName,120),actor?null:clean(b.email,254),actor?null:clean(b.phone,30),token?hash(token):null,moduleKey,clean(b.category,64)||"general",clean(b.channel,32)||"web",b.subject.trim(),b.message.trim()]);
    await pool.query("insert into support_private.messages(case_id,author_type,author_account_id,message) values($1,'customer',$2,$3)",[q.rows[0].id,actor||null,b.message.trim()]);
    return reply(201,{data:{...q.rows[0],guestTrackingToken:token||undefined}});
   }
   if(route.id==="customer-care-conversation-access"&&req.method==="POST"){
    const b=bodyOf(req.body);if(!b)return fail(400,"INVALID_REQUEST","Provide your case reference and access details.");
    let q;if(actor&&text(b.reference))q=await pool.query("select id,reference,status,module_key as \"moduleKey\" from support_private.cases where reference=$1 and customer_account_id=$2",[b.reference.trim().toUpperCase(),actor]);
    else if(text(b.reference)&&text(b.token))q=await pool.query("select id,reference,status,module_key as \"moduleKey\" from support_private.cases where reference=$1 and guest_token_hash=$2 and guest_token_expires_at>now() and customer_account_id is null",[b.reference.trim().toUpperCase(),hash(b.token)]);
    else return fail(400,"ACCESS_REQUIRED","Sign in or provide your guest tracking token.");
    if(!q.rowCount)return fail(404,"CASE_NOT_FOUND","We could not find that support case.");
    const messages=await pool.query("select author_type as \"authorType\",message,created_at as \"createdAt\" from support_private.messages where case_id=$1 order by created_at asc limit 300",[q.rows[0].id]);
    return reply(200,{data:{case:q.rows[0],messages:messages.rows}});
   }
   if(route.id==="customer-care-conversation-reply"&&req.method==="POST"){
    const b=bodyOf(req.body);if(!b||!text(b.message)||b.message.trim().length>4000)return fail(400,"INVALID_MESSAGE","Enter a message of up to 4,000 characters.");
    let q;if(actor&&text(b.reference))q=await pool.query("select id from support_private.cases where reference=$1 and customer_account_id=$2 and status not in ('closed','resolved')",[b.reference.trim().toUpperCase(),actor]);
    else if(text(b.reference)&&text(b.token))q=await pool.query("select id from support_private.cases where reference=$1 and guest_token_hash=$2 and guest_token_expires_at>now() and customer_account_id is null and status not in ('closed','resolved')",[b.reference.trim().toUpperCase(),hash(b.token)]);
    else return fail(400,"ACCESS_REQUIRED","Sign in or provide your guest tracking token.");
    if(!q.rowCount)return fail(404,"CASE_NOT_FOUND","Open support case not found.");
    const saved=await pool.query("insert into support_private.messages(case_id,author_type,author_account_id,message) values($1,'customer',$2,$3) returning author_type as \"authorType\",message,created_at as \"createdAt\"",[q.rows[0].id,actor||null,b.message.trim()]);
    await pool.query("update support_private.cases set status='open',version=version+1,updated_at=now() where id=$1",[q.rows[0].id]);
    return reply(201,{data:saved.rows[0]});
   }
   if(route.id==="customer-care-admin-cases"&&req.method==="GET"){
    const filter=clean(new URLSearchParams(req.search||"").get("module"),64);
    const q=await pool.query("select id,reference,customer_account_id as \"customerAccountId\",guest_name as \"guestName\",guest_email as \"guestEmail\",guest_phone as \"guestPhone\",module_key as \"moduleKey\",category,channel,subject,initial_message as message,status,assigned_to as \"assignedTo\",internal_note as \"internalNote\",version,created_at as \"createdAt\" from support_private.cases where ($1::text is null or module_key=$1) order by created_at desc limit 300",[filter]);
    return reply(200,{data:q.rows});
   }
   if(route.id==="customer-care-admin-cases"&&req.method==="PATCH"){
    const b=bodyOf(req.body);if(!b||!uuid.test(b.id)||!Number.isInteger(b.expectedVersion)||!["open","assigned","waiting_customer","resolved","closed"].includes(b.status))return fail(400,"INVALID_UPDATE","Provide a case, version and valid status.");
    const q=await pool.query("update support_private.cases set status=$3,assigned_to=$4,internal_note=$5,version=version+1,updated_at=now() where id=$1 and version=$2 returning id,reference,status,version",[b.id,b.expectedVersion,b.status,text(b.assignedTo)&&uuid.test(b.assignedTo)?b.assignedTo:null,clean(b.internalNote,2000)]);
    if(!q.rowCount)return fail(409,"CASE_CHANGED","The case changed or no longer exists. Refresh the queue.");
    return reply(200,{data:q.rows[0]});
   }
   if(route.id==="customer-care-admin-conversation"){
    const match=/^\/api\/admin\/customer-care\/conversations\/([0-9a-f-]{36})$/.exec(req.pathname||"");
    if(!match||!uuid.test(match[1]))return fail(404,"CASE_NOT_FOUND","Support case not found.");
    if(req.method==="GET"){
     const q=await pool.query("select author_type as \"authorType\",author_account_id as \"authorAccountId\",message,created_at as \"createdAt\" from support_private.messages where case_id=$1 order by created_at asc limit 300",[match[1]]);
     return reply(200,{data:q.rows});
    }
    if(req.method==="POST"){
     const b=bodyOf(req.body);if(!b||!text(b.message)||b.message.trim().length>4000)return fail(400,"INVALID_MESSAGE","Enter a message of up to 4,000 characters.");
     const q=await pool.query("select id from support_private.cases where id=$1 and status<>'closed'",[match[1]]);if(!q.rowCount)return fail(404,"CASE_NOT_FOUND","Open support case not found.");
     const saved=await pool.query("insert into support_private.messages(case_id,author_type,author_account_id,message) values($1,'staff',$2,$3) returning author_type as \"authorType\",author_account_id as \"authorAccountId\",message,created_at as \"createdAt\"",[match[1],actor,b.message.trim()]);
     await pool.query("update support_private.cases set status='waiting_customer',version=version+1,updated_at=now() where id=$1",[match[1]]);
     return reply(201,{data:saved.rows[0]});
    }
   }
   return fail(405,"METHOD_NOT_ALLOWED","This Customer Care operation is not available.");
  }catch(error){return fail(500,"CUSTOMER_CARE_ERROR","Customer Care could not complete this request.");}
 };
}
