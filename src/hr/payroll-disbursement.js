const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const txt=v=>typeof v==="string"&&v.trim().length>0;
export function createPayrollDisbursementBridge({payrollRepository,destinationRepository,disbursementService,scopeResolver}={}){
 if(!payrollRepository?.get||typeof destinationRepository?.getVerifiedToken!=="function"||typeof disbursementService?.request!=="function"||typeof scopeResolver!=="function")throw new TypeError("Payroll disbursement bridge requires trusted HR payroll, beneficiary and central disbursement repositories.");
 return Object.freeze({
  async requestApprovedPayroll({actor,payrollId,reason,idempotencyKey}={}){
   if(!txt(payrollId)||!txt(reason)||!txt(idempotencyKey))fail("INVALID_PAYROLL_DISBURSEMENT","Payroll, reason and idempotency key are required.");
   const draft=await payrollRepository.get({payrollId});
   if(!draft||draft.status!=="pending_approval"||!Array.isArray(draft.entries)||draft.entries.length===0)fail("PAYROLL_NOT_APPROVED","Only a reviewed payroll draft submitted for finance processing can be sent for final payment authorization.");
   const scope=await scopeResolver({actor});
   if(!scope||typeof scope.allDepartments!=="boolean")fail("FORBIDDEN","Trusted payroll department scope is unavailable.");
   const results=[];
   for(const entry of draft.entries){
    if(!txt(entry.employeeId)||!txt(entry.departmentId)||!Number.isSafeInteger(entry.netMinor)||entry.netMinor<=0||!/^[A-Z]{3}$/.test(entry.currency??""))fail("PAYROLL_ENTRY_INVALID","Payroll contains an invalid employee payment entry.");
    if(!scope.allDepartments&&!scope.departmentIds?.includes(entry.departmentId))fail("FORBIDDEN","Payroll batch contains employees outside your current department scope.");
    const beneficiaryToken=await destinationRepository.getVerifiedToken({employeeId:entry.employeeId});
    if(!txt(beneficiaryToken))fail("PAYROLL_BENEFICIARY_NOT_VERIFIED","Every employee must have a verified protected payment destination before the payroll can be submitted. No requests were created.");
    results.push({sourceType:"payroll",sourceId:payrollId+":"+entry.employeeId,departmentId:entry.departmentId,employeeId:entry.employeeId,amountMinor:entry.netMinor,currency:entry.currency,beneficiaryToken});
   }
   const requested=[];
   for(const [i,source] of results.entries()){
    const item=await disbursementService.request({actor,sourceType:"payroll",sourceId:source.sourceId,reason,idempotencyKey:idempotencyKey+":"+source.employeeId});
    requested.push(item);
   }
   return Object.freeze({payrollId,employeeCount:requested.length,disbursements:requested,status:"pending_superadmin"});
  }
 });
}
