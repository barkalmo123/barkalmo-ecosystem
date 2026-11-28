import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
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
 assert.match(source,/ecosystem_account_entitlements/);
 assert.match(source,/agreement_reference/);
});
test("LMS platform account linking and school activation require the signed ecosystem bridge",()=>{
 assert.match(source,/req\.u\?\.role === SUPERADMIN/);
 assert.match(source,/\/api\/platform\/schools\/:schoolId\/activate/);
 assert.match(source,/\/api\/internal\/platform\/schools\/:schoolId\/link-account/);
 assert.match(source,/bridgeAuth/);
 assert.match(source,/account-entitlements\/sync/);
});
test("LMS tenant service scopes memberships and requires active entitlement",()=>{
 assert.match(source,/school_memberships/);
 assert.match(source,/req\.schoolMembership/);
 assert.match(source,/if\(requireEntitlement && !entitlement\)/);
 assert.match(source,/school\.status/);
});

test("LMS subscription access is linked to Barkalmo ecosystem accounts, not school-local checkout",()=>{assert.match(source,/ecosystem_account_entitlements/);assert.match(source,/ecosystem_account_id/);assert.match(source,/account-entitlements\/sync/);assert.doesNotMatch(source,/subscription\/initialize/);assert.doesNotMatch(source,/school_plans/);assert.match(schema,/ecosystem_account_entitlements/);assert.match(schema,/ecosystem_account_id text/);assert.doesNotMatch(schema,/school_subscription_payments/);});
test("School administrators configure their own isolated payment methods",()=>{assert.match(source,/payment-methods/);assert.match(source,/encryptCredentials/);assert.match(source,/credentials_ciphertext/);assert.match(schema,/school_payment_methods/);assert.match(schema,/credentials_ciphertext/);assert.match(ui,/school-payment-add/);assert.match(ui,/School payment collection settings/);assert.doesNotMatch(ui,/school-plans/);assert.doesNotMatch(ui,/school-subscribe/);});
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
test("LMS server no longer handles subscription payments locally",()=>{
 assert.doesNotMatch(server,/school_subscription_payments/);
 assert.doesNotMatch(server,/m\.type==='school_subscription'/);
});

test("LMS source files pass Node syntax checks before they are copied to the standalone service",()=>{
 for(const file of ["server.js","tenant-management.cjs","security.cjs","exams.js"])
  execFileSync(process.execPath,["--check",path.join(root,"products/lms-school/source",file)],{stdio:"pipe"});
 execFileSync(process.execPath,["--input-type=module","--check"],{input:fs.readFileSync(path.join(root,"products/lms-school/source/public/api.js"),"utf8"),stdio:["pipe","pipe","pipe"]});
});
