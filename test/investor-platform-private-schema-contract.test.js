import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const url=new URL("../supabase/migrations/20261218100000_investor_platform_workflows.sql",import.meta.url);
const sql=await readFile(url,"utf8");
test("Investor Platform owns an isolated private schema and central-account profiles",()=>{
 assert.match(sql,/create schema if not exists investor_platform_private/i);
 assert.match(sql,/create table if not exists investor_platform_private\.investor_profiles/i);
 assert.match(sql,/references identity_private\.accounts\(id\)/i);
 assert.doesNotMatch(sql,/money_market_private/i);
});
test("issuer, opportunity, application and due-diligence records are private and constrained",()=>{
 for(const table of ["issuer_organizations","opportunities","opportunity_documents","opportunity_applications","due_diligence_reviews","investor_platform_audit_events"])assert.match(sql,new RegExp("create table if not exists investor_platform_private\\."+table,"i"));
 assert.match(sql,/force row level security/i);
 assert.match(sql,/grant select, insert, update, delete on investor_platform_private\.%I to barkalmo_backend/i);
 assert.match(sql,/revoke all on investor_platform_private\.%I from public, anon, authenticated, service_role/i);
 assert.match(sql,/status not in \('approved','published','suspended','closed'\) or/i);
});
test("Investor Platform schema does not activate custody or investment execution",()=>{
 assert.doesNotMatch(sql,/create table if not exists investor_platform_private\.(investments|withdrawal_requests|ledger_accounts|journals)\b/i);
});
