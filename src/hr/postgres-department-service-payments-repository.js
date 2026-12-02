/** PostgreSQL adapter for hr_private.department_service_payments. */
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
async function query(pool,sql,params){try{return await pool.query(sql,params);}catch(error){if(["42P01","42501","3F000"].includes(error?.code))fail("DEPARTMENT_PAYMENTS_UNAVAILABLE","Department payments are not configured in the HR database.");throw error;}}
const columns=`payment_id as "paymentId",service_key as "serviceKey",service_name as "serviceName",department_id as "departmentId",employee_id as "employeeId",amount_minor as "amountMinor",currency,provider,provider_reference as "providerReference",paid_at as "paidAt",source_reference as "sourceReference"`;
function range(from,to){for(const [key,value] of [["from",from],["to",to]])if(value!==null&&value!==undefined&&(!Number.isFinite(Date.parse(value))||typeof value!=="string"))fail("INVALID_DATE_RANGE",key+" must be a valid ISO date.");if(from&&to&&Date.parse(from)>Date.parse(to))fail("INVALID_DATE_RANGE","from must be before or equal to to.");return {from:from??null,to:to??null};}
export function createPostgresDepartmentServicePaymentsRepository({pool}={}){
 if(!pool||typeof pool.query!=="function")throw new TypeError("PostgreSQL pool is required.");
 return Object.freeze({
  async insertConfirmed(p){
   const params=[p.provider,p.providerReference,p.serviceKey,p.serviceName,p.departmentId,p.employeeId,p.customerAccountId,p.amountMinor,p.currency,p.paidAt,p.sourceReference,JSON.stringify(p.metadata??{})];
   const q=await query(pool,`insert into hr_private.department_service_payments(provider,provider_reference,service_key,service_name,department_id,employee_id,customer_account_id,amount_minor,currency,paid_at,source_reference,metadata) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb) on conflict do nothing returning ${columns}`,params);
   if(q.rows?.[0])return q.rows[0];
   const existing=await query(pool,`select ${columns} from hr_private.department_service_payments where (provider=$1 and provider_reference=$2) or source_reference=$11 limit 1`,params);
   const row=existing.rows?.[0];
   if(!row||row.provider!==p.provider||row.providerReference!==p.providerReference||row.sourceReference!==p.sourceReference||row.serviceKey!==p.serviceKey||row.departmentId!==p.departmentId||Number(row.amountMinor)!==p.amountMinor||row.currency!==p.currency||row.employeeId!==(p.employeeId??null))fail("PAYMENT_REFERENCE_CONFLICT","Payment source reference already exists with different payment details.");
   return row;
  },
  async listForEmployee({employeeId,departmentId,from=null,to=null,limit=250}){
   if(!Number.isSafeInteger(limit)||limit<1||limit>500)fail("INVALID_LIMIT","Invalid payment list limit.");
   const r=range(from,to);
   const q=await query(pool,`select ${columns} from hr_private.department_service_payments where payment_status='confirmed' and employee_id=$1 and department_id=$2 and ($3::timestamptz is null or paid_at >= $3) and ($4::timestamptz is null or paid_at <= $4) order by paid_at desc limit $5`,[employeeId,departmentId,r.from,r.to,limit]);
   return q.rows;
  },
  async listForDepartments({departmentIds=null,from=null,to=null,limit=250}){
   if(!Number.isSafeInteger(limit)||limit<1||limit>500)fail("INVALID_LIMIT","Invalid payment list limit.");
   if(departmentIds!==null&&(!Array.isArray(departmentIds)||!departmentIds.length||departmentIds.some(x=>typeof x!=="string"||!x.trim())))fail("INVALID_DEPARTMENT_SCOPE","Department scope must contain valid department IDs.");
   const r=range(from,to);
   const q=await query(pool,`select ${columns} from hr_private.department_service_payments where payment_status='confirmed' and ($1::text[] is null or department_id=any($1::text[])) and ($2::timestamptz is null or paid_at >= $2) and ($3::timestamptz is null or paid_at <= $3) order by paid_at desc limit $4`,[departmentIds,r.from,r.to,limit]);
   return q.rows;
  }
 });
}
