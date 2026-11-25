/**
 * Reconciles provider settlement evidence to imported bank statement lines.
 * Matching records evidence only; it does not initiate or confirm a transfer.
 */
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const txt=v=>typeof v==="string"&&v.trim().length>0;
const RIGHTS=Object.freeze({reconcile:"finance:reconcile",read:"finance:company:read"});
export function createSettlementReconciliation({evidenceRepository,statementRepository,reconciliationRepository,authorization,audit,clock=()=>new Date()}={}){
 if(typeof evidenceRepository?.getUnmatched!=="function"||typeof statementRepository?.getUnmatched!=="function"||typeof reconciliationRepository?.matchAtomically!=="function"||typeof reconciliationRepository?.listExceptions!=="function"||typeof authorization!=="function"||typeof audit!=="function")throw new TypeError("Settlement evidence, statement, reconciliation, authorization and audit adapters are required.");
 async function permit(actor,permission){if(!actor||!txt(actor.accountId))fail("AUTH_REQUIRED","Verified finance identity required.");let ok=false;try{ok=await authorization({actor,permission});}catch{}if(ok!==true)fail("FORBIDDEN","Reconciliation permission denied.");}
 return Object.freeze({
  permissions:RIGHTS,
  async match({actor,evidenceId,statementLineId,reason,idempotencyKey}){
   await permit(actor,RIGHTS.reconcile);if(!txt(evidenceId)||!txt(statementLineId)||!txt(reason)||!txt(idempotencyKey))fail("INVALID_MATCH","Evidence, statement line, reason and idempotency key are required.");
   const [evidence,line]=await Promise.all([evidenceRepository.getUnmatched({evidenceId}),statementRepository.getUnmatched({statementLineId})]);
   if(!evidence||!line)fail("RECORD_UNAVAILABLE","Both records must exist and remain unmatched.");
   if(evidence.scope!=="barkalmo_company"||line.accountScope!=="barkalmo_company")fail("FINANCIAL_BOUNDARY_VIOLATION","Only company-owned settlement records can be reconciled here.");
   if(evidence.amountMinor!==line.amountMinor||evidence.currency!==line.currency)fail("AMOUNT_CURRENCY_MISMATCH","Settlement and bank statement amount/currency must match exactly.");
   if(evidence.settlementReference&&evidence.settlementReference!==line.providerReference)fail("REFERENCE_MISMATCH","A matching provider reference is required.");
   const result=await reconciliationRepository.matchAtomically({evidenceId,statementLineId,matchedBy:actor.accountId,matchedAt:clock().toISOString(),idempotencyKey,reason,expectedEvidenceVersion:evidence.version,expectedStatementVersion:line.version});
   if(reconciliationRepository.auditIsAtomic!==true)await audit({actorId:actor.accountId,eventType:"finance.settlement.matched",targetId:result.id,reason,occurredAt:clock().toISOString()});return result;
  },
  async exceptions({actor,limit=100}){
   await permit(actor,RIGHTS.read);if(!Number.isSafeInteger(limit)||limit<1||limit>500)fail("INVALID_LIMIT","Limit must be between 1 and 500.");
   return Object.freeze(await reconciliationRepository.listExceptions({scope:"barkalmo_company",limit}));
  }
 });
}
