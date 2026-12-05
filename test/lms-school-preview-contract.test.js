import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const root=new URL("../products/lms-school/source/",import.meta.url);
const read=path=>readFile(new URL(path,root),"utf8");
test("LMS school onboarding defers payment settings to the central tenant workspace",async()=>{
 const onboarding=await read("public/school-onboarding.html");
 assert.match(onboarding,/centralToken/);
 assert.match(onboarding,/\/api\/lms\/schools/);
 assert.doesNotMatch(onboarding,/\/payment-methods/);
 assert.doesNotMatch(onboarding,/sessionStorage\.getItem\('tok'\)/);
 assert.match(onboarding,/tenant workspace after administrator activation/);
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
