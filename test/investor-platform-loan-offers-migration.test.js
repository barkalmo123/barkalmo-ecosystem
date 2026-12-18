import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const url=new URL("../supabase/migrations/20261218080103_investor_formal_loan_offers.sql",import.meta.url);
const sql=await readFile(url,"utf8");
test("formal loan offers persist immutable, versioned contractual snapshots",()=>{
 assert.match(sql,/unique\(application_id,version\)/i);
 assert.match(sql,/one_pending_offer_per_application/i);
 assert.match(sql,/guard_loan_offer_terms/i);
 assert.match(sql,/LOAN_OFFER_TERMS_IMMUTABLE/i);
 assert.match(sql,/investor_loan_offer_events/i);
 assert.match(sql,/LOAN_OFFER_EVENTS_IMMUTABLE/i);
 assert.match(sql,/actor_account_id text references identity_private\\.accounts\\(id\\) on delete restrict/i);
});
test("loan offer tables are backend-only with forced row-level security",()=>{
 assert.match(sql,/force row level security/i);
 assert.match(sql,/revoke all on investor_platform_private\.investor_loan_offers from public,anon,authenticated,service_role/i);
 assert.match(sql,/grant select,insert,update,delete on investor_platform_private\.investor_loan_offers to barkalmo_backend/i);
});
test("formal offer migration contains no payment provider or money movement integration",()=>{
 assert.doesNotMatch(sql,/paystack|daraja|external payment provider/i);
});
