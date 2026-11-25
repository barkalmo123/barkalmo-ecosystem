import test from "node:test";
import assert from "node:assert/strict";
import {createFinancePostgresRepositories} from "../src/finance/postgres-repositories.js";
import {createBankStatementImport} from "../src/finance/bank-statement-import.js";

function fakePool(){
 const calls=[];const client={query:async(sql,params=[])=>{calls.push({sql,params});return {rows:[]};},release:()=>calls.push({release:true})};
 return {calls,pool:{query:client.query,connect:async()=>client}};
}
test("PostgreSQL adapter opens, commits and releases a transaction",async()=>{
 const {calls,pool}=fakePool();const repos=createFinancePostgresRepositories({pool});
 await repos.withTransaction(async tx=>{assert.equal(tx,await Promise.resolve(tx));});
 assert.deepEqual(calls.filter(x=>typeof x.sql==="string").map(x=>x.sql),["BEGIN","COMMIT"]);
 assert.equal(calls.at(-1).release,true);
});
test("PostgreSQL adapter rolls back failed transactions",async()=>{
 const {calls,pool}=fakePool();const repos=createFinancePostgresRepositories({pool});
 await assert.rejects(()=>repos.withTransaction(async()=>{throw new Error("stop");}),/stop/);
 assert.deepEqual(calls.filter(x=>typeof x.sql==="string").map(x=>x.sql),["BEGIN","ROLLBACK"]);
});
test("requires an injected PostgreSQL pool",()=>{assert.throws(()=>createFinancePostgresRepositories({}),/pool/);});
test("bank statement import requires a clean scan and rejects duplicate line refs",()=>{
 const repos=createFinancePostgresRepositories({pool:fakePool().pool});
 const service=createBankStatementImport({transactionRunner:repos.transactionRunner,bankStatementRepository:repos.bankStatementRepository,auditRepository:repos.auditRepository,outboxRepository:repos.outboxRepository});
 const base={actor:{accountId:"finance"},fileBytes:new Uint8Array([1,2]),bankAccountRefCiphertext:Buffer.from("encrypted"),periodStart:"2026-11-01",periodEnd:"2026-11-30",idempotencyKey:"statement-1",lines:[
 {externalLineReference:"L1",transactionAt:"2026-11-01T09:00:00Z",amountMinor:100,currency:"KES",direction:"credit"},
 {externalLineReference:"L1",transactionAt:"2026-11-02T09:00:00Z",amountMinor:200,currency:"KES",direction:"credit"}
 ]};
 assert.throws(()=>service.importStatement({...base,scanStatus:"pending"}),{code:"FILE_NOT_CLEARED"});
 assert.throws(()=>service.importStatement({...base,scanStatus:"clean"}),{code:"DUPLICATE_LINE_REFERENCE"});
});
test("bank statement import validates normalized line amounts",()=>{
 const repos=createFinancePostgresRepositories({pool:fakePool().pool});
 const service=createBankStatementImport({transactionRunner:repos.transactionRunner,bankStatementRepository:repos.bankStatementRepository,auditRepository:repos.auditRepository,outboxRepository:repos.outboxRepository});
 assert.throws(()=>service.importStatement({actor:{accountId:"finance"},scanStatus:"clean",fileBytes:new Uint8Array([1]),bankAccountRefCiphertext:Buffer.from("x"),periodStart:"2026-11-01",periodEnd:"2026-11-30",idempotencyKey:"s1",lines:[{externalLineReference:"L1",transactionAt:"2026-11-01",amountMinor:0,currency:"KES",direction:"credit"}]}),{code:"INVALID_STATEMENT_LINE"});
});
