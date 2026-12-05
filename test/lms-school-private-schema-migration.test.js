import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const migration=fs.readFileSync("supabase/migrations/20261205190000_lms_school_private_schema.sql","utf8");

test("LMS schema is isolated and does not create or alter public or HR tables",()=>{
 assert.match(migration,/create schema if not exists lms_school_private/i);
 assert.doesNotMatch(migration,/create table if not exists public\./i);
 assert.doesNotMatch(migration,/alter table public\./i);
 assert.doesNotMatch(migration,/hr_private|hr_public/i);
});

test("school membership and actor references use central text account IDs",()=>{
 assert.match(migration,/user_id text not null references identity_private\.accounts\(id\)/i);
 assert.match(migration,/created_by text/i);
 assert.match(migration,/updated_by text/i);
 assert.doesNotMatch(migration,/references public\.users/i);
 assert.doesNotMatch(migration,/create table if not exists lms_school_private\.users/i);
});

test("tenant data, payment settings, audit and expiring preview records are present",()=>{
 for(const table of ["schools","school_memberships","school_academic_years","school_terms","school_classes","school_subjects","school_fee_structures","school_students","school_staff","school_attendance","school_assessments","school_results","school_invoices","school_payment_records","school_payment_methods","school_audit_events","school_preview_sessions","school_preview_credentials"])
  assert.match(migration,new RegExp("create table if not exists lms_school_private\\."+table+"\\b","i"),table);
 assert.match(migration,/credentials_ciphertext/i);
 assert.match(migration,/expires_at timestamptz not null/i);
 assert.match(migration,/confirm_school_payment/i);
});

test("all RLS targets exist in this migration and browser roles receive no table access",()=>{
 const created=[...migration.matchAll(/create table if not exists lms_school_private\.([a-z_]+)/gi)].map(m=>m[1]);
 const rls=migration.match(/foreach t in array array\[([\s\S]*?)\] loop/i)?.[1]||"";
 const targets=[...rls.matchAll(/'([a-z_]+)'/g)].map(m=>m[1]);
 assert.ok(targets.length>0);
 for(const target of targets)assert.ok(created.includes(target),`RLS target ${target} must exist`);
 assert.doesNotMatch(rls,/ecosystem_account_entitlements/);
 assert.match(migration,/revoke all on schema lms_school_private from public, anon, authenticated/i);
 assert.match(migration,/revoke all on all tables in schema lms_school_private from anon, authenticated/i);
 assert.match(migration,/grant all privileges on all tables in schema lms_school_private to service_role/i);
});
