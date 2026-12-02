const providers=new Set(["mpesa","bank"]);
const safeText=v=>typeof v==="string"&&v.trim().length>0;
const publicView=r=>Object.freeze({id:r.id,provider:r.provider,status:r.status,maskedLabel:r.maskedLabel??null,createdAt:r.createdAt??null,verifiedAt:r.verifiedAt??null,version:r.version});
export function createEmployeePaymentDestinations({repository,authorization,audit,clock=()=>new Date().toISOString()}={}){
 if(!repository?.create||!repository?.getForEmployee||!repository?.get||!repository?.update||typeof authorization!=="function")throw new TypeError("Payment destination repository and authorization are required.");
 async function own(actor){if(!safeText(actor?.accountId))throw Object.assign(new Error("Authentication required."),{code:"AUTH_REQUIRED"});const employee=await repository.resolveEmployee({accountId:actor.accountId});if(!employee?.id)throw Object.assign(new Error("Employee record unavailable."),{code:"EMPLOYEE_NOT_FOUND"});return employee;}
 return Object.freeze({
  async requestEnrollment({actor,provider,maskedLabel,reason}){
   const employee=await own(actor);if(!providers.has(provider)||!safeText(maskedLabel)||maskedLabel.length>48||/[0-9]{5,}/.test(maskedLabel)||!safeText(reason)||reason.length>500)throw Object.assign(new Error("Provide a supported payout method, a non-sensitive label, and a reason."),{code:"INVALID_DESTINATION_REQUEST"});
   const existing=await repository.getForEmployee({employeeId:employee.id});
   if(existing?.status==="pending_verification")throw Object.assign(new Error("A destination verification request is already pending."),{code:"DESTINATION_REQUEST_PENDING"});
   const record=await repository.create({employeeId:employee.id,provider,maskedLabel,status:"pending_verification",reason,createdBy:actor.accountId,createdAt:clock(),version:1});
   await audit?.({actorId:actor.accountId,action:"hr.payment_destination.enrollment_requested",targetId:record.id,occurredAt:clock()});
   return publicView(record);
  },
  async getMine({actor}){const employee=await own(actor);const record=await repository.getForEmployee({employeeId:employee.id});return record?publicView(record):null;},
  async verifyFromVault({destinationId,employeeId,provider,beneficiaryToken,maskedLabel,verifiedBy,proofId}){
   if(!safeText(beneficiaryToken)||beneficiaryToken.length>2048||!safeText(proofId)||proofId.length>200)throw Object.assign(new Error("A trusted vault verification assertion is required."),{code:"INVALID_VAULT_ASSERTION"});
   const current=await repository.get({destinationId});if(!current||current.employeeId!==employeeId||current.provider!==provider||current.status!=="pending_verification")throw Object.assign(new Error("Destination request cannot be verified."),{code:"DESTINATION_NOT_PENDING"});
   const updated=await repository.update({destinationId,expectedVersion:current.version,patch:{status:"verified",beneficiaryToken,maskedLabel:maskedLabel??current.maskedLabel,verifiedBy,verifiedAt:clock(),vaultProofId:proofId}});
   if(!updated)throw Object.assign(new Error("Destination changed; refresh and retry."),{code:"DESTINATION_VERSION_CONFLICT"});
   await audit?.({actorId:verifiedBy,action:"hr.payment_destination.verified",targetId:destinationId,occurredAt:clock()});
   return publicView(updated);
  },
  async getVerifiedToken({employeeId}){const record=await repository.getForEmployee({employeeId});return record?.status==="verified"&&safeText(record.beneficiaryToken)?record.beneficiaryToken:null;}
 });
}
