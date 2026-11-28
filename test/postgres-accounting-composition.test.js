import test from "node:test";
import assert from "node:assert/strict";
import {createPostgresAccountingServices} from "../src/finance/postgres-accounting-composition.js";

function fixture(){
 const calls=[];
 const tx={query:async()=>({rows:[]})};
 const baseJournal={createDraft:async()=>({id:"draft-1",status:"draft"}),get:async()=>null,getReversalForOriginal:async()=>null,addLine:async()=>{},postWithinTransaction:async()=>({id:"journal-1",status:"posted"}),reverseWithinTransaction:async()=>({id:"reversal-1",status:"posted"}),list:async()=>[]};
 const base={
  transactionRunner:{withTransaction:async fn=>fn(tx)},
  journalRepository:baseJournal,
  bankStatementRepository:{createImport:async()=>{},addLines:async()=>{},getImport:async()=>{},getUnmatched:async()=>({id:"line-1",account_scope:"barkalmo_company",amount_minor:"500",currency:"KES",provider_reference:"settle-1",direction:"credit"})},
  reconciliationRepository:{auditIsAtomic:true,matchAtomically:async input=>{calls.push(["match",input]);return {id:"match-1"};},listExceptions:async()=>[]},
  auditRepository:{append:async()=>{},list:async()=>[]},outboxRepository:{createIfAbsent:async()=>{},leaseDue:async()=>[],markDelivered:async()=>{},markFailed:async()=>{},getByIdempotencyKey:async()=>null}
 };
 const operational={
  chartAccountRepository:{create:async()=>{},get:async()=>({id:"cash",status:"active",currency:"KES",allowPosting:true}),list:async()=>[],updateStatus:async()=>{}},
  journalRepository:{...baseJournal,auditIsAtomic:true,createPosted:async input=>{calls.push(["post",input]);return {id:"journal-1",status:"posted"};}},
  companyEntryRepository:{append:async()=>{},get:async()=>{},list:async()=>[]},
  budgetRepository:{create:async()=>{},get:async()=>{},list:async()=>[],update:async()=>{}},
  supplierRepository:{create:async()=>{},get:async()=>{},list:async()=>[],updateVerification:async()=>{}},
  approvalRepository:{create:async()=>{},get:async()=>{},list:async()=>[],decide:async()=>{}},
  settlementEvidenceRepository:{record:async()=>{},getUnmatched:async()=>({id:"evidence-1",scope:"barkalmo_company",amountMinor:500,currency:"KES",settlementReference:"settle-1",version:1}),listEvidence:async()=>[]}
 };
 const services=createPostgresAccountingServices({baseRepositories:base,operationalRepositories:operational,authorization:async()=>true});
 return {services,calls};
}
const actor={accountId:"finance-admin"};
test("composition validates and exposes a transactionally audited PostgreSQL accounting bundle",async()=>{
 const {services,calls}=fixture();
 const journal=await services.ledger.postJournal({actor,sourceScope:"barkalmo_company",sourceReference:"sale-9",description:"Sale receipt",currency:"KES",occurredAt:"2026-11-25T10:00:00Z",lines:[{accountId:"cash",debitMinor:500,creditMinor:0,currency:"KES"},{accountId:"income",debitMinor:0,creditMinor:500,currency:"KES"}],reason:"Daily reconciliation",idempotencyKey:"post-9"});
 assert.equal(journal.id,"journal-1");
 assert.equal(calls.filter(x=>x[0]==="post").length,1);
 assert.equal(services.repositoryBundle.journalRepository.auditIsAtomic,true);
});
test("composition maps statement snake_case fields and reconciles exact company settlement evidence",async()=>{
 const {services,calls}=fixture();
 const result=await services.reconciliation.match({actor,evidenceId:"evidence-1",statementLineId:"line-1",reason:"Provider settlement matched",idempotencyKey:"match-1"});
 assert.equal(result.id,"match-1");
 assert.equal(calls[0][0],"match");
 assert.equal(calls[0][1].reason,"Provider settlement matched");
});
test("composition exposes the journal permission contract after validation",()=>{
 const {services}=fixture();
 assert.equal(services.ledger.permissions.post,"finance:journal:post");
});
