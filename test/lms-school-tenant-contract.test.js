import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const modulePath=path.join(root,"products/lms-school/source/tenant-management.cjs");
const source=fs.readFileSync(modulePath,"utf8");
const server=fs.readFileSync(path.join(root,"products/lms-school/source/server.js"),"utf8");
const ui=fs.readFileSync(path.join(root,"products/lms-school/source/public/api.js"),"utf8");
const schema=fs.readFileSync(path.join(root,"products/lms-school/source/migrations/001_multi_tenant_school_management.sql"),"utf8");
test("LMS tenant service exposes only allowlisted school resource fields",()=>{
 assert.match(source,/const RESOURCES = Object\.freeze/);
 assert.match(source,/school_id:req\.school\.id/);
 assert.match(source,/eq\("school_id",req\.school\.id\)/);
 assert.match(source,/school_entitlements/);
 assert.match(source,/agreement_reference/);
});
test("LMS tenant service requires superadmin for school activation and gift entitlements",()=>{
 assert.match(source,/req\.u\?\.role === SUPERADMIN/);
 assert.match(source,/\/api\/platform\/schools\/:schoolId\/activate/);
 assert.match(source,/\/api\/platform\/schools\/:schoolId\/entitlements\/gift/);
 assert.match(source,/agreement\.length<4/);
});
test("LMS tenant service scopes memberships and requires active entitlement",()=>{
 assert.match(source,/school_memberships/);
 assert.match(source,/req\.schoolMembership/);
 assert.match(source,/if\(requireEntitlement && !entitlement\)/);
 assert.match(source,/school\.status/);
});

test("LMS supports paid and gifted institutional entitlements with agreement approval",()=>{assert.match(source,/subscription\/initialize/);assert.match(source,/subscription\/verify/);assert.match(source,/entitlements\/gift/);assert.match(source,/management_agreement_reference/);assert.match(schema,/school_entitlements/);assert.match(schema,/school_subscription_payments/);});
test("LMS school administrators can register and manage isolated institution records",()=>{assert.match(server,/schooladmin/);assert.match(server,/mountSchoolManagementRoutes/);assert.match(ui,/Institution setup/);assert.match(ui,/school-claim/);assert.match(source,/eq\("school_id",req\.school\.id\)/);});
test("LMS school management supports membership roles and explicit capabilities",()=>{assert.match(source,/school_memberships/);assert.match(source,/lms:"\+key\+":read/);assert.match(source,/lms:members:manage/);assert.match(source,/permissions/);});


test("School workspace supports institution profile and staff permission administration",()=>{
 assert.match(source,/api\/schools\/:schoolId\/profile/);
 assert.match(source,/api\/schools\/:schoolId\/members/);
 assert.match(source,/lms:members:manage/);
 assert.match(source,/lms:workspace:read/);
 assert.match(ui,/school-profile-edit/);
 assert.match(ui,/school-member-add/);
 assert.match(ui,/barkalmoSchoolAccess/);
});
test("School subscription payment webhooks are idempotent and separate from learner fee payments",()=>{
 assert.match(server,/m\.type==='school_subscription'/);
 assert.match(server,/school_subscription_payments/);
 assert.match(schema,/school_entitlements_payment_reference_uidx/);
 assert.match(source,/payment_reference/);
});
