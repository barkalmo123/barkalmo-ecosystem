const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const server = fs.readFileSync("server.js", "utf8");
const tenant = fs.readFileSync("tenant-management.cjs", "utf8");
const browser = fs.readFileSync("public/api.js", "utf8");
const migration = fs.readFileSync("migrations/002_tenant_specific_school_payment_processing.sql", "utf8");

test("legacy global fee endpoints fail closed", () => {
  assert.match(server, /\/api\/pay\/init',auth,\(q,s\)=>s\.status\(410\)/);
  assert.match(server, /\/api\/pay\/verify',auth,\(q,s\)=>s\.status\(410\)/);
  assert.match(server, /\/api\/paystack\/webhook'.*status\(410\)/);
});

test("school payment endpoints are tenant scoped", () => {
  for (const route of [
    "/api/schools/:schoolId/payments/initialize",
    "/api/schools/:schoolId/payments/verify",
    "/api/schools/:schoolId/payments/record",
    "/api/schools/:schoolId/payments"
  ]) assert.ok(tenant.includes(route), "missing route " + route);
  assert.match(tenant, /eq\("school_id",req\.school\.id\)/);
  assert.match(tenant, /eq\("school_id",req\.params\.schoolId\)/);
});

test("provider credentials are encrypted and decrypted server-side", () => {
  assert.match(tenant, /createCipheriv\("aes-256-gcm"/);
  assert.match(tenant, /createDecipheriv\("aes-256-gcm"/);
  assert.match(tenant, /getPaystackSecret/);
  assert.match(tenant, /credentials_ciphertext/);
});

test("online verification checks school, payment, amount and currency", () => {
  assert.match(tenant, /metadata\?\.school_id/);
  assert.match(tenant, /metadata\?\.payment_id/);
  assert.match(tenant, /d\.amount!==Math\.round\(Number\(p\.amount\)\*100\)/);
  assert.match(tenant, /x-paystack-signature/);
});

test("manual collection is recorded through the same atomic settlement", () => {
  assert.match(tenant, /payments\/record/);
  assert.match(tenant, /settlePayment\(req\.school\.id,p\.id,p\.reference/);
  assert.match(migration, /for update/i);
  assert.match(migration, /confirm_school_payment/);
  assert.match(migration, /grant execute on function public\.confirm_school_payment.*service_role/i);
});

test("school portal exposes tenant payment setup and does not use shared global checkout", () => {
  assert.match(browser, /school-payment-add/);
  assert.match(browser, /school-payment-link/);
  assert.match(browser, /school-payment-record/);
  assert.match(browser, /\/schools\/.*\/payments\/verify/);
});

test("pending school owner can prepare tenant payment methods before activation",()=>{
  const onboarding=fs.readFileSync("public/school-onboarding.html","utf8");
  assert.match(tenant,/const paymentConfigAccess/);
  assert.match(tenant,/school\.status==="pending"/);
  assert.match(tenant,/req\.u\?\.email[\s\S]*school\.owner_email/);
  assert.match(tenant,/paymentConfigAccess\(\["owner","school_admin"\]/);
  assert.match(onboarding,/\/payment-methods/);
  assert.match(onboarding,/sessionStorage\.getItem\('tok'\)/);
  assert.match(onboarding,/Authorization:'Bearer '\+auth/);
});

test("pending school owner can save payment setup without gaining collection access",()=>{
  const onboarding=fs.readFileSync("public/school-onboarding.html","utf8");
  assert.match(tenant,/const paymentConfigAccess/);
  assert.match(tenant,/school\.status==="pending"/);
  assert.match(tenant,/req\.u\?\.email[\s\S]*school\.owner_email/);
  assert.match(tenant,/paymentConfigAccess\(\["owner","school_admin"\]/);
  assert.match(tenant,/payments\/initialize",signedIn,tenant/);
  assert.match(onboarding,/\/payment-methods/);
  assert.match(onboarding,/sessionStorage\.getItem\('tok'\)/);
  assert.match(onboarding,/Authorization:'Bearer '\+auth/);
  assert.match(onboarding,/Enter the school's Paystack secret key to save this account for the first time/);
});

test("school entitlement reads the central private billing subscription source",()=>{
  assert.match(tenant,/db\.schema\("billing_private"\)\.from\("lms_school_account_subscriptions"\)/);
  assert.match(tenant,/plan_id:data\.plan_code/);
  assert.doesNotMatch(tenant,/from\("ecosystem_account_entitlements"\)/);
});
