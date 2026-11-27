/**
 * Payroll visibility policy. Role and department scope must come from trusted
 * server-side authorization and repository adapters, never browser claims.
 */
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const text=v=>typeof v==="string"&&v.trim().length>0;
const STATUS=new Set(["draft","pending_approval","approved","processing","paid","failed"]);
const GLOBAL_AMOUNT_ROLES=new Set(["finance_manager","finance-manager","ceo","director","administrator","super-admin"]);
const DEPARTMENT_AMOUNT_ROLES=new Set(["department_manager","department-manager"]);
const RIGHTS=Object.freeze({status:"hr:payroll:payment-status:read",amounts:"hr:payroll:amounts:read"});

export function createPayrollVisibilityService({employeeRepository,paymentStatusRepository,payrollAmountRepository,accessResolver,auditRepository,clock=()=>new Date()}={}){
 if(!employeeRepository||!paymentStatusRepository||!payrollAmountRepository||typeof accessResolver!=="function"||typeof auditRepository?.append!=="function")throw new TypeError("Employee, payment-status, payroll-amount repositories, trusted accessResolver and auditRepository.append are required.");
 async function access(actor){
  if(!actor||!text(actor.accountId))fail("AUTH_REQUIRED","Verified account session required.");
  let a;try{a=await accessResolver({actor});}catch{}
  if(!a||!Array.isArray(a.roles))fail("FORBIDDEN","Payroll access could not be established.");
  return a;
 }
 function inScope(row,a){
  if(GLOBAL_AMOUNT_ROLES.has(a.primaryRole)||a.roles.some(r=>GLOBAL_AMOUNT_ROLES.has(r)))return true;
  if(DEPARTMENT_AMOUNT_ROLES.has(a.primaryRole)||a.roles.some(r=>DEPARTMENT_AMOUNT_ROLES.has(r)))return (Array.isArray(a.departmentIds)?a.departmentIds:[]).includes(row.departmentId);
  return false;
 }
 return Object.freeze({
  permissions:RIGHTS,
  async teamPaymentStatus({actor,payPeriod,departmentId=null,limit=100}){
   if(!text(payPeriod)||!Number.isSafeInteger(limit)||limit<1||limit>500)fail("INVALID_QUERY","A pay period and limit from 1 to 500 are required.");
   const a=await access(actor);
   if(a.permissions?.includes(RIGHTS.status)!==true)fail("FORBIDDEN","Team payment-status access is not granted.");
   const isDepartmentManager=a.roles.includes("department_manager")||a.primaryRole==="department_manager";
   if(isDepartmentManager&&(!Array.isArray(a.departmentIds)||a.departmentIds.length===0))fail("FORBIDDEN","Department scope is not configured.");
   const raw=await employeeRepository.list({limit,departmentId:isDepartmentManager?null:departmentId,departmentIds:isDepartmentManager?a.departmentIds:null});
   const employees=isDepartmentManager?raw.filter(e=>a.departmentIds.includes(e.departmentId)):raw;
   const ids=employees.map(e=>e.id);
   const statuses=await paymentStatusRepository.listForEmployees({employeeIds:ids,payPeriod});
   const byId=new Map(statuses.map(s=>[s.employeeId,s]));
   return Object.freeze(employees.map(e=>{const s=byId.get(e.id);return Object.freeze({employeeId:e.id,displayName:e.displayName,departmentId:e.departmentId,jobTitle:e.jobTitle,payPeriod,paymentStatus:s&&STATUS.has(s.status)?s.status:"not_processed",paidAt:s?.status==="paid"?(s.paidAt??null):null});}));
  },
  async compensationAmounts({actor,payPeriod,departmentId=null,limit=100}){
   if(!text(payPeriod)||!Number.isSafeInteger(limit)||limit<1||limit>500)fail("INVALID_QUERY","A pay period and limit from 1 to 500 are required.");
   const a=await access(actor);
   if(a.permissions?.includes(RIGHTS.amounts)!==true)fail("FORBIDDEN","Compensation amount access is not granted.");
   const global=a.roles.some(r=>GLOBAL_AMOUNT_ROLES.has(r))||GLOBAL_AMOUNT_ROLES.has(a.primaryRole);
   const department=a.roles.some(r=>DEPARTMENT_AMOUNT_ROLES.has(r))||DEPARTMENT_AMOUNT_ROLES.has(a.primaryRole);
   if(!global&&!department)fail("FORBIDDEN","This role cannot view compensation amounts.");
   if(department&&!global){const allowed=Array.isArray(a.departmentIds)?a.departmentIds:[];if(departmentId&&!allowed.includes(departmentId))fail("FORBIDDEN","Department managers may only view their assigned departments.");if(allowed.length===0)fail("FORBIDDEN","Department scope is not configured.");}
   const effectiveDepartment=global?departmentId:(departmentId??(a.departmentIds.length===1?a.departmentIds[0]:null));
   const rows=await payrollAmountRepository.listForPeriod({payPeriod,departmentId:effectiveDepartment,departmentIds:global?null:a.departmentIds,limit});
   const visible=rows.filter(r=>inScope(r,a));
   // No compensation response is released unless its access event is durably appended.
   await auditRepository.append(Object.freeze({eventType:"payroll.compensation.read",actorAccountId:actor.accountId,payPeriod,departmentIds:global?(departmentId?[departmentId]:null):[...a.departmentIds],recordCount:visible.length,occurredAt:clock().toISOString()}));
   return Object.freeze(visible.map(r=>Object.freeze({employeeId:r.employeeId,displayName:r.displayName,departmentId:r.departmentId,payPeriod:r.payPeriod,grossMinor:r.grossMinor,deductionsMinor:r.deductionsMinor,netMinor:r.netMinor,currency:r.currency,paymentStatus:r.paymentStatus})));
  }
 });
}
