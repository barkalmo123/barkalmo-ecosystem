const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:HEADERS});
const fail=(status,code,message)=>reply(status,{error:{code,message}});
const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const text=v=>typeof v==="string"&&v.trim().length>0;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function bodyOf(bytes){if(!(bytes instanceof Uint8Array))return null;try{const v=JSON.parse(new TextDecoder().decode(bytes));return object(v)?v:null;}catch{return null;}}
export function createHybridCyberDispatch({pool,resolveAccess}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function")throw new TypeError("Hybrid Cyber requires a transaction-capable database pool.");
 if(typeof resolveAccess!=="function")throw new TypeError("Hybrid Cyber requires the trusted access resolver.");
 return async function dispatch(route,req){
  const actor=req.identity?.subject;
  try{
   if(route.id==="hybrid-cyber-operations-queue"||route.id==="hybrid-cyber-operations-update"){
    if(!text(actor))return fail(401,"AUTH_REQUIRED","A verified operator account is required.");
    const access=await resolveAccess({accountId:actor});
    const capabilities=Array.isArray(access?.capabilities)?access.capabilities:[];
    if(!capabilities.includes("cyber:operations:use")&&!capabilities.includes("admin:cyber:manage"))return fail(403,"FORBIDDEN","Cyber operations permission is required.");
   }
   if(route.id==="hybrid-cyber-admin-catalogue"&&req.method==="GET"){
    const q=await pool.query("select s.service_key as id,s.name,s.description,s.delivery_modes as modes,s.estimated_turnaround as turnaround,s.active,s.sort_order,p.pricing_mode as \"pricingMode\",p.amount as \"priceAmount\",p.currency,p.billing_unit as \"billingUnit\",p.version as \"pricingVersion\" from cyber_private.service_catalogue s left join billing_private.service_pricing p on p.service_key='cyber.'||s.service_key order by s.sort_order,s.name");
    return reply(200,{data:q.rows});
   }
   if(route.id==="hybrid-cyber-admin-catalogue-update"&&req.method==="PATCH"){
    const match=new RegExp("^/api/admin/hybrid-cyber/services/([a-z][a-z0-9-]{2,60})$").exec(req.pathname);
    if(!match)return fail(404,"SERVICE_NOT_FOUND","The service was not found.");
    const b=bodyOf(req.body);
    if(!b||!text(b.name)||b.name.trim().length<2||b.name.trim().length>120||!(b.description===undefined||typeof b.description==="string")||(b.description||"").length>1200||!Array.isArray(b.modes)||!b.modes.length||b.modes.some(x=>!["remote","onsite"].includes(x))||new Set(b.modes).size!==b.modes.length||typeof b.active!=="boolean"||!["unset","free","fixed","quote_required","usage_based","rule_based"].includes(b.pricingMode)||! /^[A-Z]{3}$/.test(b.currency||"KES")||!(b.turnaround===undefined||typeof b.turnaround==="string")||(b.turnaround||"").length>120)return fail(400,"INVALID_SERVICE","Check the service details, delivery modes, currency and pricing mode.");
    const amount=b.pricingMode==="fixed"?Number(b.priceAmount):null;
    if(b.pricingMode==="fixed"&&(!Number.isFinite(amount)||amount<0))return fail(400,"INVALID_PRICE","A fixed price must be a non-negative amount.");
    const client=await pool.connect();
    try{
     await client.query("begin");
     const current=await client.query("select service_key from cyber_private.service_catalogue where service_key=$1 for update",[match[1]]);
     if(!current.rowCount){await client.query("rollback");return fail(404,"SERVICE_NOT_FOUND","The service was not found.");}
     await client.query("update cyber_private.service_catalogue set name=$2,description=$3,delivery_modes=$4,estimated_turnaround=$5,active=$6,updated_at=now() where service_key=$1",[match[1],b.name.trim(),(b.description||"").trim(),b.modes,b.turnaround?.trim()||"To be confirmed",b.active]);
     await client.query("insert into billing_private.service_pricing(service_key,product_area,service_name,description,pricing_mode,amount,currency,billing_unit,active,updated_by_account_id) values($1,'cyber',$2,$3,$4,$5,$6,$7,true,$8) on conflict(service_key) do update set service_name=excluded.service_name,description=excluded.description,pricing_mode=excluded.pricing_mode,amount=excluded.amount,currency=excluded.currency,billing_unit=excluded.billing_unit,active=true,version=billing_private.service_pricing.version+1,updated_by_account_id=excluded.updated_by_account_id,updated_at=now()",["cyber."+match[1],b.name.trim(),(b.description||"").trim(),b.pricingMode,amount,b.currency,b.billingUnit?.trim()||null,actor]);
     await client.query("commit");
     return reply(200,{data:{id:match[1],updated:true}});
    }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
   }
   if(route.id==="hybrid-cyber-public-catalogue"&&req.method==="GET"){
    const q=await pool.query("select s.service_key as id,s.name,s.description,s.delivery_modes as modes,s.estimated_turnaround as turnaround,p.pricing_mode as \"pricingMode\",p.amount as \"priceAmount\",p.currency,p.billing_unit as \"billingUnit\" from cyber_private.service_catalogue s left join billing_private.service_pricing p on p.service_key='cyber.'||s.service_key where s.active=true order by s.sort_order,s.name");
    return reply(200,{data:q.rows});
   }
   if(route.id==="hybrid-cyber-customer-create"&&req.method==="POST"){
    if(!text(actor))return fail(401,"AUTH_REQUIRED","Sign in to submit a service request.");
    const b=bodyOf(req.body);
    if(!b||!text(b.serviceId)||!["remote","onsite"].includes(b.deliveryMode)||!text(b.summary)||b.summary.trim().length<8||b.summary.length>180||!(b.details===undefined||typeof b.details==="string")||(b.details||"").length>5000||!["ecosystem","phone","email"].includes(b.preferredContact||"ecosystem"))return fail(400,"INVALID_REQUEST","Select a service and delivery mode, and provide a short description.");
    const service=await pool.query("select s.service_key,s.delivery_modes,p.pricing_mode,p.amount,p.currency from cyber_private.service_catalogue s left join billing_private.service_pricing p on p.service_key='cyber.'||s.service_key where s.service_key=$1 and s.active=true",[b.serviceId]);
    if(!service.rowCount||!service.rows[0].delivery_modes.includes(b.deliveryMode))return fail(400,"SERVICE_UNAVAILABLE","That service or delivery mode is not currently available.");
    if(!service.rows[0].pricing_mode||service.rows[0].pricing_mode==="unset")return fail(409,"PRICING_NOT_CONFIGURED","The administrator must configure this service price or mark it free before requests can proceed.");
    const client=await pool.connect();
    try{
     await client.query("begin");
     const q=await client.query("insert into cyber_private.service_requests(customer_account_id,service_key,delivery_mode,contact_phone,preferred_contact,preferred_time,summary,details) values($1,$2,$3,$4,$5,$6,$7,$8) returning id,reference,service_key as \"serviceId\",delivery_mode as \"deliveryMode\",status,version,created_at as \"createdAt\"",[actor,b.serviceId,b.deliveryMode,text(b.contactPhone)?b.contactPhone.trim().slice(0,30):null,b.preferredContact||"ecosystem",text(b.preferredTime)?b.preferredTime.trim().slice(0,120):null,b.summary.trim(),text(b.details)?b.details.trim():""]);
     await client.query("insert into cyber_private.service_request_events(request_id,actor_account_id,event_type,to_status,note) values($1,$2,'request_created','received','Customer submitted a service request.')",[q.rows[0].id,actor]);
     await client.query("commit");return reply(201,{data:q.rows[0]});
    }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
   }
   if(route.id==="hybrid-cyber-customer-list"&&req.method==="GET"){
    if(!text(actor))return fail(401,"AUTH_REQUIRED","Sign in to view your requests.");
    const q=await pool.query("select r.id,r.reference,r.service_key as \"serviceId\",s.name as \"serviceName\",r.delivery_mode as \"deliveryMode\",r.summary,r.status,r.version,r.created_at as \"createdAt\",r.updated_at as \"updatedAt\" from cyber_private.service_requests r join cyber_private.service_catalogue s on s.service_key=r.service_key where r.customer_account_id=$1 order by r.created_at desc limit 100",[actor]);
    return reply(200,{data:q.rows});
   }
   if(route.id==="hybrid-cyber-operations-queue"&&req.method==="GET"){
    const q=await pool.query("select r.id,r.reference,r.customer_account_id as \"customerAccountId\",r.service_key as \"serviceId\",s.name as \"serviceName\",r.delivery_mode as \"deliveryMode\",r.contact_phone as \"contactPhone\",r.preferred_contact as \"preferredContact\",r.summary,r.details,r.status,r.assigned_operator_id as \"assignedOperatorId\",r.quoted_amount as \"quotedAmount\",r.quote_currency as \"quoteCurrency\",r.version,r.created_at as \"createdAt\",r.updated_at as \"updatedAt\" from cyber_private.service_requests r join cyber_private.service_catalogue s on s.service_key=r.service_key order by case when r.status in ('received','triaged','awaiting_customer','quoted','in_progress','ready_for_review') then 0 else 1 end,r.created_at asc limit 250");
    return reply(200,{data:q.rows});
   }
   if(route.id==="hybrid-cyber-operations-update"&&req.method==="PATCH"){
    const match=new RegExp("^/api/admin/hybrid-cyber/requests/([0-9a-f-]{36})$").exec(req.pathname);
    if(!match||!UUID.test(match[1]))return fail(404,"REQUEST_NOT_FOUND","The service request was not found.");
    const b=bodyOf(req.body),allowed=new Set(["received","triaged","awaiting_customer","quoted","in_progress","ready_for_review","completed","cancelled"]);
    if(!b||!Number.isSafeInteger(b.expectedVersion)||!allowed.has(b.status)||!(b.note===undefined||typeof b.note==="string")||(b.note||"").length>2000)return fail(400,"INVALID_UPDATE","Provide the next status, current version and an optional note.");
    const client=await pool.connect();
    try{
     await client.query("begin");
     const current=await client.query("select status,version from cyber_private.service_requests where id=$1 for update",[match[1]]);
     if(!current.rowCount){await client.query("rollback");return fail(404,"REQUEST_NOT_FOUND","The service request was not found.");}
     if(current.rows[0].version!==b.expectedVersion){await client.query("rollback");return fail(409,"STALE_REQUEST","The request changed. Reload the queue before updating.");}
     const from=current.rows[0].status,transitions={received:["triaged","cancelled"],triaged:["awaiting_customer","quoted","in_progress","cancelled"],awaiting_customer:["triaged","quoted","cancelled"],quoted:["in_progress","cancelled"],in_progress:["awaiting_customer","ready_for_review","completed","cancelled"],ready_for_review:["in_progress","completed"],completed:[],cancelled:[]};
     if(!transitions[from]?.includes(b.status)){await client.query("rollback");return fail(409,"INVALID_STATUS_TRANSITION","That status change is not allowed.");}
     const amount=b.quotedAmount===undefined?null:Number(b.quotedAmount);
     if(b.status==="quoted"&&(!Number.isFinite(amount)||amount<0)){await client.query("rollback");return fail(400,"INVALID_QUOTE","A valid non-negative quote amount is required.");}
     const q=await client.query("update cyber_private.service_requests set status=$2,assigned_operator_id=coalesce($3,assigned_operator_id),quoted_amount=case when $4::numeric is null then quoted_amount else $4::numeric end,version=version+1,updated_at=now() where id=$1 and version=$5 returning id,reference,status,version,assigned_operator_id as \"assignedOperatorId\",quoted_amount as \"quotedAmount\",quote_currency as \"quoteCurrency\",updated_at as \"updatedAt\"",[match[1],b.status,text(b.assignedOperatorId)?b.assignedOperatorId.trim().slice(0,128):actor,b.quotedAmount===undefined?null:amount,b.expectedVersion]);
     await client.query("insert into cyber_private.service_request_events(request_id,actor_account_id,event_type,from_status,to_status,note) values($1,$2,'status_changed',$3,$4,$5)",[match[1],actor,from,b.status,text(b.note)?b.note.trim():null]);
     await client.query("commit");return reply(200,{data:q.rows[0]});
    }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
   }
   return fail(404,"ROUTE_NOT_FOUND","The requested Hybrid Cyber route was not found.");
  }catch{return fail(503,"HYBRID_CYBER_UNAVAILABLE","Hybrid Cyber services are temporarily unavailable.");}
 };
}
