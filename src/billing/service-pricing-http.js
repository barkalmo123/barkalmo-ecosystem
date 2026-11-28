const H={"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"};
const send=(status,data)=>new Response(JSON.stringify(data),{status,headers:H});
const fail=(status,code,message)=>send(status,{error:{code,message}});
const object=v=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const text=v=>typeof v==="string"&&v.trim().length>0;
function body(req){if(!(req.body instanceof Uint8Array)||req.body.length>16384)return null;try{const v=JSON.parse(new TextDecoder().decode(req.body));return object(v)?v:null}catch{return null}}
export function createServicePricingDispatch({pool,resolveAccess}={}){
 if(!pool||typeof pool.query!=="function"||typeof resolveAccess!=="function")throw new TypeError("Central service pricing requires the shared database and access resolver.");
 return async function dispatch(route,req){
  const actor=req.identity?.subject;if(!text(actor))return fail(401,"AUTHENTICATION_REQUIRED","Sign in to manage service pricing.");
  const access=await resolveAccess({accountId:actor}),caps=access?.capabilities||[];
  if(!caps.includes("admin:products:manage"))return fail(403,"FORBIDDEN","Products and services management permission is required.");
  if(req.method==="GET"){
   const q=await pool.query(`select service_key as "serviceKey",product_area as "productArea",service_name as "serviceName",description,pricing_mode as "pricingMode",amount,currency,billing_unit as "billingUnit",active,version,updated_at as "updatedAt" from billing_private.service_pricing order by product_area,service_name`);
   return send(200,{data:q.rows});
  }
  if(req.method==="PATCH"){
   const b=body(req),modes=["unset","free","fixed","quote_required","usage_based","rule_based"];
   if(!b||!text(b.serviceKey)||!modes.includes(b.pricingMode)||!text(b.reason)||b.reason.trim().length<3||b.reason.trim().length>500)return fail(400,"INVALID_PRICING_UPDATE","Choose a service, valid pricing mode and an audit reason.");
   const amount=b.pricingMode==="fixed"?Number(b.amount):null;
   if(b.pricingMode==="fixed"&&(b.amount===null||b.amount===undefined||b.amount===""||!Number.isFinite(amount)||amount<0||amount>1000000000))return fail(400,"INVALID_AMOUNT","A fixed price must be a valid non-negative amount.");
   const currency=String(b.currency||"KES").toUpperCase();
   if(!/^[A-Z]{3}$/.test(currency))return fail(400,"INVALID_CURRENCY","Currency must be a three-letter code.");
   const unit=b.billingUnit==null||b.billingUnit===""?null:String(b.billingUnit).trim();
   if(unit&&unit.length>80)return fail(400,"INVALID_BILLING_UNIT","Billing unit must be 80 characters or fewer.");
   const client=await pool.connect();
   try{
    await client.query("begin");
    const old=await client.query("select * from billing_private.service_pricing where service_key=$1 for update",[b.serviceKey]);
    if(!old.rowCount){await client.query("rollback");return fail(404,"SERVICE_NOT_FOUND","The service pricing entry does not exist.");}
    const before=old.rows[0];
    const updated=await client.query(`update billing_private.service_pricing set pricing_mode=$2,amount=$3,currency=$4,billing_unit=$5,active=$6,version=version+1,updated_by_account_id=$7,updated_at=now() where service_key=$1 returning service_key as "serviceKey",product_area as "productArea",service_name as "serviceName",description,pricing_mode as "pricingMode",amount,currency,billing_unit as "billingUnit",active,version,updated_at as "updatedAt"`,[b.serviceKey,b.pricingMode,amount,currency,unit,b.active!==false,actor]);
    await client.query("insert into billing_private.service_pricing_audit(service_key,actor_account_id,before_state,after_state,reason) values($1,$2,$3::jsonb,$4::jsonb,$5)",[b.serviceKey,actor,JSON.stringify(before),JSON.stringify(updated.rows[0]),b.reason.trim()]);
    await client.query("commit");return send(200,{data:updated.rows[0],message:"Service pricing updated. Existing invoices and payments are not rewritten."});
   }catch(e){await client.query("rollback").catch(()=>{});throw e}finally{client.release()}
  }
  return fail(405,"METHOD_NOT_ALLOWED","This method is not supported.");
 };
}