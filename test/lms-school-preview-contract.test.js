import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const root=new URL("../products/lms-school/source/",import.meta.url);
const read=path=>readFile(new URL(path,root),"utf8");
test("LMS pending school owners can save only their own pre-approval payment settings",async()=>{
 const [tenant,onboarding]=await Promise.all([read("tenant-management.cjs"),read("public/school-onboarding.html")]);
 assert.match(tenant,/paymentConfigAccess/);
 assert.match(tenant,/school.status==="pending"/);
 assert.match(tenant,/school.owner_email/);
 assert.match(tenant,/payments\/initialize",signedIn,tenant/);
 assert.match(onboarding,/\/payment-methods/);
 assert.match(onboarding,/sessionStorage\.getItem\('tok'\)/);
});
test("Central Superadmin can issue expiring role-based preview credentials",async()=>{
 const [tenant,server,adminUi,preview,migration]=await Promise.all([read("tenant-management.cjs"),read("server.js"),read("public/api.js"),read("public/preview.html"),read("migrations/004_school_preview_access.sql")]);
 assert.match(tenant,/\/api\/platform\/schools\/:schoolId\/preview/);
 assert.match(tenant,/signedIn,superadmin/);
 assert.match(tenant,/expires_minutes/);
 assert.match(tenant,/crypto\.randomBytes/);
 assert.match(adminUi,/data-preview-enable/);
 assert.match(adminUi,/data-preview-revoke/);
 assert.match(server,/claims\.preview===true/);
 assert.match(server,/startsWith\('\/api\/preview\/'\)/);
 assert.match(server,/school.status!=='pending'/);
 assert.match(server,/readOnly:true/);
 assert.match(preview,/Temporary school preview/);
 assert.match(migration,/enable row level security/i);
});
