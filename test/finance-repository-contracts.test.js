import test from "node:test";
import assert from "node:assert/strict";
import {assertFinanceRepositoryBundle,createFinanceRepositoryBundle} from "../src/finance/repository-contracts.js";
const methods={
 transactionRunner:["withTransaction"],
 chartAccountRepository:["create","get","list","updateStatus"],
 journalRepository:["createDraft","get","list","addLine","postWithinTransaction","reverseWithinTransaction","getReversalForOriginal"],
 companyEntryRepository:["append","get","list"],budgetRepository:["create","get","list","update"],
 supplierRepository:["create","get","list","updateVerification"],approvalRepository:["create","get","list","decide"],
 settlementEvidenceRepository:["record","getUnmatched","list"],bankStatementRepository:["createImport","addLines","getUnmatched","getImport"],
 reconciliationRepository:["matchAtomically","listExceptions"],auditRepository:["append","list"],
 outboxRepository:["createIfAbsent","leaseDue","markDelivered","markFailed","getByIdempotencyKey"]
};
const bundle=Object.fromEntries(Object.entries(methods).map(([key,names])=>[key,Object.fromEntries(names.map(name=>[name,async()=>({})]))]));
test("accepts a complete finance repository bundle",()=>{assert.equal(assertFinanceRepositoryBundle(bundle),true);assert.equal(typeof createFinanceRepositoryBundle(bundle).transactionRunner.withTransaction,"function");});
test("rejects a missing transaction runner",()=>{assert.throws(()=>assertFinanceRepositoryBundle({...bundle,transactionRunner:{}}),/withTransaction/);});
test("rejects a missing atomic reconciliation method",()=>{assert.throws(()=>assertFinanceRepositoryBundle({...bundle,reconciliationRepository:{listExceptions:async()=>[]}}),/matchAtomically/);});
test("rejects a missing outbox repository",()=>{assert.throws(()=>assertFinanceRepositoryBundle({...bundle,outboxRepository:null}),/outboxRepository/);});
