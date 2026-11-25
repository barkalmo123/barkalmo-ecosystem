/**
 * Production composition boundary for the double-entry ledger and settlement reconciliation.
 * Injected adapters only: this module never opens a pool or performs startup I/O.
 */
import {createDoubleEntryLedger} from "./double-entry-ledger.js";
import {createSettlementReconciliation} from "./settlement-reconciliation.js";
import {assertFinanceRepositoryBundle} from "./repository-contracts.js";

const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
export function createPostgresAccountingServices({baseRepositories,operationalRepositories,authorization,clock=()=>new Date()}={}){
 if(!baseRepositories||!operationalRepositories||typeof authorization!=="function")throw new TypeError("Base repositories, operational repositories and trusted authorization are required.");
 const bundle={
  transactionRunner:baseRepositories.transactionRunner,
  chartAccountRepository:operationalRepositories.chartAccountRepository,
  journalRepository:operationalRepositories.journalRepository,
  companyEntryRepository:operationalRepositories.companyEntryRepository,
  budgetRepository:operationalRepositories.budgetRepository,
  supplierRepository:operationalRepositories.supplierRepository,
  approvalRepository:operationalRepositories.approvalRepository,
  settlementEvidenceRepository:{
   async record({tx,evidence}){const persist=async client=>{const saved=await operationalRepositories.settlementEvidenceRepository.record({tx:client,evidence});await baseRepositories.auditRepository.append({tx:client,actorId:evidence.recordedBy,eventType:"finance.settlement.evidence_recorded",targetId:saved.id,reason:"Provider settlement evidence recorded"});await baseRepositories.outboxRepository.createIfAbsent({tx:client,eventType:"finance.settlement.evidence_recorded",aggregateType:"settlement_evidence",aggregateId:saved.id,aggregateVersion:1,idempotencyKey:"finance-settlement-evidence:"+evidence.idempotencyKey,payload:{evidenceId:saved.id,scope:"barkalmo_company"}});return saved;};return tx?persist(tx):baseRepositories.transactionRunner.withTransaction(persist);},
   getUnmatched:operationalRepositories.settlementEvidenceRepository.getUnmatched,
   list:operationalRepositories.settlementEvidenceRepository.listEvidence
  },
  bankStatementRepository:baseRepositories.bankStatementRepository,
  reconciliationRepository:baseRepositories.reconciliationRepository,
  auditRepository:baseRepositories.auditRepository,
  outboxRepository:baseRepositories.outboxRepository
 };
 // Validate the complete persistence surface before exposing the accounting services.
 assertFinanceRepositoryBundle(bundle);
 if(operationalRepositories.journalRepository.auditIsAtomic!==true)fail("ATOMIC_AUDIT_REQUIRED","Journal posting and reversal must persist audit/outbox in their transaction.");
 if(baseRepositories.reconciliationRepository.auditIsAtomic!==true)fail("ATOMIC_AUDIT_REQUIRED","Reconciliation matching must persist audit/outbox in its transaction.");
 const ledger=createDoubleEntryLedger({
  accountRepository:operationalRepositories.chartAccountRepository,
  journalRepository:operationalRepositories.journalRepository,
  authorization,
  audit:async()=>{ /* journal adapter writes audit and outbox before commit */ },
  clock
 });
 const reconciliation=createSettlementReconciliation({
  evidenceRepository:operationalRepositories.settlementEvidenceRepository,
  statementRepository:{
   async getUnmatched({statementLineId}){const row=await baseRepositories.bankStatementRepository.getUnmatched({statementLineId});return row?{...row,accountScope:row.account_scope,amountMinor:Number(row.amount_minor),providerReference:row.provider_reference,version:Number(row.version??1)}:null;}
  },
  reconciliationRepository:baseRepositories.reconciliationRepository,
  authorization,
  audit:async()=>{ /* reconciliation adapter writes audit and outbox before commit */ },
  clock
 });
 return Object.freeze({ledger,reconciliation,repositoryBundle:Object.freeze(bundle)});
}
