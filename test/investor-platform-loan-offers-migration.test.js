import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const url=new URL("../supabase/migrations/20261218081003_investor_formal_loan_offers.sql",import.meta.url);
const sql=await readFile(url,"utf8");
test("formal loan offers persist immutable, versioned contractual snapshots",()=>{
 assert.match(sql,/unique\(application_id,version\)/i);
 assert.match(sql,/one_pending_offer_per_application/i);
 assert.match(sql,/guard_loan_offer_terms/i);
 assert.match(sql,/LOAN_OFFER_TERMS_IMMUTABLE/i);
 assert.match(sql,/investor_loan_offer_events/i);
 assert.match(sql,/LOAN_OFFER_EVENTS_IMMUTABLE/i);
 assert.match(sql,/actor_account_id text references identity_private\.accounts\(id\) on delete restrict/i);
});
test("loan offer tables are backend-only with forced row-level security",()=>{
 assert.match(sql,/force row level security/i);
 assert.match(sql,/revoke all on investor_platform_private\.investor_loan_offers from public,anon,authenticated,service_role/i);
 assert.match(sql,/grant select,insert,update,delete on investor_platform_private\.investor_loan_offers to barkalmo_backend/i);
});
test("loan offer trigger functions pin search_path to pg_catalog",async()=>{
 const patchUrl=new URL("../supabase/migrations/20261218081039_investor_offer_trigger_search_path.sql",import.meta.url);
 const patch=await readFile(patchUrl,"utf8");
 assert.match(patch,/guard_loan_offer_terms\(\) set search_path = pg_catalog/i);
 assert.match(patch,/reject_loan_offer_event_mutation\(\) set search_path = pg_catalog/i);
});
test("formal offer migration contains no payment provider or money movement integration",()=>{
 assert.doesNotMatch(sql,/paystack|daraja|external payment provider/i);
});
