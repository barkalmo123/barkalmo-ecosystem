import { randomUUID } from "node:crypto";
import { createCompanyFinanceControl } from "./company-finance-control.js";

/**
 * Transaction-aware bridge from the company-finance orchestration service to PostgreSQL.
 * Business rows, audit events and outbox events commit or roll back together.
 * Supplier private references are encrypted by the injected application/KMS adapter.
 */
const fail=(code,message)=>{throw Object.assign(new Error(message),{code});};
const first=r=>r?.rows?.[0]??null;
const periodRange=p=>{if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(p??""))fail("INVALID_PERIOD","Period must use YYYY-MM.");return {start:p+"-01",end:new Date(Date.UTC(Number(p.slice(0,4)),Number(p.slice(5,7)),0)).toISOString().slice(0,10)};};
const entryView=r=>r?({...r,id:r.id,type:r.entry_type,sourceScope:r.source_scope,sourceReference:r.source_reference,departmentId:r.department_id,amountMinor:Number(r.amount_minor),occurredAt:r.occurred_at,createdBy:r.created_by}):null;
const budgetView=r=>r?({...r,id:r.id,departmentId:r.department_id,periodStart:r.period_start,amountMinor:Number(r.amount_minor),version:Number(r.version)}):null;
const approvalView=r=>r?({id:r.id,kind:r.request_kind,departmentId:r.department_id,referenceId:r.reference_id,amountMinor:Number(r.amount_minor),currency:r.currency,requestedBy:r.requested_by,status:r.status,version:Number(r.version),requestedAt:r.requested_at}):null;

