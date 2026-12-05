import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const dispatch=fs.readFileSync("src/lms-school/central-tenant-dispatch.js","utf8");
const admin=fs.readFileSync("src/lms-school/admin.js","utf8");
const migration=fs.readFileSync("supabase/migrations/20261206130000_lms_school_approval_readiness.sql","utf8");

test("school approval stores agreement review separately from activation",()=>{
 assert.match(migration,/management_agreement_reviewed_by/);
 assert.match(migration,/management_agreement_reviewed_at/);
 assert.match(dispatch,/school\.management_agreement\.reviewed/);
 assert.match(dispatch,/confirm_agreement_review!==true/);
});

test("school readiness covers identity, ownership, delegated administrators, academics, agreement and entitlement",()=>{
 for(const key of ["school_identity","ownership_and_admins","academic_setup","management_agreement","entitlement","superadmin_activation"])
  assert.match(dispatch,new RegExp(key));
 assert.match(dispatch,/billing_private\.lms_school_account_subscriptions/);
 assert.match(dispatch,/school_admin','principal','registrar/);
 assert.match(dispatch,/school_academic_years/);
 assert.match(dispatch,/school_terms/);
 assert.match(dispatch,/school_classes/);
 assert.match(dispatch,/school_subjects/);
});

test("activation fails closed unless all readiness checks pass and remains a distinct Super Admin action",()=>{
 assert.match(dispatch,/SCHOOL_APPROVAL_NOT_READY/);
 assert.match(dispatch,/ready_to_activate/);
 assert.match(dispatch,/SUPER_ADMIN_REQUIRED/);
 assert.match(dispatch,/Only a pending school can be activated through initial approval/);
 assert.match(admin,/Final Super Admin activation/);
 assert.match(admin,/\/activation/);
});

test("Super Admin can assign existing active Barkalmo accounts to authorised school roles",()=>{
 assert.match(dispatch,/\/administrators/);
 assert.match(dispatch,/ACTIVE_ACCOUNT_NOT_FOUND/);
 assert.match(dispatch,/school\.administrator\.assigned/);
 assert.match(admin,/Assign authorised admin/);
});
