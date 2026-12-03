/**
 * Department customer-service payments. Record only after a trusted provider verifier
 * has confirmed the payment; browser/client payloads must never call this directly.
 */
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const text=v=>typeof v==="string"&&v.trim().length>0;
const safeRow=r=>Object.freeze({
 paymentId:r.paymentId,serviceKey:r.serviceKey,serviceName:r.serviceName,
 departmentId:r.departmentId,employeeId:r.employeeId??null,
 amountMinor:Number(r.amountMinor),currency:r.currency,provider:r.provider,
 providerReference:r.providerReference,paidAt:r.paidAt,sourceReference:r.sourceReference
});
export function createDepartmentServicePayments({repository,employeeResolver,departmentScopeResolver,authorization,audit,clock=()=>new Date()}={}){
 if(!repository||typeof repository.insertConfirmed!=="function"||typeof repository.listForEmployee!=="function"||typeof repository.listForDepartments!=="function"||typeof employeeResolver!=="function"||typeof departmentScopeResolver!=="function"||typeof authorization!=="function"||typeof audit!=="function")throw new TypeError("Payment repository and trusted HR access adapters are required.");
 async function permit(actor,permission){if(!actor||!text(actor.accountId))fail("AUTH_REQUIRED","Verified account session required.");if(await authorization({actor,permission})!==true)fail("FORBIDDEN","Permission denied.");}
 return Object.freeze({
  async recordConfirmed({verifiedPayment}={}){
   const p=verifiedPayment;
   if(!p||p.verified!==true||!text(p.provider)||!text(p.providerReference)||!text(p.serviceKey)||!text(p.serviceName)||(!text(p.departmentId)&&!text(p.employeeAccountId))||!text(p.sourceReference)||!Number.isSafeInteger(p.amountMinor)||p.amountMinor<=0||!(/^[A-Z]{3}$/.test(p.currency||""))||!text(p.paidAt)||!Number.isFinite(Date.parse(p.paidAt)))fail("UNVERIFIED_PAYMENT","A complete provider-verified payment is required.");
   if(p.employeeId!==undefined&&p.employeeId!==null&&!text(p.employeeId))fail("INVALID_EMPLOYEE","Employee attribution is invalid.");
   let employee=null;
   if(text(p.employeeAccountId)){
    employee=await employeeResolver({accountId:p.employeeAccountId});
    if(!employee||!text(employee.id)||!text(employee.departmentId)||!["active","on_leave","onboarding"].includes(employee.status))fail("EMPLOYEE_PROFILE_NOT_FOUND","The assigned service employee is not linked to an active HR profile.");
    if(text(p.departmentId)&&p.departmentId!==employee.departmentId)fail("EMPLOYEE_DEPARTMENT_MISMATCH","The employee's HR department does not match the service assignment.");
   }
   const departmentId=employee?.departmentId??p.departmentId;
   if(!text(departmentId))fail("INVALID_DEPARTMENT","A verified HR department assignment is required before recording this service payment.");
   const employeeId=employee?.id??p.employeeId??null;
   const row=await repository.insertConfirmed({provider:p.provider,providerReference:p.providerReference,serviceKey:p.serviceKey,serviceName:p.serviceName,departmentId,employeeId,customerAccountId:text(p.customerAccountId)?p.customerAccountId:null,amountMinor:p.amountMinor,currency:p.currency,paidAt:new Date(p.paidAt).toISOString(),sourceReference:p.sourceReference,metadata:p.metadata&&typeof p.metadata==="object"&&!Array.isArray(p.metadata)?p.metadata:{}});
   return safeRow(row);
  },
  async myDailyPayments({actor,from=null,to=null}={}){
   await permit(actor,"hr:service-payments:self:read");
   const employee=await employeeResolver({accountId:actor.accountId});
   if(!employee||!text(employee.id)||!text(employee.departmentId)||!["active","on_leave","onboarding"].includes(employee.status))fail("EMPLOYEE_PROFILE_NOT_FOUND","No active employee profile is linked to this account.");
   const rows=await repository.listForEmployee({employeeId:employee.id,departmentId:employee.departmentId,from,to,limit:250});
   await audit({actorId:actor.accountId,action:"hr.department_service_payments.self_read",targetId:employee.id,reason:"Employee daily service payments read",occurredAt:clock().toISOString()});
   return Object.freeze((rows||[]).map(safeRow));
  },
  async departmentDailyPayments({actor,departmentId=null,from=null,to=null,limit=250}={}){
   await permit(actor,"hr:service-payments:department:read");
   if(!Number.isSafeInteger(limit)||limit<1||limit>500)fail("INVALID_LIMIT","Limit must be from 1 to 500.");
   const scope=await departmentScopeResolver({actor});
   if(!scope||typeof scope.allDepartments!=="boolean"||(!scope.allDepartments&&(!Array.isArray(scope.departmentIds)||!scope.departmentIds.length)))fail("FORBIDDEN","Trusted department scope is unavailable.");
   if(departmentId&&!scope.allDepartments&&!scope.departmentIds.includes(departmentId))fail("FORBIDDEN","You cannot access another department.");
   const ids=scope.allDepartments?(departmentId?[departmentId]:null):(departmentId?[departmentId]:scope.departmentIds);
   const rows=await repository.listForDepartments({departmentIds:ids,from,to,limit});
   const totals=new Map();
   for(const r of rows||[]){const key=r.departmentId+"|"+r.currency;const old=totals.get(key)||{departmentId:r.departmentId,currency:r.currency,amountMinor:0,count:0};old.amountMinor+=Number(r.amountMinor);old.count++;totals.set(key,old);}
   await audit({actorId:actor.accountId,action:"hr.department_service_payments.department_read",targetId:departmentId??"assigned_departments",reason:"Department daily service payments read",occurredAt:clock().toISOString()});
   return Object.freeze({payments:Object.freeze((rows||[]).map(safeRow)),totals:Object.freeze([...totals.values()].map(Object.freeze))});
  }
 });
}
