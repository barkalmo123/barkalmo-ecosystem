import test from "node:test";
import assert from "node:assert/strict";
import { createPostgresCompanyFinanceControl } from "../src/finance/postgres-company-finance-facade.js";

function fixture({allDepartments=true,departmentIds=["dept-a"]}={}){
 const events={audit:[],outbox:[],queries:[]};
 const pool={async query(sql,values){events.queries.push({sql,values});return {rows:[]};},async connect(){throw new Error("not used");}};
 const operationalRepositories={
  transactionRunner:{async withTransaction(work){return work({query:async()=>({rows:[]})});}},
  companyEntryRepository:{async append({entry}){return {id:"entry-1",entry_type:entry.type,source_scope:entry.sourceScope,source_reference:entry.sourceReference,department_id:entry.departmentId,amount_minor:entry.amountMinor,currency:entry.currency,occurred_at:entry.occurredAt,status:"submitted",created_by:entry.createdBy};},async get(){return null;}},
  budgetRepository:{async create({budget}){return {id:"budget-1",department_id:budget.departmentId,period_start:budget.periodStart,amount_minor:budget.amountMinor,currency:budget.currency,status:"draft",version:1};},async get(){return null;},async update(){return null;}},
  supplierRepository:{async create({supplier}){return {id:"supplier-1",supplier_name:supplier.name};},async get(){return null;},async list(){return [];}},
  approvalRepository:{async create({request}){return {id:"approval-1",request_kind:request.kind,department_id:request.departmentId,reference_id:request.referenceId,amount_minor:request.amountMinor,requested_by:request.requestedBy,status:"submitted",version:1};},async get(){return null;},async list(){return [{id:"approval-1",request_kind:"purchase_request",reference_id:"pr-1",department_id:"dept-a",amount_minor:12000,currency:"KES",requested_by:"requester",status:"submitted",version:1,requested_at:"2026-11-25T10:00:00Z"}];},async decide(){return null;}},
  settlementEvidenceRepository:{async record({evidence}){return {id:"settlement-1",...evidence};},async listEvidence(){return [];}},
  auditRepository:{async append(input){events.audit.push(input);}},
  outboxRepository:{async createIfAbsent(input){events.outbox.push(input);}}
 };
 const built=createPostgresCompanyFinanceControl({pool,operationalRepositories,authorization:async()=>true,scopeResolver:async()=>({allDepartments,departmentIds})});
 return {built,events};
}

test("company finance entry writes business record, audit and outbox through one transaction",async()=>{
 const {built,events}=fixture();
 const result=await built.service.recordCompanyEntry({actor:{accountId:"finance-1"},type:"income",sourceScope:"academy",sourceReference:"academy-receipt-1",amountMinor:12000,currency:"KES",occurredAt:"2026-11-25T10:00:00.000Z",departmentId:"dept-a",description:"Course fees",reason:"Reconcile receipt",idempotencyKey:"entry-key-1"});
 assert.equal(result.id,"entry-1");
 assert.equal(events.audit.length,1);
 assert.equal(events.outbox.length,1);
 assert.equal(events.audit[0].eventType,"finance.company_entry_recorded");
 assert.equal(events.outbox[0].idempotencyKey,"company-finance:entry-key-1");
});

test("department dashboard queries apply department scope in SQL",async()=>{
 const {built,events}=fixture({allDepartments:false,departmentIds:["dept-a"]});
 await built.service.dashboard({actor:{accountId:"manager-1"},period:"2026-11"});
 const entryQuery=events.queries.find(q=>q.sql.includes("finance.company_entries"));
 const budgetQuery=events.queries.find(q=>q.sql.includes("finance.budgets"));
 assert.deepEqual(entryQuery.values[2],["dept-a"]);
 assert.deepEqual(budgetQuery.values[1],["dept-a"]);
 assert.match(entryQuery.sql,/department_id=ANY/);
 assert.match(budgetQuery.sql,/department_id=ANY/);
});
