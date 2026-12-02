import test from "node:test";
import assert from "node:assert/strict";
import {createCompanyFinanceControl} from "../src/finance/company-finance-control.js";
function fixture({scope={allDepartments:true,departmentIds:[]}}={}){
 const entries=[],budgets=[],approvals=[],evidence=[];
 const ledgerRepository={append:async x=>{const r={id:"l"+(entries.length+1),...x};entries.push(r);return r;},get:async()=>null,list:async()=>entries};
 const budgetRepository={create:async x=>{const r={id:"b1",version:1,...x};budgets.push(r);return r;},get:async({budgetId})=>budgets.find(x=>x.id===budgetId),update:async({budgetId,expectedVersion,...x})=>{const r=budgets.find(x=>x.id===budgetId);Object.assign(r,x,{version:expectedVersion+1});return r;},list:async()=>budgets};
 const supplierRepository={create:async x=>({id:"s1",...x}),get:async()=>null,list:async()=>[]};
 const approvalRepository={create:async x=>{const r={id:"a1",version:1,...x};approvals.push(r);return r;},get:async({approvalId})=>approvals.find(x=>x.id===approvalId),list:async()=>approvals,decide:async({approvalId,expectedVersion,...x})=>{const r=approvals.find(x=>x.id===approvalId);Object.assign(r,x,{version:expectedVersion+1});return r;}};
 const settlementRepository={recordEvidence:async x=>{const r={id:"e"+(evidence.length+1),...x};evidence.push(r);return r;},listEvidence:async()=>evidence};
 const service=createCompanyFinanceControl({ledgerRepository,budgetRepository,supplierRepository,approvalRepository,settlementRepository,authorization:async({actor,permission})=>actor.permissions.includes(permission),scopeResolver:async()=>scope,audit:async()=>{}});
 return {service,entries,budgets,approvals,evidence};
}
const actor=(accountId,permissions)=>({accountId,permissions});
test("records only company-owned sources and rejects merchant money in company ledger",async()=>{
 const {service,entries}=fixture();
 await service.recordCompanyEntry({actor:actor("finance",["finance:company:manage"]),type:"income",sourceScope:"academy",sourceReference:"course-77",amountMinor:120000,currency:"KES",occurredAt:"2026-11-25T08:00:00Z",description:"Course receipts batch",reason:"Daily close",idempotencyKey:"academy-77"});
 assert.equal(entries[0].scope,"barkalmo_company");
 await assert.rejects(()=>service.recordCompanyEntry({actor:actor("finance",["finance:company:manage"]),type:"income",sourceScope:"merchant_funds",sourceReference:"m1",amountMinor:10,currency:"KES",occurredAt:"2026-11-25",description:"Merchant funds",reason:"test",idempotencyKey:"m1"}),{code:"FINANCIAL_BOUNDARY_VIOLATION"});
});
test("merchant liability evidence is excluded from company revenue",async()=>{
 const {service,evidence}=fixture();
 const result=await service.recordMerchantLiabilityNotice({actor:actor("finance",["finance:reconcile"]),merchantAccountId:"merchant-1",liabilityType:"merchant_settlement_liability",amountMinor:5000,currency:"KES",providerReference:"provider-ref",reason:"Settlement tracking"});
 assert.equal(result.companyRevenue,false);assert.equal(evidence[0].scope,"merchant_settlement_liability");
});
test("requester cannot approve own purchase request",async()=>{
 const {service}=fixture();const permissions=["finance:company:manage","finance:company:approve"];
 const request=await service.requestApproval({actor:actor("same",permissions),kind:"purchase_request",referenceId:"pr-1",amountMinor:4000,currency:"KES",reason:"Equipment",idempotencyKey:"pr-1"});
 await assert.rejects(()=>service.decideApproval({actor:actor("same",permissions),approvalId:request.id,decision:"approved",expectedVersion:1,reason:"Looks fine"}),{code:"SEGREGATION_OF_DUTIES"});
});
test("settlement evidence records evidence but does not transfer funds",async()=>{
 const {service}=fixture();const result=await service.recordSettlementEvidence({actor:actor("fin",["finance:reconcile"]),provider:"bank-feed",providerReference:"p-1",settlementReference:"st-1",amountMinor:8000,currency:"KES",settledAt:"2026-11-25T08:00:00Z",sourceScope:"barkalmo_subscription",reason:"Bank statement matched",idempotencyKey:"st-1"});
 assert.equal(result.transferred,false);
});

test("approval queue returns only safe, scoped review fields",async()=>{const {service}=fixture();const permissions=["finance:company:manage","finance:company:approve"];await service.requestApproval({actor:actor("requester",permissions),kind:"purchase_request",referenceId:"pr-2",amountMinor:9000,currency:"KES",departmentId:"d1",reason:"Equipment request",idempotencyKey:"pr-2"});const rows=await service.listApprovals({actor:actor("reviewer",["finance:company:approve"]),status:"submitted",limit:20});assert.equal(rows.length,1);assert.equal(rows[0].referenceId,"pr-2");assert.equal(rows[0].amountMinor,9000);assert.equal(rows[0].status,"submitted");assert.equal("reason" in rows[0],false);});

test("approval queue filters repository results again at the service boundary",async()=>{const {service,approvals}=fixture({scope:{allDepartments:false,departmentIds:["d1"]}});approvals.push({id:"a1",kind:"purchase_request",referenceId:"inside",departmentId:"d1",amountMinor:10,currency:"KES",status:"submitted",version:1,requestedBy:"other"},{id:"a2",kind:"purchase_request",referenceId:"outside",departmentId:"d2",amountMinor:20,currency:"KES",status:"submitted",version:1,requestedBy:"other"},{id:"a3",kind:"purchase_request",referenceId:"unassigned",departmentId:null,amountMinor:30,currency:"KES",status:"submitted",version:1,requestedBy:"other"});const rows=await service.listApprovals({actor:actor("reviewer",["finance:company:approve"]),status:"submitted",limit:20});assert.deepEqual(rows.map(x=>x.referenceId),["inside"]);});
test("restricted reviewer cannot decide an approval with no department",async()=>{const {service,approvals}=fixture({scope:{allDepartments:false,departmentIds:["d1"]}});approvals.push({id:"a1",kind:"purchase_request",referenceId:"unassigned",departmentId:null,amountMinor:30,currency:"KES",status:"submitted",version:1,requestedBy:"other"});await assert.rejects(()=>service.decideApproval({actor:actor("reviewer",["finance:company:approve"]),approvalId:"a1",decision:"approved",expectedVersion:1,reason:"review"}),{code:"FORBIDDEN"});});

test("restricted finance request must name an authorized department",async()=>{const {service}=fixture({scope:{allDepartments:false,departmentIds:["d1"]}});await assert.rejects(()=>service.requestApproval({actor:actor("requester",["finance:company:manage"]),kind:"purchase_request",referenceId:"pr-unscoped",amountMinor:100,currency:"KES",reason:"request",idempotencyKey:"pr-unscoped"}),{code:"FORBIDDEN"});});
