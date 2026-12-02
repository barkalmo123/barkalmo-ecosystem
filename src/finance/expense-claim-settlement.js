const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const txt=v=>typeof v==="string"&&v.trim().length>0;
const money=(n,c)=>Number.isSafeInteger(n)&&n>0&&/^[A-Z]{3}$/.test(c??"");
const view=r=>r?({id:r.id,approvalId:r.approval_request_id??r.approvalId,claimReference:r.claim_reference??r.claimReference,departmentId:r.department_id??r.departmentId,amountMinor:Number(r.amount_minor??r.amountMinor),currency:r.currency,status:r.status,provider:r.provider??null,providerReference:r.provider_reference??r.providerReference??null,paymentOccurredAt:r.payment_occurred_at??r.paymentOccurredAt??null,submittedBy:r.submitted_by??r.submittedBy,submittedAt:r.submitted_at??r.submittedAt,version:Number(r.version??1)}):null;

/**
 * Reimbursement control: finance approval authorizes a claim; a manually submitted
 * payment reference remains awaiting verification. Only a trusted provider verifier
 * may transition a claim to verified_settled (not exposed by this service).
 */
export function createExpenseClaimSettlementService({approvalRepository,repository,authorization,scopeResolver,clock=()=>new Date()}={}){
 if(!approvalRepository?.get||!repository?.create||!repository?.get||!repository?.list||!repository?.submitReference||typeof authorization!=="function"||typeof scopeResolver!=="function")throw new TypeError("Approved-claim, settlement, authorization and scope adapters are required.");
 async function access(actor,permission){if(!txt(actor?.accountId))fail("AUTH_REQUIRED","Verified Finance session required.");if(await authorization({actor,permission})!==true)fail("FORBIDDEN","Reimbursement permission denied.");const scope=await scopeResolver({actor});if(!scope||typeof scope.allDepartments!=="boolean")fail("FORBIDDEN","Trusted department scope is unavailable.");return scope;}
 const allowed=(scope,dept)=>scope.allDepartments===true||!!dept&&scope.departmentIds?.includes(dept);
 return Object.freeze({
  async prepare({actor,approvalId,idempotencyKey,reason}){
   const scope=await access(actor,"finance:reimbursements:manage");
   if(!txt(approvalId)||!txt(idempotencyKey)||!txt(reason))fail("INVALID_SETTLEMENT_REQUEST","Approval, idempotency key and reason are required.");
   const approval=await approvalRepository.get({approvalId,scope:"barkalmo_company"});
   if(!approval||approval.kind!=="expense_claim"||approval.status!=="approved")fail("CLAIM_NOT_APPROVED","Only an approved Finance expense claim can enter reimbursement.");
   if(!allowed(scope,approval.departmentId))fail("FORBIDDEN","Claim is outside your Finance department scope.");
   const saved=await repository.create({approvalId:approval.id,claimReference:approval.referenceId,departmentId:approval.departmentId,amountMinor:approval.amountMinor,currency:approval.currency,submittedBy:actor.accountId,idempotencyKey,reason});
   return view(saved);
  },
  async submitReference({actor,settlementId,provider,providerReference,paymentOccurredAt,reason,expectedVersion}){
   const scope=await access(actor,"finance:reimbursements:manage");
   if(!txt(settlementId)||!txt(provider)||!txt(providerReference)||!txt(reason)||!Number.isSafeInteger(expectedVersion)||!Number.isFinite(new Date(paymentOccurredAt).getTime()))fail("INVALID_PAYMENT_REFERENCE","Provider, reference, date, reason and current version are required.");
   const current=view(await repository.get({settlementId}));
   if(!current||!allowed(scope,current.departmentId))fail("FORBIDDEN","Reimbursement is unavailable in your department scope.");
   if(current.status!=="awaiting_payment"||current.version!==expectedVersion)fail("SETTLEMENT_CONFLICT","Only the current awaiting-payment reimbursement can accept a payment reference.");
   const saved=await repository.submitReference({settlementId,provider:provider.trim(),providerReference:providerReference.trim(),paymentOccurredAt:new Date(paymentOccurredAt).toISOString(),submittedBy:actor.accountId,reason,expectedVersion});
   return Object.freeze({...view(saved),verified:false,paid:false});
  },
  async list({actor,status=null,limit=100}={}){
   const scope=await access(actor,"finance:reimbursements:read");
   if(status!==null&&!["awaiting_payment","awaiting_verification","verified_settled","rejected"].includes(status)||!Number.isInteger(limit)||limit<1||limit>200)fail("INVALID_QUERY","Settlement status or limit is invalid.");
   const rows=await repository.list({departmentIds:scope.allDepartments?null:scope.departmentIds,status,limit});
   return (rows??[]).filter(r=>allowed(scope,r.department_id??r.departmentId)).map(view);
  }
 });
}
