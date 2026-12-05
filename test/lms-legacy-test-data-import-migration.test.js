import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const migration=fs.readFileSync("supabase/migrations/20261206100000_lms_legacy_test_data_import_foundation.sql","utf8");

test("legacy LMS archive support remains inside the private school schema",()=>{
  assert.doesNotMatch(migration,/create table if not exists public\./i);
  assert.doesNotMatch(migration,/hr_private|hr_public/i);
  for(const table of ["school_staff_attendance","school_lessons","school_legacy_user_links","school_legacy_import_batches","school_legacy_import_records","school_legacy_activity"])
    assert.match(migration,new RegExp("create table if not exists lms_school_private\\."+table+"\\b","i"));
});

test("legacy identity linking stores fingerprints and central account references, never legacy passwords",()=>{
  assert.match(migration,/central_account_id text references identity_private\.accounts\(id\)/i);
  assert.match(migration,/email_fingerprint text/i);
  assert.doesNotMatch(migration,/pw_hash|password_hash|password_digest/i);
  assert.doesNotMatch(migration,/create table if not exists lms_school_private\.users/i);
});

test("imports are repeat-safe and auditable without becoming live payment transactions",()=>{
  assert.match(migration,/unique \(school_id, source_system, entity_type, source_record_id\)/i);
  assert.match(migration,/payload_sha256 text not null/i);
  assert.match(migration,/status text not null default 'dry_run'/i);
  assert.match(migration,/import_label text not null default 'test-data'/i);
  assert.doesNotMatch(migration,/insert into lms_school_private\.school_payment_records/i);
  assert.doesNotMatch(migration,/confirm_school_payment/i);
});

test("new legacy archive tables are forced behind RLS and service-role only",()=>{
  assert.match(migration,/enable row level security/i);
  assert.match(migration,/force row level security/i);
  assert.match(migration,/revoke all on table .* from public, anon, authenticated/i);
  assert.match(migration,/grant all on table .* to service_role/i);
});