export function createPostgresCompanyFinanceControl({pool,operationalRepositories,authorization,scopeResolver,encryptSupplierReference,clock=()=>new Date()}={}){
 if(!pool?.query||!pool?.connect||!operationalRepositories?.transactionRunner?.withTransaction)throw new TypeError("PostgreSQL pool and operational repositories are required.");
 for(const key of ["companyEntryRepository","budgetRepository","supplierRepository","approvalRepository","settlementEvidenceRepository","auditRepository","outboxRepository"])if(!operationalRepositories[key])throw new TypeError("Missing finance repository: "+key);
 if(typeof authorization!=="function"||typeof scopeResolver!=="function")throw new TypeError("Trusted authorization and department scope resolvers are required.");
 const withTransaction=operationalRepositories.transactionRunner.withTransaction;
 async function commitEvent({tx,actorId,eventType,targetType,targetId,reason,idempotencyKey,payload={},version=1}){
  await operationalRepositories.auditRepository.append({tx,actorId,eventType,targetType,targetId,reason,metadata:{idempotencyKey}});
  await operationalRepositories.outboxRepository.createIfAbsent({tx,eventType,aggregateType:targetType,aggregateId:targetId,aggregateVersion:version,idempotencyKey:"company-finance:"+idempotencyKey,payload});
 }
 const ledgerRepository={
  async append(input){return withTransaction(async tx=>{const saved=entryView(await operationalRepositories.companyEntryRepository.append({tx,entry:input}));await commitEvent({tx,actorId:input.createdBy,eventType:"finance.company_entry_recorded",targetType:"company_entry",targetId:saved.id,reason:input.reason,idempotencyKey:input.idempotencyKey,payload:{sourceScope:input.sourceScope}});return saved;});},
  async get({entryId}){return entryView(await operationalRepositories.companyEntryRepository.get({entryId,scope:"barkalmo_company"}));},
  async list({period,departmentIds=null,departmentId=null,postedOnly=true}={}){const range=periodRange(period);const ids=departmentId?[departmentId]:departmentIds;const r=await pool.query("SELECT * FROM finance.company_entries WHERE legal_entity_code='barkalmo_company' AND occurred_at >= $1::date AND occurred_at < ($2::date + interval '1 day') AND ($3::text[] IS NULL OR department_id=ANY($3)) AND ($4::boolean=false OR status IN ('approved','paid')) ORDER BY occurred_at DESC,id DESC LIMIT 500",[range.start,range.end,ids,postedOnly]);return r.rows.map(entryView);}
 };
 const budgetRepository={
  async create(input){const range=periodRange(input.period);const budgetKey="budget-create:"+input.departmentId+":"+input.period+":"+input.currency+":"+input.createdBy;return withTransaction(async tx=>{const saved=budgetView(await operationalRepositories.budgetRepository.create({tx,budget:{departmentId:input.departmentId,periodStart:range.start,amountMinor:input.amountMinor,currency:input.currency,createdBy:input.createdBy,reason:input.reason,idempotencyKey:budgetKey}}));await commitEvent({tx,actorId:input.createdBy,eventType:"finance.budget.created",targetType:"budget",targetId:saved.id,reason:input.reason,idempotencyKey:budgetKey,payload:{departmentId:input.departmentId,period:input.period}});return saved;});},
  async get({budgetId}){return budgetView(await operationalRepositories.budgetRepository.get({budgetId,scope:"barkalmo_company"}));},
  async list({period,departmentId=null,departmentIds=null}={}){const range=period?periodRange(period):null;const ids=departmentId?[departmentId]:departmentIds;const r=await pool.query("SELECT * FROM finance.budgets WHERE legal_entity_code='barkalmo_company' AND ($1::date IS NULL OR period_start=$1::date) AND ($2::text[] IS NULL OR department_id=ANY($2)) ORDER BY period_start DESC LIMIT 500",[range?.start??null,ids]);return r.rows.map(budgetView);},
  async update(input){const current=await operationalRepositories.budgetRepository.get({budgetId:input.budgetId,scope:"barkalmo_company"});if(!current)fail("RECORD_UNAVAILABLE","Budget not found.");return withTransaction(async tx=>{const saved=budgetView(await operationalRepositories.budgetRepository.update({tx,...input,amountMinor:Number(current.amount_minor)}));await commitEvent({tx,actorId:input.decidedBy,eventType:"finance.budget."+input.status,targetType:"budget",targetId:saved.id,reason:input.reason,idempotencyKey:"budget-decision:"+input.budgetId+":"+input.expectedVersion,payload:{decision:input.status},version:saved.version});return saved;});}
 };
 const supplierRepository={
  async create(input){const encrypted={};for(const [key,kind] of [["registrationReference","registration"],["taxReference","tax"],["contactReference","contact"]])if(input[key]!=null){if(typeof encryptSupplierReference!=="function")fail("ENCRYPTION_ADAPTER_REQUIRED","Supplier private references require an injected encryption adapter.");encrypted[key]=await encryptSupplierReference({kind,value:input[key]});}
   return withTransaction(async tx=>{const saved=await operationalRepositories.supplierRepository.create({tx,supplier:{name:input.name,registrationCiphertext:encrypted.registrationReference??null,taxCiphertext:encrypted.taxReference??null,contactCiphertext:encrypted.contactReference??null,createdBy:input.createdBy}});await commitEvent({tx,actorId:input.createdBy,eventType:"finance.supplier.registered",targetType:"supplier",targetId:saved.id,reason:input.reason,idempotencyKey:"supplier-create:"+randomUUID(),payload:{supplierName:input.name}});return saved;});},
  get(input){return operationalRepositories.supplierRepository.get(input);},list(input){return operationalRepositories.supplierRepository.list(input);}
 };
 const approvalRepository={
  async create(input){return withTransaction(async tx=>{const saved=approvalView(await operationalRepositories.approvalRepository.create({tx,request:input}));await commitEvent({tx,actorId:input.requestedBy,eventType:"finance.approval.requested",targetType:"approval_request",targetId:saved.id,reason:input.reason,idempotencyKey:input.idempotencyKey,payload:{kind:input.kind,departmentId:input.departmentId}});return saved;});},
  async get(input){return approvalView(await operationalRepositories.approvalRepository.get(input));},
  async list({scope="barkalmo_company",departmentIds=null,status="submitted",limit=100}={}){if(scope!=="barkalmo_company")fail("INVALID_SCOPE","Only company approvals are available.");return (await operationalRepositories.approvalRepository.list({scope,departmentIds,status,limit})).map(approvalView);},
  async decide(input){return withTransaction(async tx=>{const saved=approvalView(await operationalRepositories.approvalRepository.decide({tx,approvalId:input.approvalId,expectedVersion:input.expectedVersion,actorId:input.decidedBy,decision:input.decision,reason:input.reason}));await commitEvent({tx,actorId:input.decidedBy,eventType:"finance.approval."+input.decision,targetType:"approval_request",targetId:input.approvalId,reason:input.reason,idempotencyKey:"approval-decision:"+input.approvalId+":"+input.expectedVersion,payload:{decision:input.decision},version:saved.version});return saved;});}
 };
 const settlementRepository={
  async recordEvidence(input){return withTransaction(async tx=>{const saved=await operationalRepositories.settlementEvidenceRepository.record({tx,evidence:input});await commitEvent({tx,actorId:input.recordedBy,eventType:"finance.settlement_evidence_recorded",targetType:"settlement_evidence",targetId:saved.id,reason:input.reason,idempotencyKey:input.idempotencyKey,payload:{provider:input.provider,sourceScope:input.sourceScope}});return saved;});},
  async listEvidence({period}){const range=periodRange(period);return (await pool.query("SELECT * FROM finance.settlement_evidence WHERE legal_entity_code='barkalmo_company' AND settled_at >= $1::date AND settled_at < ($2::date + interval '1 day') ORDER BY settled_at DESC LIMIT 500",[range.start,range.end])).rows;}
 };
 const audit=async()=>{};audit.atomic=true;
 const service=createCompanyFinanceControl({ledgerRepository,budgetRepository,supplierRepository,approvalRepository,settlementRepository,authorization,scopeResolver,audit,clock});
 return Object.freeze({service,repositories:Object.freeze({ledgerRepository,budgetRepository,supplierRepository,approvalRepository,settlementRepository})});
}
