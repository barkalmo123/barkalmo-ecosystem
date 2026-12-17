import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const sql=await readFile(new URL("../supabase/migrations/20261218170000_investor_contribution_evidence.sql",import.meta.url),"utf8");
test("incremental investor contribution evidence is account-bound, idempotent and reconcilable",()=>{
 assert.match(sql,/create table if not exists investor_platform_private\.investor_contribution_evidence/i);
 assert.match(sql,/references identity_private\.accounts\(id\)/i);
 assert.match(sql,/unique\(account_id,idempotency_key\)/i);
 assert.match(sql,/source_reference text not null unique/i);
 assert.match(sql,/verified_investment_id uuid unique references investor_platform_private\.investor_investments/i);
 assert.match(sql,/status in \('pending_reconciliation','verified','rejected','information_requested'\)/i);
});
test("contribution evidence can credit principal only after verified reconciliation and is private",()=>{
 assert.match(sql,/status='verified'.*verified_investment_id is not null/is);
 assert.match(sql,/force row level security/i);
 assert.match(sql,/revoke all .* from public,anon,authenticated,service_role/i);
 assert.match(sql,/grant select,insert,update,delete .* to barkalmo_backend/i);
 assert.match(sql,/create policy barkalmo_backend_access/i);
});
