import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const migration=fs.readFileSync("products/lms-school/source/migrations/005_ecosystem_lms_private_schema.sql","utf8");

test("LMS school migration creates only the isolated schema and does not create legacy public tables",()=>{
 assert.match(migration,/create schema if not exists lms_school_private/i);
 assert.doesNotMatch(migration,/create table if not exists public\./i);
 assert.doesNotMatch(migration,/alter table public\./i);
});

test("school memberships bind to central ecosystem identities, not a duplicate LMS user directory",()=>{
 assert.match(migration,/user_id text not null references identity_private\.accounts\(id\) on delete cascade/i);
 assert.doesNotMatch(migration,/references public\.users/i);
 assert.doesNotMatch(migration,/create table if not exists lms_school_private\.users/i);
});

test("LMS school data, tenant payment, and preview tables remain schema-qualified and service-role-only",()=>{
 for(const table of ["schools","school_memberships","school_students","school_payment_methods","school_payment_records","school_preview_sessions","school_preview_credentials","school_audit_events"])
  assert.match(migration,new RegExp("lms_school_private\\."+table));
 assert.match(migration,/revoke all on all tables in schema lms_school_private from anon, authenticated/i);
 assert.match(migration,/grant all privileges on all tables in schema lms_school_private to service_role/i);
});

test("existing ecosystem billing entitlement tables are not duplicated by the LMS migration",()=>{
 assert.doesNotMatch(migration,/create table if not exists lms_school_private\.ecosystem_account_entitlements/i);
 assert.doesNotMatch(migration,/create or replace function lms_school_private\.sync_lms_account_entitlement/i);
});
