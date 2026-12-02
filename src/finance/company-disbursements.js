const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const txt=v=>typeof v==="string"&&v.trim().length>0;
const money=(amount,currency)=>Number.isSafeInteger(amount)&&amount>0&&/^[A-Z]{3}$/.test(currency??"");
const STATES=new Set(["pending_superadmin","approved_waiting_provider","provider_pending","provider_failed","verified_paid","rejected"]);
const view=r=>r?Object.freeze({id:r.id,sourceType:r.source_type??r.sourceType,sourceId:r.source_id??r.sourceId,departmentId:r.department_id??r.departmentId,employeeId:r.employee_id??r.employeeId,amountMinor:Number(r.amount_minor??r.amountMinor),currency:r.currency,status:r.status,provider:r.provider??null,providerReference:r.provider_reference??r.providerReference??null,requestedBy:r.requested_by??r.requestedBy,approvedBy:r.approved_by??r.approvedBy??null,version:Number(r.version??1),createdAt:r.created_at??r.createdAt}):null;
/**
 * Central company disbursement gate. Amount, currency and beneficiary come only from a
 * trusted source resolver. A Super Admin capability is the final approval gate.
 * The provider adapter is server-side; no dashboard can supply a transfer destination,
 * amount, credential, or mark-paid flag. Provider acceptance is not proof of settlement.
 */
export function createCompanyDisbursementService({repository,sourceResolver,authorization,scopeResolver=async()=>({allDepartments:false,departmentIds:[]}),providerResolver=()=>null,beneficiaryTokenSealer=null,clock=()=>new Date()}={}){
 if(!repository?.create||!repository?.get||!repository?.list||!repository?.approve||!repository?.recordProviderResult||typeof sourceResolver?.resolve!=="function"||typeof authorization!=="function")throw new TypeError("Disbursement repository, trusted source resolver and authorization are required.");
 async function access(actor,permission){if(!txt(actor?.accountId))fail("AUTH_REQUIRED","Verified account session required.");if(await authorization({actor,permission})!==true)fail("FORBIDDEN","Disbursement permission denied.");}
 return Object.freeze({
  async request(input){
   if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).some(k=>!["actor","sourceType","sourceId","reason","idempotencyKey"].includes(k)))fail("INVALID_DISBURSEMENT_REQUEST","Only a trusted source, reason and idempotency key may be supplied.");
   const {actor,sourceType,sourceId,reason,idempotencyKey}=input;
   await access(actor,"finance:disbursements:request");
   if(!["payroll","employee_reimbursement","employee_allowance","employee_expense","department_operational","supplier_payment"].includes(sourceType)||!txt(sourceId)||!txt(reason)||!txt(idempotencyKey))fail("INVALID_DISBURSEMENT_REQUEST","A supported source, source reference, reason and idempotency key are required.");
   const source=await sourceResolver.resolve({actor,sourceType,sourceId});
   if(!source||source.status!=="approved"||!money(source.amountMinor,source.currency)||!txt(source.beneficiaryToken)||!txt(source.departmentId))fail("SOURCE_NOT_APPROVED","The trusted source must be approved and provide a valid beneficiary and amount.");
   if(source.requestedBy===actor.accountId){} 
   if(!beneficiaryTokenSealer?.seal)fail("BENEFICIARY_TOKEN_ENCRYPTION_UNAVAILABLE","Beneficiary token encryption is not configured.");
   const saved=await repository.create({sourceType,sourceId,departmentId:source.departmentId,employeeId:source.employeeId??null,amountMinor:source.amountMinor,currency:source.currency,beneficiaryTokenCiphertext:beneficiaryTokenSealer.seal(source.beneficiaryToken),requestedBy:actor.accountId,reason,idempotencyKey});
   return view(saved);
  },
  async list({actor,status=null,limit=100}={}){
   await access(actor,"finance:disbursements:read");
   if(status!==null&&!STATES.has(status)||!Number.isInteger(limit)||limit<1||limit>200)fail("INVALID_QUERY","Disbursement status or limit is invalid.");
   const scope=await scopeResolver({actor});if(!scope||typeof scope.allDepartments!=="boolean")fail("FORBIDDEN","Trusted department scope is unavailable.");
   const rows=await repository.list({status,limit,departmentIds:scope.allDepartments?null:scope.departmentIds});
   return rows.filter(r=>scope.allDepartments===true||scope.departmentIds?.includes(r.department_id??r.departmentId)).map(view);
  },
  async authorize({actor,disbursementId,expectedVersion,decision,reason}){
   await access(actor,"finance:disbursements:authorize");
   if(!txt(disbursementId)||!Number.isSafeInteger(expectedVersion)||!["approve","reject"].includes(decision)||!txt(reason))fail("INVALID_DISBURSEMENT_DECISION","Super Admin decision, current version and reason are required.");
   const currentRecord=await repository.get({disbursementId});
   const current=view(currentRecord);
   if(!current||current.status!=="pending_superadmin"||current.version!==expectedVersion)fail("DISBURSEMENT_CONFLICT","Disbursement is not awaiting this decision or has changed.");
   if(current.requestedBy===actor.accountId)fail("SEGREGATION_OF_DUTIES","The requester cannot authorize their own disbursement.");
   const trustedSource=decision==="approve"?await sourceResolver.resolve({actor,sourceType:current.sourceType,sourceId:current.sourceId}):null;
   const provider=decision==="approve"?await providerResolver({sourceType:current.sourceType,payoutRail:trustedSource?.payoutRail}):null;
   let beneficiaryToken=null;
   if(provider&&typeof provider.initiate==="function"){
    if(!beneficiaryTokenSealer?.open)fail("BENEFICIARY_TOKEN_ENCRYPTION_UNAVAILABLE","Beneficiary token decryption is not configured.");
    try{beneficiaryToken=beneficiaryTokenSealer.open(currentRecord.beneficiary_token_ciphertext??currentRecord.beneficiaryTokenCiphertext);}catch{fail("BENEFICIARY_TOKEN_DECRYPTION_FAILED","Stored beneficiary token could not be decrypted.");}
   }
   const saved=await repository.approve({disbursementId,expectedVersion,decision,approvedBy:actor.accountId,reason,approvedAt:clock().toISOString()});
   if(decision==="reject")return Object.freeze({...view(saved),transferInitiated:false});
   if(!provider||typeof provider.initiate!=="function")return Object.freeze({...view(saved),providerConfigured:false,transferInitiated:false,message:"Approved and queued. Configure a company payout provider in Super Admin to initiate the transfer automatically."});
   // Provider receives only server-resolved beneficiary and immutable approved amount.
   const result=await provider.initiate({idempotencyKey:"barkalmo-disbursement:"+current.id,beneficiaryToken,amountMinor:current.amountMinor,currency:current.currency,metadata:{disbursementId:current.id,departmentId:current.departmentId}});
   if(!result||!["accepted","pending","failed"].includes(result.status))fail("PROVIDER_RESPONSE_INVALID","Payout provider returned an invalid response.");
   const recorded=await repository.recordProviderResult({disbursementId:current.id,expectedVersion:saved.version,status:result.status==="failed"?"provider_failed":"provider_pending",provider:result.provider,providerReference:result.reference??null,reason:result.message??"Provider accepted the authorized disbursement."});
   return Object.freeze({...view(recorded),transferInitiated:result.status!=="failed",paid:false});
  }
 });
}
