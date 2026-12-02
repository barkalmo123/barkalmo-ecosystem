/**
 * Barkalmo legal-entity finance control foundation.
 * Records evidence and approvals; never initiates bank transfers or merchant payouts.
 * Product databases remain separate and feed this service through explicit adapters.
 */
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const txt=v=>typeof v==="string"&&v.trim().length>0;
const minor=v=>Number.isSafeInteger(v)&&v>=0;
const CURRENCIES=/^[A-Z]{3}$/;
const TYPES=new Set(["income","expense","supplier_invoice","expense_claim","purchase_request","budget_allocation","settlement_evidence"]);
const STATUSES=new Set(["draft","submitted","approved","rejected","paid","void"]);
const RIGHTS=Object.freeze({
 read:"finance:company:read",manage:"finance:company:manage",approve:"finance:company:approve",
 budget:"finance:budget:manage",supplier:"finance:supplier:manage",reconcile:"finance:reconcile"
});
const SOURCE_SCOPES=new Set(["barkalmo_subscription","academy","hybrid_cyber","professional_services","ordering","other_company_income"]);
const MERCHANT_SCOPES=new Set(["merchant_funds","merchant_settlement_liability","merchant_payout","merchant_refund"]);
export function createCompanyFinanceControl({ledgerRepository,budgetRepository,supplierRepository,approvalRepository,settlementRepository,authorization,scopeResolver,audit,clock=()=>new Date()}={}){
 const required=[ledgerRepository&&["append","get","list"],budgetRepository&&["create","get","list","update"],supplierRepository&&["create","get","list"],approvalRepository&&["create","get","list","decide"],settlementRepository&&["recordEvidence","listEvidence"]];
 if(required.some(x=>!x)||typeof authorization!=="function"||typeof scopeResolver!=="function"||typeof audit!=="function")throw new TypeError("Finance repositories, authorization, scope and audit adapters are required.");
 async function access(actor,permission){if(!actor||!txt(actor.accountId))fail("AUTH_REQUIRED","Verified account session required.");let ok=false;try{ok=await authorization({actor,permission});}catch{}if(ok!==true)fail("FORBIDDEN","Finance permission denied.");const scope=await scopeResolver({actor});if(!scope||typeof scope.allDepartments!=="boolean")fail("FORBIDDEN","Trusted finance scope unavailable.");return scope;}
 async function log(actor,action,targetId,reason){if(audit.atomic===true)return;await audit({actorId:actor.accountId,action,targetId,reason,occurredAt:clock().toISOString()});}
 function money(amountMinor,currency){if(!minor(amountMinor)||!CURRENCIES.test(currency??""))fail("INVALID_MONEY","Amounts must be non-negative integer minor units with an ISO currency code.");}
 function companyScope(scope){if(!SOURCE_SCOPES.has(scope)||MERCHANT_SCOPES.has(scope))fail("FINANCIAL_BOUNDARY_VIOLATION","Only Barkalmo company-owned financial sources may enter this ledger.");}
 function deptAllowed(scope,departmentId){if(!scope.allDepartments&&(!departmentId||!scope.departmentIds?.includes(departmentId)))fail("FORBIDDEN","Department is outside the actor's finance scope.");}
 function period(value){if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(value??""))fail("INVALID_PERIOD","Period must use YYYY-MM.");}
 return Object.freeze({
  permissions:RIGHTS,
  async recordCompanyEntry({actor,type,sourceScope,sourceReference,amountMinor,currency,occurredAt,departmentId=null,description,reason,idempotencyKey}){
   const s=await access(actor,RIGHTS.manage);if(!TYPES.has(type)||type==="settlement_evidence"||!txt(sourceReference)||!txt(description)||!txt(reason)||!txt(idempotencyKey))fail("INVALID_ENTRY","Entry type, source, description, reason and idempotency key are required.");
   companyScope(sourceScope);money(amountMinor,currency);if(departmentId)deptAllowed(s,departmentId);if(!Number.isFinite(new Date(occurredAt).getTime()))fail("INVALID_DATE","A valid occurrence date is required.");
   const entry=await ledgerRepository.append({type,scope:"barkalmo_company",sourceScope,sourceReference,amountMinor,currency,occurredAt:new Date(occurredAt).toISOString(),departmentId,description,createdBy:actor.accountId,status:"submitted",idempotencyKey,reason});
   await log(actor,"finance.company_entry_recorded",entry.id,reason);return entry;
  },
  async recordSettlementEvidence({actor,provider,providerReference,settlementReference,amountMinor,currency,settledAt,sourceScope,reason,idempotencyKey}){
   await access(actor,RIGHTS.reconcile);companyScope(sourceScope);money(amountMinor,currency);
   if(!txt(provider)||!txt(providerReference)||!txt(settlementReference)||!txt(reason)||!txt(idempotencyKey)||!Number.isFinite(new Date(settledAt).getTime()))fail("INVALID_SETTLEMENT_EVIDENCE","Provider-confirmed settlement references, amount, date and reason are required.");
   const result=await settlementRepository.recordEvidence({scope:"barkalmo_company",provider,providerReference,settlementReference,amountMinor,currency,settledAt:new Date(settledAt).toISOString(),sourceScope,idempotencyKey,recordedBy:actor.accountId,reason});
   await log(actor,"finance.settlement_evidence_recorded",result.id,reason);return Object.freeze({evidence:result,transferred:false});
  },
  async recordMerchantLiabilityNotice({actor,merchantAccountId,liabilityType,amountMinor,currency,providerReference,reason}){
   await access(actor,RIGHTS.reconcile);if(!txt(merchantAccountId)||!MERCHANT_SCOPES.has(liabilityType)||!txt(providerReference)||!txt(reason))fail("INVALID_MERCHANT_LIABILITY","Merchant liability evidence is incomplete.");money(amountMinor,currency);
   // Explicitly excluded from company income/expense ledger.
   const result=await settlementRepository.recordEvidence({scope:liabilityType,merchantAccountId,amountMinor,currency,providerReference,recordedBy:actor.accountId,companyRevenue:false});
   await log(actor,"finance.merchant_liability_evidence_recorded",result.id,reason);return Object.freeze({evidence:result,companyRevenue:false,transferred:false});
  },
  async createBudget({actor,departmentId,period:budgetPeriod,amountMinor,currency,reason}){
   const s=await access(actor,RIGHTS.budget);deptAllowed(s,departmentId);period(budgetPeriod);money(amountMinor,currency);if(!txt(reason))fail("REASON_REQUIRED","An audit reason is required.");
   const item=await budgetRepository.create({departmentId,period:budgetPeriod,amountMinor,currency,status:"draft",createdBy:actor.accountId,reason});await log(actor,"finance.budget.created",item.id,reason);return item;
  },
  async approveBudget({actor,budgetId,expectedVersion,decision,reason}){
   await access(actor,RIGHTS.approve);if(!txt(budgetId)||!Number.isSafeInteger(expectedVersion)||!["approved","rejected"].includes(decision)||!txt(reason))fail("INVALID_APPROVAL","Budget approval requires version, decision and reason.");
   const current=await budgetRepository.get({budgetId});if(!current||current.version!==expectedVersion||current.status!=="draft")fail("STALE_BUDGET","Only the current draft budget can be decided.");const s=await scopeResolver({actor});if(!s?.allDepartments&&!s?.departmentIds?.includes(current.departmentId))fail("FORBIDDEN","Budget is outside the actor department scope.");
   const saved=await budgetRepository.update({budgetId,expectedVersion,status:decision,decidedBy:actor.accountId,reason,decidedAt:clock().toISOString()});await log(actor,"finance.budget."+decision,budgetId,reason);return saved;
  },
  async registerSupplier({actor,name,registrationReference,taxReference,contactReference,reason}){
   await access(actor,RIGHTS.supplier);if(!txt(name)||!txt(reason))fail("INVALID_SUPPLIER","Supplier name and reason are required.");
   const supplier=await supplierRepository.create({name,registrationReference:registrationReference??null,taxReference:taxReference??null,contactReference:contactReference??null,status:"pending_verification",createdBy:actor.accountId,reason});await log(actor,"finance.supplier.registered",supplier.id,reason);return supplier;
  },
  async requestApproval({actor,kind,referenceId,amountMinor,currency,departmentId=null,reason,idempotencyKey}){
   const s=await access(actor,RIGHTS.manage);if(!["purchase_request","supplier_invoice","expense_claim"].includes(kind)||!txt(referenceId)||!txt(reason)||!txt(idempotencyKey))fail("INVALID_APPROVAL_REQUEST","Approval request is incomplete.");money(amountMinor,currency);if(!s.allDepartments&&!departmentId)fail("FORBIDDEN","Department is required for a restricted finance request.");if(departmentId)deptAllowed(s,departmentId);
   const item=await approvalRepository.create({kind,referenceId,amountMinor,currency,departmentId,status:"submitted",requestedBy:actor.accountId,reason,idempotencyKey});await log(actor,"finance.approval.requested",item.id,reason);return item;
  },
  async listApprovals({actor,status="submitted",limit=100}){
   const s=await access(actor,RIGHTS.approve);if(!["submitted","approved","rejected","returned"].includes(status)||!Number.isInteger(limit)||limit<1||limit>500)fail("INVALID_QUERY","Approval status or limit is invalid.");
   const rows=await approvalRepository.list({scope:"barkalmo_company",departmentIds:s.allDepartments?null:s.departmentIds,status,limit});
   return (rows??[]).filter(row=>s.allDepartments||(!!row.departmentId&&s.departmentIds?.includes(row.departmentId))).map(row=>({id:row.id,kind:row.kind,referenceId:row.referenceId,departmentId:row.departmentId,amountMinor:row.amountMinor,currency:row.currency,status:row.status,version:row.version,requestedBy:row.requestedBy,requestedAt:row.requestedAt}));
  },
  async decideApproval({actor,approvalId,decision,expectedVersion,reason}){
   await access(actor,RIGHTS.approve);if(!txt(approvalId)||!["approved","rejected","returned"].includes(decision)||!Number.isSafeInteger(expectedVersion)||!txt(reason))fail("INVALID_APPROVAL_DECISION","Approval decision, version and reason are required.");
   const current=await approvalRepository.get({approvalId});if(!current||current.version!==expectedVersion||current.status!=="submitted")fail("STALE_APPROVAL","Only the current submitted request can be decided.");const s=await scopeResolver({actor});if(!s?.allDepartments&&(!current.departmentId||!s?.departmentIds?.includes(current.departmentId)))fail("FORBIDDEN","Approval request is outside the actor department scope.");
   if(current.requestedBy===actor.accountId)fail("SEGREGATION_OF_DUTIES","A requester cannot approve their own request.");
   const saved=await approvalRepository.decide({approvalId,decision,expectedVersion,decidedBy:actor.accountId,reason,decidedAt:clock().toISOString()});await log(actor,"finance.approval."+decision,approvalId,reason);return saved;
  },
  async dashboard({actor,period:reportPeriod,departmentId=null}){
   const s=await access(actor,RIGHTS.read);period(reportPeriod);if(departmentId)deptAllowed(s,departmentId);
   const [ledger,budgets,settlements]=await Promise.all([
    ledgerRepository.list({scope:"barkalmo_company",period:reportPeriod,departmentId,departmentIds:s.allDepartments?null:s.departmentIds,postedOnly:true}),
    budgetRepository.list({period:reportPeriod,departmentId,departmentIds:s.allDepartments?null:s.departmentIds}),
    settlementRepository.listEvidence({scope:"barkalmo_company",period:reportPeriod})
   ]);
   // Values are reported by currency; never net unlike currencies.
   const totals={};for(const row of ledger??[]){if(!["approved","paid"].includes(row.status))continue;const c=row.currency;if(!totals[c])totals[c]={incomeMinor:0,expenseMinor:0};if(row.type==="income")totals[c].incomeMinor+=row.amountMinor;if(["expense","supplier_invoice","expense_claim"].includes(row.type))totals[c].expenseMinor+=row.amountMinor;}
   for(const [currency,v] of Object.entries(totals))v.netRecordedMinor=v.incomeMinor-v.expenseMinor;
   return Object.freeze({scope:"barkalmo_company",period:reportPeriod,generatedAt:clock().toISOString(),totalsByCurrency:totals,budgets:budgets??[],settlementEvidenceCount:s.allDepartments?(settlements??[]).length:null,settlementCountScope:s.allDepartments?"all_departments":"restricted_not_aggregated",ledgerEntryCount:(ledger??[]).length,merchantFundsExcluded:true});
  }
 });
}
