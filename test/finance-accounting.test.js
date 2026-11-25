import test from "node:test";
import assert from "node:assert/strict";
import {createDoubleEntryLedger} from "../src/finance/double-entry-ledger.js";
import {createSettlementReconciliation} from "../src/finance/settlement-reconciliation.js";
const actor={accountId:"finance",permissions:["finance:journal:post","finance:journal:reverse","finance:reconcile","finance:company:read"]};
function journalFixture(){
 const journals=[];const accounts={cash:{status:"active",currency:"KES",allowPosting:true},income:{status:"active",currency:"KES",allowPosting:true}};
 const ledger=createDoubleEntryLedger({accountRepository:{get:async({accountId})=>accounts[accountId]},journalRepository:{createPosted:async x=>{const r={id:"j"+(journals.length+1),...x};journals.push(r);return r;},get:async({journalId})=>journals.find(x=>x.id===journalId),getReversalForOriginal:async({journalId})=>journals.find(x=>x.reversalOf===journalId)},authorization:async({actor,permission})=>actor.permissions.includes(permission),audit:async()=>{}});
 return {ledger,journals};
}
test("posts only balanced journals",async()=>{
 const {ledger,journals}=journalFixture();
 await ledger.postJournal({actor,sourceScope:"barkalmo_company",sourceReference:"sale-1",description:"Service revenue",currency:"KES",occurredAt:"2026-11-25T08:00:00Z",lines:[{accountId:"cash",debitMinor:1000,creditMinor:0,currency:"KES"},{accountId:"income",debitMinor:0,creditMinor:1000,currency:"KES"}],reason:"Daily close",idempotencyKey:"journal-1"});
 assert.equal(journals[0].debitMinor,journals[0].creditMinor);
});
test("rejects unbalanced and cross-currency journals",async()=>{
 const {ledger}=journalFixture();
 const base={actor,sourceScope:"barkalmo_company",sourceReference:"sale-1",description:"Revenue",currency:"KES",occurredAt:"2026-11-25",reason:"test",idempotencyKey:"x"};
 await assert.rejects(()=>ledger.postJournal({...base,lines:[{accountId:"cash",debitMinor:100,creditMinor:0,currency:"KES"},{accountId:"income",debitMinor:0,creditMinor:99,currency:"KES"}]}),{code:"UNBALANCED_JOURNAL"});
 await assert.rejects(()=>ledger.postJournal({...base,lines:[{accountId:"cash",debitMinor:100,creditMinor:0,currency:"KES"},{accountId:"income",debitMinor:0,creditMinor:100,currency:"USD"}]}),{code:"CURRENCY_MISMATCH"});
});
test("refuses merchant scope in company journal",async()=>{
 const {ledger}=journalFixture();
 await assert.rejects(()=>ledger.postJournal({actor,sourceScope:"merchant_funds",sourceReference:"m1",description:"Merchant",currency:"KES",occurredAt:"2026-11-25",lines:[{accountId:"cash",debitMinor:10,creditMinor:0,currency:"KES"},{accountId:"income",debitMinor:0,creditMinor:10,currency:"KES"}],reason:"test",idempotencyKey:"m"}),{code:"FINANCIAL_BOUNDARY_VIOLATION"});
});
test("reconciles only exact amount and currency matches",async()=>{
 const evidence={scope:"barkalmo_company",amountMinor:2000,currency:"KES",settlementReference:"settle-1",version:2};
 const line={accountScope:"barkalmo_company",amountMinor:2000,currency:"KES",providerReference:"settle-1",version:3};
 let matched=false;
 const service=createSettlementReconciliation({evidenceRepository:{getUnmatched:async()=>evidence},statementRepository:{getUnmatched:async()=>line},reconciliationRepository:{matchAtomically:async x=>{matched=true;return {id:"match-1",...x};},listExceptions:async()=>[]},authorization:async({actor,permission})=>actor.permissions.includes(permission),audit:async()=>{}});
 await service.match({actor,evidenceId:"e1",statementLineId:"s1",reason:"Monthly close",idempotencyKey:"m1"});
 assert.equal(matched,true);
 line.amountMinor=1900;
 await assert.rejects(()=>service.match({actor,evidenceId:"e1",statementLineId:"s1",reason:"Monthly close",idempotencyKey:"m2"}),{code:"AMOUNT_CURRENCY_MISMATCH"});
});
