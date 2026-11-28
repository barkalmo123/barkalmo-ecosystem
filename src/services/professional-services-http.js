const HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const reply=(status,payload)=>new Response(JSON.stringify(payload),{status,headers:HEADERS});
const fail=(status,code,message)=>reply(status,{error:{code,message}});
const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const text=v=>typeof v==="string"&&v.trim().length>0;
function bodyOf(bytes){if(!(bytes instanceof Uint8Array))return null;try{const v=JSON.parse(new TextDecoder().decode(bytes));return object(v)?v:null;}catch{return null;}}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function createProfessionalServicesDispatch({pool,resolveAccess}={}){
 if(!pool||typeof pool.query!=="function"||typeof pool.connect!=="function"||typeof resolveAccess!=="function")throw new TypeError("Professional Services requires a database pool and trusted access resolver.");
 return async function dispatch(route,req){
  const actor=req.identity?.subject;
  try{
   if(route.id==="professional-services-operations-queue"||route.id==="professional-services-operations-update"||route.id==="professional-services-catalogue-admin"){
    if(!text(actor))return fail(401,"AUTH_REQUIRED","A verified operator account is required.");
    const access=await resolveAccess({accountId:actor}),caps=Array.isArray(access?.capabilities)?access.capabilities:[];
    if(!caps.includes("admin:products:manage"))return fail(403,"FORBIDDEN","Professional Services management permission is required.");
   }
   if(route.id==="professional-services-catalogue-admin"&&req.method==="GET"){
    const q=await pool.query("select service_key as id,name,category,description,delivery_modes as modes,estimated_turnaround as turnaround,active,sort_order as \"sortOrder\",updated_at as \"updatedAt\" from professional_services_private.service_catalogue order by sort_order,name");
    return reply(200,{data:q.rows});
   }
   if(route.id==="professional-services-catalogue-admin"&&req.method==="PATCH"){
    const match=/^\\/api\\/admin\\/professional-services\\/catalogue\\/([a-z][a-z0-9-]{2,60})$/.exec(req.pathname||"");
    const b=bodyOf(req.body);
    if(!match||!b||typeof b.expectedActive!=="boolean"||typeof b.active!=="boolean"||b.active===b.expectedActive||!text(b.reason)||b.reason.trim().length<12||b.reason.length>1000)return fail(400,"INVALID_CATALOGUE_CHANGE","Provide the service key, expected state, new state and a reason of at least 12 characters.");
    const client=await pool.connect();
    try{
     await client.query("begin");
     const current=await client.query("select active from professional_services_private.service_catalogue where service_key=$1 for update",[match[1]]);
     if(!current.rowCount){await client.query("rollback");return fail(404,"SERVICE_NOT_FOUND","The service catalogue entry was not found.");}
     if(current.rows[0].active!==b.expectedActive){await client.query("rollback");return fail(409,"STALE_SERVICE_STATE","The service changed. Refresh the catalogue before trying again.");}
     const updated=await client.query("update professional_services_private.service_catalogue set active=$2,updated_at=now() where service_key=$1 and active=$3 returning service_key as id,name,active,updated_at as \"updatedAt\"",[match[1],b.active,b.expectedActive]);
     await client.query("insert into professional_services_private.service_catalogue_events(service_key,actor_account_id,event_type,previous_active,next_active,reason) values($1,$2,$3,$4,$5,$6)",[match[1],actor,b.active?"service_enabled":"service_disabled",b.expectedActive,b.active,b.reason.trim()]);
     await client.query("commit");return reply(200,{data:updated.rows[0]});
    }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
   }
   if(route.id==="professional-services-public-catalogue"&&req.method==="GET"){
    const q=await pool.query("select s.service_key as id,s.name,s.category,s.description,s.delivery_modes as modes,s.estimated_turnaround as turnaround,p.pricing_mode as \"pricingMode\",p.amount as \"priceAmount\",p.currency,p.billing_unit as \"billingUnit\" from professional_services_private.service_catalogue s left join billing_private.service_pricing p on p.service_key='professional.'||s.service_key where s.active=true order by s.sort_order,s.name");
    return reply(200,{data:q.rows});
   }
   if(route.id==="professional-services-customer-create"&&req.method==="POST"){
    if(!text(actor))return fail(401,"AUTH_REQUIRED","Sign in to submit a service request.");
    const b=bodyOf(req.body);
    if(!b||!text(b.serviceId)||!text(b.title)||b.title.trim().length<5||b.title.length>140||!text(b.brief)||b.brief.trim().length<20||b.brief.length>1200||!(b.scopeDetails===undefined||typeof b.scopeDetails==="string")||(b.scopeDetails||"").length>6000||!["remote","onsite"].includes(b.deliveryMode)||!(b.budgetBand===undefined||b.budgetBand===null||["under-5k","5k-15k","15k-50k","50k-150k","150k-plus","discuss"].includes(b.budgetBand)))return fail(400,"INVALID_REQUEST","Complete the service, title, project brief and delivery mode.");
    if(b.preferredDeadline!==undefined&&b.preferredDeadline!==null&&!/^20\d{2}-\d{2}-\d{2}$/.test(b.preferredDeadline))return fail(400,"INVALID_DEADLINE","Preferred deadline must use YYYY-MM-DD.");
    const svc=await pool.query("select s.service_key,s.delivery_modes,p.pricing_mode,p.amount,p.currency from professional_services_private.service_catalogue s left join billing_private.service_pricing p on p.service_key='professional.'||s.service_key where s.service_key=$1 and s.active=true",[b.serviceId]);
    if(!svc.rowCount||!svc.rows[0].delivery_modes.includes(b.deliveryMode))return fail(400,"SERVICE_UNAVAILABLE","That service or delivery mode is unavailable.");
    const cyberRequest=b.serviceId==="cybersecurity";
    const authorizationReference=text(b.authorizationReference)?b.authorizationReference.trim():null;
    if(cyberRequest&&(b.authorizationConfirmed!==true||!authorizationReference||authorizationReference.length<4||authorizationReference.length>180))return fail(400,"WRITTEN_AUTHORIZATION_REQUIRED","Cybersecurity work requires confirmed written authorization and a valid authorization reference.");
    const client=await pool.connect();
    try{
     await client.query("begin");
     const q=await client.query(`insert into professional_services_private.service_requests(customer_account_id,service_key,title,brief,scope_details,delivery_mode,preferred_deadline,budget_band,contact_phone,authorization_confirmed_at,authorization_reference) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id,reference,service_key as "serviceId",title,brief,delivery_mode as "deliveryMode",status,version,created_at as "createdAt"`,[actor,b.serviceId,b.title.trim(),b.brief.trim(),text(b.scopeDetails)?b.scopeDetails.trim():"",b.deliveryMode,b.preferredDeadline||null,b.budgetBand||null,text(b.contactPhone)?b.contactPhone.trim().slice(0,30):null,cyberRequest?new Date().toISOString():null,cyberRequest?authorizationReference:null]);
     await client.query("insert into professional_services_private.service_request_events(request_id,actor_account_id,event_type,to_status,note) values($1,$2,'request_created','received','Customer submitted a professional service request.')",[q.rows[0].id,actor]);
     await client.query("commit");return reply(201,{data:q.rows[0]});
    }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
   }
   if(route.id==="professional-services-customer-list"&&req.method==="GET"){
    if(!text(actor))return fail(401,"AUTH_REQUIRED","Sign in to view your service requests.");
    const q=await pool.query(`select r.id,r.reference,r.service_key as "serviceId",s.name as "serviceName",r.title,r.brief,r.delivery_mode as "deliveryMode",r.status,r.quoted_amount as "quotedAmount",r.quote_currency as "quoteCurrency",r.version,r.created_at as "createdAt",r.updated_at as "updatedAt" from professional_services_private.service_requests r join professional_services_private.service_catalogue s on s.service_key=r.service_key where r.customer_account_id=$1 order by r.created_at desc limit 100`,[actor]);
    return reply(200,{data:q.rows});
   }
   if(route.id==="professional-services-operations-queue"&&req.method==="GET"){
    const q=await pool.query(`select r.id,r.reference,r.customer_account_id as "customerAccountId",r.service_key as "serviceId",s.name as "serviceName",r.title,r.brief,r.scope_details as "scopeDetails",r.delivery_mode as "deliveryMode",r.preferred_deadline as "preferredDeadline",r.budget_band as "budgetBand",r.contact_phone as "contactPhone",r.status,r.assigned_operator_id as "assignedOperatorId",r.quoted_amount as "quotedAmount",r.quote_currency as "quoteCurrency",r.version,r.created_at as "createdAt" from professional_services_private.service_requests r join professional_services_private.service_catalogue s on s.service_key=r.service_key order by case when r.status in ('received','reviewing','awaiting_client','proposal_sent','approved','in_progress','review') then 0 else 1 end,r.created_at asc limit 250`);
    return reply(200,{data:q.rows});
   }
   if(route.id==="professional-services-operations-update"&&req.method==="PATCH"){
    const match=new RegExp("^/api/admin/professional-services/requests/([0-9a-f-]{36})$").exec(req.pathname||"");
    if(!match||!UUID.test(match[1]))return fail(404,"REQUEST_NOT_FOUND","The service request was not found.");
    const b=bodyOf(req.body),allowed=new Set(["received","reviewing","awaiting_client","proposal_sent","approved","in_progress","review","completed","cancelled"]);
    if(!b||!Number.isSafeInteger(b.expectedVersion)||!allowed.has(b.status)||!(b.note===undefined||typeof b.note==="string")||(b.note||"").length>2000)return fail(400,"INVALID_UPDATE","Provide a status, current version and optional note.");
    const client=await pool.connect();
    try{
     await client.query("begin");
     const current=await client.query("select status,version from professional_services_private.service_requests where id=$1 for update",[match[1]]);
     if(!current.rowCount){await client.query("rollback");return fail(404,"REQUEST_NOT_FOUND","The service request was not found.");}
     if(current.rows[0].version!==b.expectedVersion){await client.query("rollback");return fail(409,"STALE_REQUEST","The request changed. Reload the queue before updating.");}
     const from=current.rows[0].status,transitions={received:["reviewing","cancelled"],reviewing:["awaiting_client","proposal_sent","in_progress","cancelled"],awaiting_client:["reviewing","proposal_sent","cancelled"],proposal_sent:["approved","reviewing","cancelled"],approved:["in_progress","cancelled"],in_progress:["awaiting_client","review","completed","cancelled"],review:["in_progress","completed"],completed:[],cancelled:[]};
     if(!transitions[from]?.includes(b.status)){await client.query("rollback");return fail(409,"INVALID_STATUS_TRANSITION","That status change is not allowed.");}
     const amount=b.quotedAmount===undefined?null:Number(b.quotedAmount);
     if(b.status==="proposal_sent"&&(!Number.isFinite(amount)||amount<0)){await client.query("rollback");return fail(400,"INVALID_QUOTE","A valid quote amount is required before sending a proposal.");}
     const q=await client.query(`update professional_services_private.service_requests set status=$2,assigned_operator_id=coalesce($3,assigned_operator_id),quoted_amount=case when $4::numeric is null then quoted_amount else $4::numeric end,version=version+1,updated_at=now() where id=$1 and version=$5 returning id,reference,status,version,assigned_operator_id as "assignedOperatorId",quoted_amount as "quotedAmount",quote_currency as "quoteCurrency"`,[match[1],b.status,text(b.assignedOperatorId)?b.assignedOperatorId.trim().slice(0,128):actor,b.quotedAmount===undefined?null:amount,b.expectedVersion]);
     await client.query("insert into professional_services_private.service_request_events(request_id,actor_account_id,event_type,from_status,to_status,note) values($1,$2,'status_changed',$3,$4,$5)",[match[1],actor,from,b.status,text(b.note)?b.note.trim():null]);
     await client.query("commit");return reply(200,{data:q.rows[0]});
    }catch(error){await client.query("rollback").catch(()=>{});throw error;}finally{client.release();}
   }
   return fail(404,"ROUTE_NOT_FOUND","The requested Professional Services route was not found.");
  }catch{return fail(503,"PROFESSIONAL_SERVICES_UNAVAILABLE","Professional Services are temporarily unavailable.");}
 };
}
